import assert from "node:assert/strict";
import test from "node:test";
import { session } from "./session.ts";

test("background consent is single-use, tab-bound and expires", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const id = crypto.randomUUID();
  const code = id.slice(0, 8);
  let updates;
  let canceled = 0;
  const s = session(
    (value) => {
      updates = value;
    },
    () => canceled++,
  );
  const enable = () => s.control("enable", 1, code);
  s.offer(1, id);
  assert.throws(() => s.control("enable", 2, code));
  assert.throws(() => s.control("enable", 1, "wrong"));
  assert.throws(enable);
  s.offer(1, id);
  t.mock.timers.tick(120000);
  assert.throws(enable);
  s.offer(1, id);
  enable();
  assert.throws(enable);
  s.control("pause", 1);
  assert.equal(canceled, 1);
  assert.equal(s.current.paused, true);
  s.control("resume", 1);
  assert.equal(s.current.paused, false);
  t.mock.timers.tick(600000);
  assert.equal(s.current, undefined);
  assert.throws(() => s.control("resume", 1));
  s.offer(1, id);
  enable();
  for (let i = 0; i < 29; i++) {
    t.mock.timers.tick(60000);
    s.record("Scroll");
  }
  assert.equal(updates.events.length, 8);
  assert.equal(updates.mode, "running");
  t.mock.timers.tick(60000);
  assert.equal(updates.mode, "manual");
  assert.equal(s.current, undefined);
});
