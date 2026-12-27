import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const dir = resolve("apps/extension/.output/chrome-mv3");
await mkdir("artifacts", { recursive: true });
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 800 },
  ignoreDefaultArgs: ["--disable-extensions"],
  args: [
    "--disable-gpu",
    `--disable-extensions-except=${dir}`,
    `--load-extension=${dir}`,
  ],
});
try {
  const worker =
    ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  const page = await ctx.newPage();
  await page.goto(new URL("popup.html", worker.url()).href);
  await page.waitForSelector("form");
  // The frame loads the unchanged packaged popup. The surrounding copy describes it.
  await page.setContent(`<!doctype html><html lang="en"><title>Nodus preview</title>
 <style>
 body{margin:0;color:#123d33;display:flex;height:800px;align-items:center;justify-content:space-evenly;background:linear-gradient(90deg,#fafbf7 52%,transparent 52%),radial-gradient(#94b5a5 1px,transparent 1px) 0 0/16px 16px,#d6ece1;font-family:system-ui}
 article{width:560px}strong{font-size:34px;letter-spacing:-1px}h1{font-size:68px;line-height:1.06;letter-spacing:-3px;margin:65px 0 30px}p{font-size:25px;line-height:1.5;max-width:490px}
 iframe{background:#fafbf7;border:2px solid #123d33;border-radius:20px;box-shadow:14px 16px #85b5a2;width:352px;height:555px;transform:scale(1.1)}
 </style><article><strong>∩∪ &nbsp; Nodus</strong><h1>One tab for<br>your AI agent.</h1><p>Open Google in a new tab or choose a tab you already have open.</p></article><iframe title="Nodus popup" src="popup.html"></iframe></html>`);
  const popup = page.frameLocator("iframe");
  await popup.locator("#current").waitFor();
  await page.screenshot({ path: "artifacts/boxed-mode.png" });
  await popup.locator("#current").click();
  await popup.locator("#release").waitFor();
  await page.locator("h1").evaluate((el) => {
    el.textContent = "Keep control as you browse.";
  });
  await page.locator("p").evaluate((el) => {
    el.textContent =
      "Review requests, return to the boxed tab or end access without closing the page.";
  });
  await page.screenshot({ path: "artifacts/tab-controls.png" });
} finally {
  await ctx.close();
}
