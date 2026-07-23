import { test } from "node:test";
import assert from "node:assert/strict";
import { planReconcile, buildPayload } from "../src/lib/sync-merge.mjs";

// Empty state helpers.
const empty = () => ({ base: {}, mtimes: {}, tombstones: {} });

test("first sync of local notes stamps now and pushes all", () => {
  const local = { "A.md": "a", "B.md": "b" };
  const { writes, deletes, mtimes } = planReconcile(local, empty(), null, 1000);
  assert.deepEqual(deletes, []);
  assert.deepEqual(writes, []); // nothing remote to adopt
  assert.equal(mtimes["A.md"], 1000);
  assert.equal(mtimes["B.md"], 1000);
  const payload = buildPayload(local, mtimes, {}, 1000);
  assert.equal(payload.notes["A.md"].c, "a");
  assert.equal(payload.notes["A.md"].m, 1000);
});

test("remote newer than local is adopted (write applied)", () => {
  const local = { "A.md": "old" };
  const state = { base: { "A.md": "old" }, mtimes: { "A.md": 1000 }, tombstones: {} };
  const remote = { notes: { "A.md": { c: "new", m: 2000 } }, deleted: {} };
  const { writes, mtimes } = planReconcile(local, state, remote, 1500);
  // local unchanged vs base (old===old) so local mtime stays 1000; remote 2000 wins
  assert.deepEqual(writes, [{ path: "A.md", content: "new" }]);
  assert.equal(mtimes["A.md"], 2000);
});

test("local newer than remote is kept (no write, local mtime wins)", () => {
  const local = { "A.md": "edited" };
  const state = { base: { "A.md": "old" }, mtimes: { "A.md": 1000 }, tombstones: {} };
  const remote = { notes: { "A.md": { c: "remote", m: 1200 } }, deleted: {} };
  const { writes, mtimes } = planReconcile(local, state, remote, 5000);
  // local changed (edited !== old) → mtime stamped 5000 > remote 1200 → local wins
  assert.deepEqual(writes, []);
  assert.equal(mtimes["A.md"], 5000);
});

test("local deletion becomes a tombstone and propagates", () => {
  const local = {}; // A.md was in base, now gone
  const state = { base: { "A.md": "x" }, mtimes: { "A.md": 1000 }, tombstones: {} };
  const { deletes, tombstones } = planReconcile(local, state, null, 3000);
  assert.deepEqual(deletes, []);
  assert.equal(tombstones["A.md"], 3000);
});

test("remote deletion propagates locally when newer", () => {
  const local = { "A.md": "x" };
  const state = { base: { "A.md": "x" }, mtimes: { "A.md": 1000 }, tombstones: {} };
  const remote = { notes: {}, deleted: { "A.md": 5000 } };
  const { deletes, tombstones } = planReconcile(local, state, remote, 1500);
  assert.deepEqual(deletes, ["A.md"]);
  assert.equal(tombstones["A.md"], 5000);
});

test("remote deletion is ignored when local edit is newer (edit resurrects)", () => {
  const local = { "A.md": "edited" };
  const state = { base: { "A.md": "old" }, mtimes: { "A.md": 1000 }, tombstones: {} };
  const remote = { notes: {}, deleted: { "A.md": 1200 } };
  const { writes, deletes } = planReconcile(local, state, remote, 5000);
  // local edit stamps 5000 > remote tombstone 1200 → note survives, no delete
  assert.deepEqual(deletes, []);
  assert.deepEqual(writes, []);
});

test("tombstones older than 30 days are pruned", () => {
  const state = {
    base: {},
    mtimes: {},
    tombstones: { "Old.md": 1000, "Keep.md": 9_999_999_999_999 },
  };
  const { tombstones } = planReconcile({}, state, null, 10_000_000_000_000);
  assert.equal("Old.md" in tombstones, false);
  assert.equal("Keep.md" in tombstones, true);
});

test("buildPayload omits notes whose tombstone mtime beats their mtime", () => {
  const local = { "A.md": "x" };
  const mtimes = { "A.md": 1000 };
  const tombstones = { "A.md": 5000 };
  const payload = buildPayload(local, mtimes, tombstones, 6000);
  assert.equal("A.md" in payload.notes, false);
  assert.equal(payload.deleted["A.md"], 5000);
});

test("non-conflicting divergent notes merge both ways", () => {
  // Device A has A.md (edited locally), Device B pushed B.md remotely.
  const local = { "A.md": "a-edited" };
  const state = { base: { "A.md": "a" }, mtimes: { "A.md": 1000 }, tombstones: {} };
  const remote = { notes: { "B.md": { c: "b", m: 2000 } }, deleted: {} };
  const { writes, mtimes } = planReconcile(local, state, remote, 5000);
  // B.md adopted (write), A.md kept locally (mtime 5000)
  assert.deepEqual(writes, [{ path: "B.md", content: "b" }]);
  assert.equal(mtimes["A.md"], 5000);
  assert.equal(mtimes["B.md"], 2000);
});
