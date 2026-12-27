import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

for (const target of ["firefox", "chrome", "edge", "safari"]) {
  const root = `apps/extension/.output/${target}-mv3`;
  const manifest = JSON.parse(await readFile(`${root}/manifest.json`, "utf8"));
  const chromium = target === "chrome" || target === "edge";
  assert.equal(manifest.permissions.includes("tabGroups"), target !== "safari");
  assert.equal(manifest.manifest_version, 3);
  assert.equal(
    manifest.permissions.includes("notifications"),
    target !== "safari",
  );
  await access(`${root}/nodus.png`);
  assert.deepEqual(manifest.host_permissions ?? [], []);
  assert.deepEqual(
    manifest.optional_host_permissions ?? [],
    target === "safari" ? [] : ["https://*/*"],
  );
  for (const permission of ["scripting", "activeTab"])
    assert.ok(manifest.permissions.includes(permission));
  assert.equal(manifest.permissions.includes("sidePanel"), chromium);
  assert.equal(
    manifest.side_panel?.default_path,
    chromium ? "sidepanel.html" : undefined,
  );
  assert.equal(
    manifest.sidebar_action?.default_panel,
    target === "firefox" ? "sidepanel.html" : undefined,
  );
  assert.equal(
    manifest.background.service_worker,
    chromium ? "background.js" : undefined,
  );
  assert.deepEqual(
    manifest.background.scripts,
    chromium ? undefined : ["background.js"],
  );
  if (target === "firefox")
    assert.match(
      manifest.content_security_policy.extension_pages,
      /connect-src ws:\/\/127\.0\.0\.1:8787;/,
    );
  for (const file of [
    manifest.action.default_popup,
    "sidepanel.html",
    "background.js",
  ])
    await access(`${root}/${file}`);
  console.log(target, "manifest OK");
}
