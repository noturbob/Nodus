// Local diagnostic, not a production benchmark. No account, extension or model.
import { chromium } from "playwright-core";
import { page as extract } from "../apps/extension/page.ts";
import { snapshotLimit } from "../packages/protocol/src/index.ts";

const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  const tab = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await tab.route("**/*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><body></body>",
    }),
  );
  await tab.goto("https://fixture.example/");
  const id = "12345678-1234-1234-1234-123456789abc";
  // Playwright takes a single argument. Bind the page function's positional parameters.
  const invoke = async (action = null) =>
    tab.evaluate(
      `(() => {const start=performance.now();const value=(${extract.toString()})(...${JSON.stringify([id, snapshotLimit, action, !!action, { anchor: id, acrossSites: true, deadline: Date.now() + 10000 }, ""])});return {value,ms:performance.now()-start}})()`,
    );
  console.log("Chromium", browser.version());
  const link = '<a href="/daily">Daily dive</a>';
  for (const kind of ["unchanged", "class", "replace", "href"]) {
    await tab.setContent(link);
    const locator = tab.getByRole("link", { name: "Daily dive", exact: true });
    await locator.waitFor({ state: "visible" });
    const { value } = await invoke();
    if (!value.includes("e1")) throw Error("Missing fixture link");
    await tab.evaluate((kind) => {
      const a = document.querySelector("a");
      if (kind === "class") a.className = "loaded";
      if (kind === "replace") a.replaceWith(a.cloneNode(true));
      if (kind === "href") a.href = "/different";
    }, kind);
    // Compare resolution without clicking. A matching label need not mean a matching destination.
    await locator.click({ trial: true, timeout: 2000 });
    console.log("Playwright trial", kind, await locator.getAttribute("href"));
    console.log(
      "jump after",
      kind,
      (await invoke({ kind: "jump", ref: "e1", snapshotId: id })).value,
    );
  }
  for (const [name, html] of [
    ["hidden password", '<input hidden type="password">'],
    ["hidden captcha", '<div hidden data-sitekey="fixture"></div>'],
    ["hidden payment", '<input hidden autocomplete="cc-number">'],
    ["empty", ""],
    ["custom button", '<div role="button" tabindex="0">Play</div>'],
  ]) {
    await tab.setContent(html);
    console.log(name, JSON.stringify((await invoke()).value));
  }
  for (const size of [30, 150, 600]) {
    await tab.setContent(
      Array.from(
        { length: size },
        (_, i) =>
          `<a style="display:block;height:60px" href="/${i}">Result ${i}</a>`,
      ).join(""),
    );
    await tab.evaluate(() => window.scrollTo(0, 0));
    await invoke();
    const times = [];
    for (let i = 0; i < 20; i++) times.push((await invoke()).ms);
    times.sort((a, b) => a - b);
    await tab.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const { value } = await invoke();
    console.log({
      size,
      medianMs: times[9],
      p95Ms: times[18],
      firstRefAfterScroll: value.split("\n")[1],
      lastHasRef: value
        .split("\n")
        .some(
          (line) =>
            line.includes(" link]") && line.endsWith(`Result ${size - 1}`),
        ),
    });
  }
} finally {
  await browser.close();
}
