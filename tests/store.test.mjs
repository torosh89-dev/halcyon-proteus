import test from "node:test";
import assert from "node:assert/strict";
import { settings, keep, packBeaches, restoreBeaches, blankCourse } from "../js/store.js";

test("beaches can be backed up and brought back, and nothing here is replaced", () => {
  const a = { ...blankCourse("Boscombe"), buoys: [{ lat: 50.7, lon: -1.9, type: "turn", side: "bow", seen: 5, acc: 4 }], finish: { lat: 50.71, lon: -1.9 } }; keep({ course: a }); const file = packBeaches();
  assert.equal(restoreBeaches(file), 0); settings.courses = []; settings.course = blankCourse(); assert.equal(restoreBeaches(file), 1); assert.deepEqual(settings.courses[0], a); assert.equal(settings.course.id, a.id);
  keep({ course: { ...a, buoys: [] , name: "Boscombe" } }); assert.equal(restoreBeaches(file), 1); assert.equal(settings.courses.length, 2); assert.match(settings.courses[1].name, /copy/);
});
test("a file that isn't a backup, or holds nonsense, does no harm", () => {
  const n = settings.courses.length; assert.throws(() => restoreBeaches("hello")); assert.throws(() => restoreBeaches("{}")); assert.throws(() => restoreBeaches("null"));
  assert.equal(restoreBeaches(JSON.stringify({ proteus: "beaches", courses: [null, { buoys: [{ lat: 999, lon: 0 }, { lat: "1", lon: 2 }] }, { id: "<img>", name: "X".repeat(99), buoys: [{ lat: 1, lon: 2, type: "evil", junk: 1 }] }] })), 1); const c = settings.courses.at(-1); assert.equal(settings.courses.length, n + 1); assert.equal(c.name.length, 30); assert.ok(!/</.test(c.id)); assert.deepEqual(c.buoys, [{ lat: 1, lon: 2 }]);
});
