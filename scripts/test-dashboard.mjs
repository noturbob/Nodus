import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";

const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    "0",
  ],
  { cwd: "apps/dashboard", stdio: ["ignore", "pipe", "inherit"] },
);
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Next startup timed out")),
      15000,
    );
    server.once("exit", () => {
      clearTimeout(timer);
      reject(new Error("Next stopped"));
    });
    server.stdout.on("data", (chunk) => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
  });
  browser = await chromium.launch({ channel: "chromium", headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  let signedIn = true;
  let device = null;
  await page.route("**/account", async (route) => {
    const request = route.request();
    if (!signedIn) return route.fulfill({ status: 401 });
    if (request.method() === "GET")
      return route.fulfill({ json: { clients: { Claude: "client" }, device } });
    const body = request.postDataJSON();
    if (body.op === "logout") signedIn = false;
    if (body.op === "revoke") device = null;
    if (body.op === "enroll") {
      device = { ...body, online: false, created: Date.now() };
      return route.fulfill({ json: { key: "fixture-key" } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto(String(url));
  await page.getByPlaceholder("Firefox on laptop").fill("Firefox test");
  await page.getByText("Create device key").click();
  await page.getByText("Firefox test", { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel("Private device key").inputValue(),
    "fixture-key",
  );
  await page.getByText("Hide key").click();
  await page.reload();
  await page.getByText("Firefox test", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Private device key").count(), 0);
  await page.setViewportSize({ width: 375, height: 780 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByText("Revoke access").click();
  await page.getByText("Add a browser").waitFor();
  await page.getByText("Sign out").click();
  await page.getByText(/Sign in to Nodus/).waitFor();
  console.log(
    "Dashboard enrollment, key hiding, mobile layout, revocation and logout passed with fixture API",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
}
