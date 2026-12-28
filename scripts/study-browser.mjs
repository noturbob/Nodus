// Local diagnostic, not a production benchmark. No account, extension or model.
import assert from "node:assert/strict";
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
  const invoke = async (action = null, findStep = 0) =>
    tab.evaluate(
      `(() => {const start=performance.now();const value=(${extract.toString()})(...${JSON.stringify([id, snapshotLimit, action, !!action, { findStep, anchor: id, acrossSites: true, deadline: Date.now() + 10000 }, ""])});return {value,ms:performance.now()-start}})()`,
    );
  console.log("Chromium", browser.version());
  // All requests are intercepted locally, including the Shorts fixture.
  const player =
    '<video style="width:360px;height:640px;display:block;margin:auto"></video><button>Play</button>';
  await tab.setContent(player);
  assert.doesNotMatch((await invoke()).value, /Play current Short/);
  await tab.goto("https://www.youtube.com/shorts/fixture");
  await tab.setContent(player);
  await tab.evaluate(() => {
    window.attempts = 0;
    HTMLMediaElement.prototype.play = async () => {
      window.attempts++;
      throw new DOMException("Autoplay blocked", "NotAllowedError");
    };
  });
  const play = { kind: "click", ref: "e1", snapshotId: id };
  assert.match((await invoke()).value, /\[e1 button\] Play current Short/);
  assert.equal(await tab.evaluate(() => window.attempts), 0);
  await tab.evaluate(() =>
    document
      .querySelector("video")
      .replaceWith(document.querySelector("video").cloneNode()),
  );
  assert.equal((await invoke(play)).value, "stale");
  await invoke();
  assert.equal((await invoke(play)).value, "playback");
  const blocked = (await invoke()).value;
  assert.match(blocked, /playback blocked/);
  assert.match(blocked, /Start Short muted/);
  assert.equal((await invoke(play)).value, "playback");
  assert.doesNotMatch((await invoke()).value, /Start Short muted/);
  assert.equal(
    await tab.evaluate(() => document.querySelector("video").muted),
    false,
  );
  assert.doesNotMatch(blocked, /Play current Short/);
  assert.equal((await invoke(play)).value, "review");
  assert.equal(await tab.evaluate(() => window.attempts), 2);
  await tab.goto("https://www.youtube.com/shorts/poster");
  await tab.setContent(
    '<ytd-shorts><button aria-label="Play"></button></ytd-shorts>',
  );
  await tab.evaluate(() => {
    window.starts = 0;
    document.querySelector("button").onclick = () => window.starts++;
  });
  assert.match((await invoke()).value, /Play current Short/);
  await tab.evaluate(() =>
    document.querySelector("button").setAttribute("aria-label", "Pause"),
  );
  assert.equal((await invoke(play)).value, "stale");
  await tab.evaluate(() =>
    document.querySelector("button").setAttribute("aria-label", "Play"),
  );
  await invoke();
  assert.equal((await invoke(play)).value, "playback");
  assert.doesNotMatch((await invoke()).value, /Play current Short/);
  assert.equal(await tab.evaluate(() => window.starts), 1);
  assert.match((await invoke()).value, /Short playback unconfirmed/);
  await tab.goto("https://www.youtube.com/shorts/overlay");
  await tab.setContent(
    '<ytd-shorts><div style="height:650px" id="player"><video hidden></video><button aria-label="Play"></button></div></ytd-shorts>',
  );
  await tab.evaluate(() => {
    window.calls = 0;
    document.querySelector("video").srcObject = new MediaStream();
    document.querySelector("video").play = async () => window.calls++;
  });
  await invoke();
  assert.equal((await invoke(play)).value, "playback");
  assert.equal(await tab.evaluate(() => window.calls), 1);
  await tab.goto("https://www.youtube.com/shorts/second");
  await tab.setContent(`<ytd-reel-video-renderer is-active style="display:block;height:640px">
    <video style="opacity:0"></video><button aria-label="Play"></button>
    </ytd-reel-video-renderer><video hidden></video>`);
  await tab.evaluate(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const video = document.querySelector("video");
    video.srcObject = canvas.captureStream(10);
    setInterval(() => ctx.fillRect(0, 0, 10, 10), 80);
  });
  assert.match((await invoke()).value, /Play current Short/);
  assert.equal((await invoke(play)).value, "playback");
  await tab.waitForFunction(
    () => document.querySelector("video").currentTime > 0.1,
    null,
    { timeout: 4000 },
  );
  assert.match((await invoke()).value, /Short playing/);
  assert.equal(
    await tab.evaluate(() => document.querySelector("video[hidden]").paused),
    true,
  );
  await tab.evaluate(() => document.querySelector("video").pause());
  assert.match((await invoke()).value, /Short paused/);
  assert.doesNotMatch((await invoke()).value, /Play current Short/);
  console.log("Short playback, blocked start and manual pause passed");
  await tab.goto("https://fixture.example/");
  await tab.setContent(`<!doctype html><style>
    body {margin:0;height:728px}
    main {height:640px;overflow-y:auto;scroll-snap-type:y mandatory}
    section {height:640px;scroll-snap-align:start}
    </style><main><section>First</section><section>Second</section><section>Third</section></main>`);
  await invoke();
  for (const [pixels, expected] of [
    [1200, 640],
    [1200, 1280],
    [-1200, 640],
  ]) {
    await invoke({ kind: "scroll", snapshotId: id, pixels });
    assert.deepEqual(
      await tab.evaluate(() => [
        scrollY,
        document.querySelector("main").scrollTop,
      ]),
      [0, expected],
    );
    assert.ok(
      (await invoke()).value.includes(`[scroll ${expected}px / 1280px]`),
    );
  }
  const next = { kind: "find", text: "Third", snapshotId: id };
  assert.equal((await invoke(next)).value, "advanced");
  assert.match((await invoke(next, 1)).value, /find found after 1 scrolls/);
  const link = '<a href="/daily">Daily dive</a>';
  await tab.setContent('<h1>Start</h1><div style="height:4000px"></div>');
  await invoke();
  const scan = { kind: "find", text: "absent", snapshotId: id };
  assert.equal((await invoke(scan)).value, "advanced");
  await tab.evaluate(() => window.scrollTo(0, 0));
  assert.match((await invoke(scan, 1)).value, /find stalled after 1 scrolls/);
  await invoke();
  assert.equal((await invoke(scan)).value, "advanced");
  await tab.evaluate(() => document.body.setAttribute("data-sitekey", "demo"));
  assert.equal((await invoke(scan, 1)).value, "captcha");
  await tab.evaluate(() => window.scrollTo(0, 0));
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
    const result = (await invoke({ kind: "jump", ref: "e1", snapshotId: id }))
      .value;
    assert.equal(result === "stale", kind === "href");
    console.log("jump after", kind, result);
  }
  await tab.setContent(link);
  await invoke();
  await tab.evaluate(() => {
    const a = document.querySelector("a");
    a.replaceWith(a.cloneNode(true), a.cloneNode(true));
  });
  assert.equal(
    (await invoke({ kind: "jump", ref: "e1", snapshotId: id })).value,
    "stale",
  );
  for (const [html, expected] of [
    ['<input type="password" hidden value="occupied">', "login"],
    ['<div data-sitekey="fixture"></div>', "captcha"],
    ['<div hidden><iframe title="captcha"></iframe></div>', "captcha"],
    ['<input autocomplete="cc-number">', "payment"],
    ['<input hidden autocomplete="one-time-code" value="123">', "verification"],
  ]) {
    await tab.setContent(html);
    assert.equal((await invoke()).value, expected);
  }
  for (const [name, html] of [
    ["hidden password", '<input hidden type="password">'],
    ["hidden captcha", '<div hidden data-sitekey="fixture"></div>'],
    ["hidden payment", '<input hidden autocomplete="cc-number">'],
    ["empty", ""],
    ["custom button", '<div role="button" tabindex="0">Play</div>'],
  ]) {
    await tab.setContent(html);
    const value = (await invoke()).value;
    if (name.startsWith("hidden") || name === "empty")
      assert.equal(value, "loading");
    console.log(name, JSON.stringify(value));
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
    assert(value.length <= snapshotLimit);
    assert.match(
      value,
      new RegExp("\\[e[0-9]+ link\\] Result " + (size - 1) + "\\n"),
    );
    assert.doesNotMatch(value, /^snapshotId: .*\n\[e1 link\] Result 0\n/);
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
