import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createApp, withBrowser } from "../apps/server/src/app.ts";
import { Relay } from "../apps/server/src/relay.ts";
import { authenticate } from "../apps/server/src/trusted.ts";

const app = createApp(undefined, true);
const address = await app.listen({ host: "127.0.0.1", port: 0 });
const path = await mkdtemp(join(tmpdir(), "nodus-test-"));
try {
  await cp("apps/extension/.output/chrome-mv3", path, { recursive: true });
  // Headless Chrome cannot grant activeTab through a physical toolbar click.
  const file = join(path, "manifest.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  manifest.host_permissions = ["http://127.0.0.1/*", "https://*/*"];
  await writeFile(file, JSON.stringify(manifest));
  const worker = join(path, "background.js");
  await writeFile(
    worker,
    (await readFile(worker, "utf8")).replace(
      "127.0.0.1:8787",
      new URL(address).host,
    ),
  );
  const ctx = await chromium.launchPersistentContext("", {
    channel: "chromium",
    viewport: { width: 352, height: 600 },
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-gpu",
      `--disable-extensions-except=${path}`,
      `--load-extension=${path}`,
    ],
  });
  try {
    ctx.setDefaultTimeout(3000);
    const sw =
      ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
    const popup = await ctx.newPage();

    const base = `chrome-extension://${sw.url().split("/")[2]}`;
    await popup.goto(`${base}/popup.html`);
    await popup.waitForSelector("form");
    ctx.setDefaultTimeout(9000);
    const panel = await ctx.newPage();
    await panel.goto(`${base}/sidepanel.html`);
    await popup.click("#toggle");
    const online = () => panel.getByText("Local relay connected").waitFor();
    await online();
    async function pair(approve) {
      await popup.click("#pairStart");
      await panel.waitForFunction(
        () => document.querySelector("#pairDigits").textContent.length === 8,
      );
      const code = await panel.locator("#pairDigits").textContent();
      const request = fetch(new URL("/pair", address), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client: "check", code, confirmation: "456123" }),
      });
      await popup.waitForSelector("#pairApprove");
      assert.equal(await popup.locator("#pairDigits").textContent(), "456123");
      await popup.click(approve ? "#pairApprove" : "#pairCancel");
      return request;
    }
    assert.equal((await pair(false)).status, 403);
    assert.equal(await panel.locator("#startReading").isVisible(), false);
    const { token } = await (await pair(true)).json();
    await panel.getByText(/Agent paired/).waitFor();
    assert.ok(token);
    assert.ok(
      !JSON.stringify(
        await sw.evaluate(() => chrome.storage.session.get()),
      ).includes(token),
    );

    const read = async (name = "browser_snapshot", args = {}) =>
      (
        await (
          await fetch(new URL("/mcp", address), {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json, text/event-stream",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: { name, arguments: args },
            }),
          })
        ).json()
      ).result;
    const tab = await ctx.newPage();
    await tab.route("http://127.0.0.1:19890/**", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<input placeholder="Query"><h1>Example</h1><button onclick="window.didClick=true">Continue</button><input type=password value=secret><p hidden>secret</p><div contenteditable>secret</div><textarea>secret</textarea><a href="https://example.org">External</a><div style="height:2000px"></div><h2>Details</h2><div style="height:1000px"></div>',
      }),
    );
    await tab.goto("http://127.0.0.1:19890/");
    const click = (id) =>
      panel.evaluate((id) => document.querySelector(`#${id}`).click(), id);
    const originalTab = await sw.evaluate(async () => {
      const [target] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      const id = await chrome.tabs.group({ tabIds: [target.id] });
      await chrome.tabGroups.update(id, { title: "Personal", color: "red" });
      return target.id;
    });
    await click("current");
    await panel.waitForSelector("#release");
    await panel.waitForFunction(
      async (tabId) => (await chrome.action.getBadgeText({ tabId })) === "BOX",
      originalTab,
    );
    await click("release");
    await panel.waitForFunction(
      async (tabId) => (await chrome.action.getBadgeText({ tabId })) !== "BOX",
      originalTab,
    );
    await marker("Personal");
    await sw.evaluate((id) => chrome.tabs.ungroup(id), originalTab);
    await panel.waitForSelector("form");
    await click("current");
    await panel.waitForSelector("#release");
    async function marker(title) {
      await panel.waitForFunction(async (title) => {
        const groups = await chrome.tabGroups.query({});
        return title
          ? groups.some((g) => g.title === title)
          : groups.length === 0;
      }, title);
    }
    await marker("Nodus · Boxed");
    await click("release");
    await marker(null);
    await panel.waitForSelector("form");
    await click("current");
    await marker("Nodus · Boxed");
    async function review(req, mode = "approve") {
      await panel.waitForSelector("#preview");
      if (mode === "deny") {
        await popup.bringToFront();
        await click("preview");
        await panel.getByText(/Open the boxed tab/).waitFor();
        await tab.bringToFront();
      }
      await click("preview");
      if (mode === "block") return req;
      await panel.waitForSelector("pre");
      const preview = await panel.locator("pre").textContent();

      assert(!preview.includes("secret"));
      if (mode === "stale")
        await tab.evaluate(() => {
          const b = document.querySelector("button");
          b.replaceWith(b.cloneNode(true));
        });
      if (mode === "edited") {
        await tab.locator("input").first().fill("my edit");
      }
      await click(mode === "deny" ? "deny" : "share");
      const result = await req;
      await panel.waitForSelector("aside", { state: "hidden" });
      return result;
    }
    async function snap() {
      const r = await review(read());
      if ((await tab.evaluate(() => scrollY)) === 0)
        assert.match(r.content[0].text, /External/);
      assert.match(
        r.content[0].text,
        /e3 link\] External → https:\/\/example.org/,
      );
      return r.content[0].text.split("\n")[0].split(" ")[1];
    }
    await tab.evaluate(() => {
      window.keys = [];
      document
        .querySelector("input")
        .addEventListener("keydown", (event) => window.keys.push(event.key));
    });
    for (const [kind, args, mode = "approve"] of [
      ["press", { ref: "e1", key: "Enter" }, "deny"],
      ["press", { ref: "e1", key: "ArrowDown" }],
      ["jump", { ref: "s2" }, "deny"],
      ["click", { ref: "e3" }, "deny"],
      ["click", { ref: "e2" }, "deny"],
      ["click", { ref: "e2" }, "stale"],
      ["navigate", { url: "https://example.org" }, "block"],
      ["fill", { ref: "e1", value: "agent edit" }, "edited"],
      ["fill", { ref: "e1", value: "hello" }],
      ["click", { ref: "e2" }],
      ["scroll", { pixels: 250 }],
      ["navigate", { url: "http://127.0.0.1:19890/next" }],
    ]) {
      const snapshotId = await snap();
      const action = () => read(`browser_${kind}`, { snapshotId, ...args });
      const response = await review(action(), mode);
      if (mode === "approve")
        assert.doesNotMatch(response.content[0].text, /snapshotId:/);
      console.log(kind, mode);
      assert.equal(response.isError, mode !== "approve");
      if (mode === "deny" || mode === "edited" || mode === "stale")
        assert.equal(
          response.structuredContent.reason,
          mode === "deny" ? "denied" : "stale",
        );
      assert.equal((await action()).isError, true);
      if (kind === "press")
        assert.deepEqual(
          await tab.evaluate(() => window.keys),
          mode === "deny" ? [] : ["ArrowDown"],
        );
      if (kind === "click" && args.ref === "e2")
        assert.equal(
          await tab.evaluate(() => !!window.didClick),
          mode === "approve",
        );
      if (kind === "fill")
        assert.equal(
          await tab.locator("input").first().inputValue(),
          mode === "edited" ? "my edit" : "hello",
        );
      if (kind === "scroll") assert(await tab.evaluate(() => scrollY > 0));
    }
    await tab.waitForURL("**/next");
    await tab.route("https://www.google.com/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<h1>Search fixture</h1><a target='_blank' href='https://example.org/'>A result</a>",
      }),
    );
    await tab.route("https://example.org/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<h1>Destination</h1><button type='button'>Buy now</button>",
      }),
    );
    await tab.goto("https://www.google.com/");
    const query = "shoes & bags #1";
    const start = (await review(read())).content[0].text
      .split("\n")[0]
      .split(" ")[1];
    await panel.fill("#code", start.slice(0, 8));
    await panel.fill("#query", query);
    await panel.click("#enable");
    await panel.waitForSelector("#pause");
    await popup.bringToFront();
    await read("browser_search", { snapshotId: start, query });
    await tab.waitForURL("**/search?*");
    assert.equal(new URL(tab.url()).searchParams.get("q"), query);
    await panel.getByText("Manual review", { exact: true }).waitFor();
    await tab.bringToFront();
    const results = (await review(read())).content[0].text
      .split("\n")[0]
      .split(" ")[1];
    const pages = ctx.pages().length;
    await review(read("browser_click", { snapshotId: results, ref: "e1" }));
    await tab.waitForURL("https://example.org/");
    assert.equal(ctx.pages().length, pages);
    console.log("Intercepted Google query and same-tab external result passed");
    await tab.goto("http://127.0.0.1:19890/next");
    async function enable() {
      await tab.bringToFront();
      const id = await snap();
      await panel.fill("#code", id.slice(0, 8));
      await panel.click("#enable");
      await panel.waitForSelector("#pause");
      await popup.bringToFront();
    }
    await enable();
    assert.equal(
      (await read()).isError,
      true,
      "password field blocks automatic sharing",
    );
    await panel.getByText("Needs your help", { exact: true }).waitFor();
    assert.match(
      await panel.locator("#sessionNotice").textContent(),
      /Sign in/,
    );
    const state = async () => (await read("box_status")).content[0].text;
    assert.equal(await state(), "waiting");
    assert.equal((await read()).isError, true);
    assert.equal(await sw.evaluate(() => chrome.action.getBadgeText({})), "!");
    await click("view");
    await tab.waitForFunction(() => document.hasFocus());
    assert.equal(await state(), "waiting");
    await click("resume");
    await panel.getByText("Manual review", { exact: true }).waitFor();
    assert.equal(await state(), "manual");
    await tab.locator("input[type=password]").evaluate((el) => el.remove());
    await enable();
    for (const [autocomplete, notice] of [
      ["section-login one-time-code", /Complete verification/],
      ["billing cc-number", /Review payment/],
    ]) {
      await tab.evaluate(
        (value) =>
          document.querySelector("input").setAttribute("autocomplete", value),
        autocomplete,
      );
      assert.equal((await read()).isError, true);
      await panel.getByText(notice).waitFor();
      assert.equal(await state(), "waiting");
      await click("resume");
      await panel.getByText("Manual review", { exact: true }).waitFor();
      await tab.evaluate(() =>
        document.querySelector("input").removeAttribute("autocomplete"),
      );
      await enable();
    }
    async function find(text) {
      const top = (await read()).content[0].text;
      return read("browser_find", {
        text,
        snapshotId: top.split("\n")[0].split(" ")[1],
      });
    }
    await tab.evaluate(() => {
      const target = document.createElement("p");
      target.id = "goal";
      target.style.cssText = "position:absolute;top:1100px";
      target.textContent = "Needle";
      document.body.append(target);
    });
    const found = await find("needle");
    assert.match(found.content[0].text, /\[find found after [12] scrolls\]/);
    assert.match(
      (await find("absent")).content[0].text,
      /\[find (limit|end) after [123] scrolls\]/,
    );
    await tab.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    assert.match(
      (await find("absent")).content[0].text,
      /\[find end after 0 scrolls\]/,
    );
    await tab.evaluate(() => {
      document.querySelector("#goal").remove();
      window.scrollTo(0, 0);
    });
    const scan = find("not present");
    await tab.waitForFunction(() => scrollY > 0, null, { polling: 20 });
    await click("pause");
    const interrupted = await scan;
    assert.equal(interrupted.structuredContent.reason, "interrupted");
    assert.equal(interrupted.structuredContent.dispatch, "dispatched");
    assert.doesNotMatch(interrupted.content[0].text, /snapshotId:/);
    await panel.waitForSelector("#resume");
    assert.equal(await state(), "paused");
    await click("resume");
    await panel.waitForSelector("#pause");
    await tab.evaluate(() => window.scrollTo(0, 0));
    console.log("Bounded text search, end detection and pause passed");
    const auto = await read();
    assert.match(auto.content[0].text, /Example/);
    const snapshotId = auto.content[0].text.split("\n")[0].split(" ")[1];
    const scroll = await read("browser_scroll", { snapshotId, pixels: 200 });
    assert.equal(scroll.isError, false);
    assert.match(
      scroll.content[0].text,
      /^snapshotId: .*\n[\s\S]*\[scroll 200px/,
    );
    assert.notEqual(
      scroll.content[0].text.split("\n")[0].split(" ")[1],
      snapshotId,
    );
    assert.equal(await tab.evaluate(() => scrollY), 200);
    assert.equal(
      await sw.evaluate(async () => {
        const { box } = await chrome.storage.session.get("box");
        return (await chrome.tabs.get(box)).active;
      }),
      false,
    );
    const jump = async (ref, replace = false) => {
      const snapshot = (await read()).content[0].text;
      if (ref.startsWith("s")) assert.match(snapshot, /\[s1 h2\] Details/);
      const args = { snapshotId: snapshot.split("\n")[0].split(" ")[1], ref };
      if (replace)
        await tab.evaluate(() => {
          const heading = document.querySelector("h2");
          heading.replaceWith(heading.cloneNode(true));
        });
      const result = await read("browser_jump", args);
      assert.equal(result.isError, replace);
      assert.equal((await read("browser_jump", args)).isError, true);
    };
    await jump("s1", true);
    assert.equal(await tab.evaluate(() => scrollY), 200);
    await jump("s1");
    assert(await tab.evaluate(() => scrollY > 1900));
    await jump("e2");
    assert(
      await tab.evaluate(
        () =>
          scrollY < 200 &&
          !window.didClick &&
          document.activeElement === document.body,
      ),
    );
    assert.equal(await state(), "running");
    console.log(
      "Heading jumps, stale refs and non-activating control jumps passed",
    );
    const next = await read();
    const pending = read("browser_click", {
      snapshotId: next.content[0].text.split("\n")[0].split(" ")[1],
      ref: "e2",
    });
    await panel.waitForSelector("#preview");
    await marker("Nodus · AI");
    assert.equal(await state(), "running");
    await click("pause");
    await marker("Nodus · Paused");
    assert.equal((await pending).isError, true);
    assert.equal((await read()).isError, true);
    await click("resume");
    await panel.waitForSelector("#pause");
    assert.match((await read()).content[0].text, /Continue/);
    await tab.reload();
    await panel.getByText("Manual review", { exact: true }).waitFor();
    await panel.getByText(/Background access ended because/).waitFor();
    assert.equal(await sw.evaluate(() => chrome.action.getBadgeText({})), "!");
    const manual = read();
    await panel.waitForSelector("#deny");
    await click("deny");
    assert.equal((await manual).isError, true);
    await tab.locator("input[type=password]").evaluate((el) => el.remove());
    await tab.evaluate(() => scrollTo(0, 0));
    await enable();
    assert.match((await read()).content[0].text, /Example/);
    await tab.evaluate(() =>
      document.body.setAttribute("data-sitekey", "test"),
    );
    assert.equal((await read()).isError, true);
    await panel.getByText(/Complete the CAPTCHA/).waitFor();
    await tab.reload();
    assert.equal(await state(), "waiting");
    await click("resume");
    await panel.getByText("Manual review", { exact: true }).waitFor();
    assert.equal(
      (await read("box_request_help", { reason: "guidance" })).content[0].text,
      "waiting",
    );
    await panel.getByText(/agent needs guidance/).waitFor();
    assert.equal((await read("box_complete")).content[0].text, "waiting");
    await click("resume");
    await panel.getByText("Manual review", { exact: true }).waitFor();
    assert.equal((await read("box_complete")).content[0].text, "completed");
    await panel.getByText("Task complete", { exact: true }).waitFor();
    assert.equal((await read()).isError, true);
    assert.equal(await panel.locator("#resume").isVisible(), false);
    await click("pairCancel");
    await panel.waitForSelector("#pairStart");
    assert.equal((await read("box_status")).isError, true);
    await click("stop");
    await marker(null);
    await panel.waitForSelector("form");
    await panel.getByText("Local relay offline").waitFor();
    assert.equal(tab.isClosed(), false);
    assert.equal((await read()).isError, true);
    await app.close();
    const key =
      "nodus1-codex-actions-" +
      crypto.randomUUID().replaceAll("-", "").repeat(2);
    const relay = new Relay(true);
    let browserSocket;
    const trusted = withBrowser((socket) => {
      browserSocket = socket;
      authenticate(socket, relay, key);
    });
    await trusted.listen({
      host: "127.0.0.1",
      port: Number(new URL(address).port),
    });
    try {
      await panel.click("#remember summary");
      await panel.fill("#agentKey", key);
      await panel.click("#saveAgent");
      await panel.getByText("Connected", { exact: true }).waitFor();
      await tab.bringToFront();
      await click("current");
      await panel.waitForSelector("#release");
      await tab.locator("input[type=password]").evaluate((el) => el.remove());
      const request = () => relay.request(AbortSignal.timeout(5000));
      const first = request();
      await panel.waitForSelector("#preview");
      await click("preview");
      await panel.waitForSelector("#share");
      await click("share");
      assert.match(await first, /Example/);
      await panel.waitForSelector("#enable");
      assert.equal(await panel.locator("#code").isVisible(), false);
      await click("enable");
      await panel.waitForSelector("#pause");
      await popup.bringToFront();
      assert.match(await request(), /Example/);
      await panel.getByText(/Until tab closes/).waitFor();
      await tab.goto("http://127.0.0.1:19890/same-origin");
      await tab.locator("input[type=password]").evaluate((el) => el.remove());
      assert.match(await request(), /Example/);
      browserSocket.terminate();
      await panel
        .getByText("Connected", { exact: true })
        .waitFor({ state: "hidden" });
      await panel.getByText("Connected", { exact: true }).waitFor();
      assert.match(await request(), /Example/);
      console.log(
        "Same-origin navigation and verified reconnect preserved access",
      );
      await click("toggle");
      await panel.getByText("Disconnected", { exact: true }).waitFor();
      await click("toggle");
      await panel.getByText("Connected", { exact: true }).waitFor();
      await panel.getByText("Manual review", { exact: true }).waitFor();
      const pendingReview = request();
      await panel.waitForSelector("#deny");
      await click("deny");
      assert.equal(await pendingReview, "");
      await tab.bringToFront();
      await panel.waitForSelector("#startReading");
      await click("startReading");
      await panel.waitForSelector("#pause");
      await popup.bringToFront();
      assert.match(await request(), /Example/);
      await click("toggle");
      await panel.getByText("Disconnected", { exact: true }).waitFor();
      await click("toggle");
      await panel.getByText("Connected", { exact: true }).waitFor();
      await tab.bringToFront();
      const waiting = request();
      await panel.waitForSelector("#deny");
      await click("startReading");
      assert.match(await waiting, /Example/);
      await panel.waitForSelector("#pause");
      console.log("Direct access before and during a pending read passed");
      await tab.evaluate(() => {
        document.body.innerHTML = "";
      });
      const delayed = request();
      await new Promise((resolve) => setTimeout(resolve, 220));
      await tab.evaluate(() => {
        document.body.innerHTML = "<h1>Loaded after hydration</h1>";
      });
      assert.match(await delayed, /Loaded after hydration/);
      await tab.evaluate(() => {
        document.body.innerHTML = "";
      });
      const cancelled = request();
      await new Promise((resolve) => setTimeout(resolve, 180));
      await click("pause");
      await panel.waitForSelector("#resume");
      assert.equal(await cancelled, "");
      await tab.evaluate(() => {
        document.body.innerHTML = "<h1>Restored</h1>";
      });
      await click("resume");
      await panel.waitForSelector("#pause");
      assert.match(await request(), /Restored/);
      console.log(
        "Empty document recovery and pause during readiness wait passed",
      );
      await tab.goto("https://www.google.com/");
      await panel.getByText("Manual review", { exact: true }).waitFor();
      assert.equal(await panel.locator("#pause").isVisible(), false);
      await tab.bringToFront();
      await click("autonomous");
      await panel.waitForSelector("#pause", { timeout: 3000 });
      await popup.bringToFront();
      async function act(action) {
        const snapshotId = (await request()).split("\n")[0].split(" ")[1];
        assert(snapshotId);
        return relay.request(AbortSignal.timeout(5000), {
          snapshotId,
          ...action,
        });
      }
      const googleId = (await request()).split("\n")[0].split(" ")[1];
      await tab.evaluate(() => {
        const link = document.querySelector("a");
        link.replaceWith(link.cloneNode(true));
      });
      const landed = await relay.request(AbortSignal.timeout(5000), {
        kind: "click",
        snapshotId: googleId,
        ref: "e1",
      });
      assert.match(landed, /^snapshotId: [^\n]+\n[\s\S]*Destination/);
      await tab.waitForURL("https://example.org/");
      assert.equal(ctx.pages().length, pages);
      const buy = relay.request(AbortSignal.timeout(5000), {
        kind: "click",
        ref: "e1",
        snapshotId: landed.split("\n")[0].split(" ")[1],
      });
      await panel.waitForSelector("#deny");
      await click("deny");
      assert.equal(await buy, "denied");
      assert.match(
        await act({ kind: "search", query: "pink headphones" }),
        /Search fixture/,
      );
      await tab.waitForURL("**/search?q=pink+headphones");
      assert.match(await request(), /Search fixture/);
      console.log(
        "Cross-site background link, button review and search passed",
      );
      await tab.route("https://www.amazon.in/**", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<h1>Amazon fixture</h1>",
        }),
      );
      await tab.goto("https://www.amazon.in/");
      assert.match(
        await act({ kind: "search", query: "pink headphones under 300" }),
        /Amazon fixture/,
      );
      await tab.waitForURL(
        "https://www.amazon.in/s?k=pink+headphones+under+300",
      );
      assert.match(await request(), /Amazon fixture/);
      await tab.close();
      await panel.waitForSelector("form");
      await click("forget");
      await panel.getByText("Local relay offline").waitFor();
      console.log(
        "Verified agent approval, background read and reconnect without grants passed",
      );
    } finally {
      await trusted.close();
    }
    console.log(
      "Background reading, scrolling, sensitive page blocking, pause, resume, navigation and stop passed",
    );
  } finally {
    await ctx.close();
  }
} finally {
  await app.close();
  await rm(path, { recursive: true, force: true });
}
