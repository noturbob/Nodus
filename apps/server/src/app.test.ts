import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.ts";

test("health reports protocol version", async (t) => {
  const app = createApp();
  t.after(() => app.close());
  const result = await app.inject("/health");
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json(), { status: "ok", protocolVersion: 1 });
});
