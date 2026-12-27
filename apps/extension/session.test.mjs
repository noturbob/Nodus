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

test("handoff revokes grants and completion stays locked until release", () => {
  let view;
  const s = session(
    (v) => {
      view = v;
    },
    () => {},
  );
  const id = crypto.randomUUID();
  s.offer(4, id);
  s.control("enable", 4, id.slice(0, 8));
  s.signal(4, "captcha");
  assert.equal(s.current, undefined);
  assert.equal(s.state, "waiting");
  assert.match(view.notice, /CAPTCHA/);
  s.signal(4, "complete");
  assert.equal(s.state, "waiting");
  assert.throws(() => s.control("resume", 2));
  s.control("resume", 4);
  assert.equal(s.state, "manual");
  s.signal(4, "complete");
  assert.equal(s.state, "completed");
  assert.throws(() => s.control("resume", 4));
  s.reset();
  assert.equal(s.state, "manual");
});

test("remembered approvals are bound to one snapshot and tab", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let view;
  const s = session(
    (v) => {
      view = v;
    },
    () => {},
  );
  const snapshot = crypto.randomUUID();
  s.offer(3, snapshot, true);
  const first = view.approvalId;
  assert.ok(first);
  assert.equal(s.state, "manual");
  assert.throws(() => s.control("enable", 4, first));
  s.offer(3, crypto.randomUUID(), true);
  assert.throws(() => s.control("enable", 3, first));
  s.offer(3, snapshot, true);
  assert.throws(() => s.control("enable", 3, snapshot.slice(0, 8)));
  s.offer(3, snapshot, true);
  const latest = view.approvalId;
  s.control("enable", 3, latest);
  assert.equal(s.current.anchor, snapshot);
  assert.equal(view.approvalId, undefined);
  s.stop("Disconnected");
  assert.throws(() => s.control("enable", 3, latest));
  s.offer(3, snapshot);
  assert.equal(view.approvalId, undefined);
  assert.throws(() => s.control("enable", 3, latest));
});

test("Google search permission stays with its grant", () => {
  let view;
  const s = session(
    (v) => {
      view = v;
    },
    () => {},
  );
  s.offer(1, crypto.randomUUID(), true);
  s.control("enable", 1, view.approvalId, "public search");
  assert.equal(s.current.query, "public search");
  assert(!JSON.stringify(view).includes("public search"));
  s.stop("Page changed");
  assert.equal(s.current, undefined);
});
