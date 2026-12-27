"use client";
import { useEffect, useState } from "react";

type Profile = {
  clients: Record<string, string>;
  device: null | {
    name: string;
    actions: boolean;
    online: boolean;
    created: number;
    client: string;
  };
};
async function profile() {
  const res = await fetch("/account", { cache: "no-store" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error();
  return (await res.json()) as Profile;
}
export default function Home() {
  const [account, setAccount] = useState<Profile | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState("");
  const [endpoint, setEndpoint] = useState("");
  useEffect(() => {
    setEndpoint(location.origin + "/mcp");
    let active = true;
    profile().then(
      (p) => {
        if (active) setAccount(p);
      },
      () => {
        if (active)
          setError("Account service unavailable. Reload to try again.");
      },
    );
    return () => {
      active = false;
    };
  }, []);
  async function run(op: string, values?: FormData) {
    setBusy(true);
    setError("");
    setKey("");
    try {
      if (op !== "refresh") {
        const res = await fetch("/account", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            op,
            name: values?.get("name"),
            client: values?.get("client"),
            actions: values?.has("actions"),
          }),
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (data.key) setKey(data.key);
      }
      setAccount(await profile());
    } catch {
      setError(
        "Could not update access. Refresh and check the device before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const device = account?.device;
  return (
    <main className="mx-auto max-w-5xl px-6">
      <header className="flex items-center justify-between py-6">
        <strong className="text-2xl tracking-tight">∩∪ &nbsp; Nodus</strong>
        {account && (
          <button
            type="button"
            disabled={busy}
            className="quiet"
            onClick={() => run("logout")}
          >
            Sign out
          </button>
        )}
      </header>
      <div className="grid gap-10 py-12 md:grid-cols-[2fr_3fr] md:py-24">
        <div>
          <h1 className="text-5xl font-semibold tracking-tighter">
            Browser access
          </h1>
          <p className="my-5 max-w-sm">
            Connect one agent to a browser. Choose the tab and review requests
            inside Nodus.
          </p>
          <div className="diagram my-8 rounded-2xl p-7" aria-hidden="true">
            <div className="mx-auto max-w-52 rounded-xl border-2 bg-white shadow-[6px_6px_0_#82b7a2]">
              <div className="border-b-2 px-3">•••</div>
              <div className="m-5 rounded-lg bg-[#ffcc7a] p-3 text-center font-semibold">
                {device?.online
                  ? "Connected"
                  : device
                    ? "Offline"
                    : "No connection"}
              </div>
            </div>
          </div>
          <p className="text-sm">
            Shared page text and commands pass through the hosted relay. Never
            share a device key in chat.
          </p>
        </div>
        <section className="self-start rounded-3xl border border-[#cfdbd1] bg-white p-7 shadow-sm">
          {error && (
            <p role="alert" className="mb-4 text-red-800">
              {error}
            </p>
          )}
          {account === undefined && !error && "Checking access…"}
          {account === null && (
            <>
              <h2 className="mb-4 text-2xl font-semibold">
                Manage your browser
              </h2>
              <a className="connect" href="/account/login">
                Sign in to Nodus →
              </a>
            </>
          )}
          {account && !device && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("enroll", new FormData(e.currentTarget));
              }}
            >
              <h2 className="mb-5 text-2xl font-semibold">Add a browser</h2>
              <label>
                Browser name
                <input
                  required
                  name="name"
                  placeholder="Firefox on laptop"
                  maxLength={50}
                />
              </label>
              <label>
                Agent
                <select required name="client">
                  {Object.entries(account.clients).map(([label, id]) => (
                    <option key={label} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="my-5 flex items-center gap-3">
                <input type="checkbox" name="actions" />
                Enable action tools
              </label>
              <button type="submit" disabled={busy}>
                Create device key
              </button>
            </form>
          )}
          {account && device && (
            <>
              <h2 className="text-2xl font-semibold break-all">
                {device.name}
              </h2>
              <p className="my-3">
                {Object.keys(account.clients).find(
                  (k) => account.clients[k] === device.client,
                )}{" "}
                · {device.actions ? "Actions enabled" : "Read only"}
              </p>
              {key && (
                <div className="my-4 rounded-xl bg-amber-50 p-4">
                  <p>
                    Copy this key into the hosted extension under Remember
                    agent. It appears only once.
                  </p>
                  <input
                    readOnly
                    aria-label="Private device key"
                    value={key}
                    onFocus={(e) => e.target.select()}
                  />
                  <button type="button" onClick={() => setKey("")}>
                    Hide key
                  </button>
                </div>
              )}
              <label>
                Remote MCP URL
                <input
                  readOnly
                  value={endpoint}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <button
                type="button"
                disabled={busy}
                className="danger"
                onClick={() => {
                  if (confirm("Disconnect this browser and revoke its key?"))
                    run("revoke");
                }}
              >
                Revoke access
              </button>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => run("refresh")}
              >
                Refresh
              </button>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
