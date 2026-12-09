import assert from "node:assert/strict";
import test from "node:test";
import { canCloseEvent, isEventAccessible } from "./event-access.ts";

test("open sub event under open main event is accessible", () => {
  assert.equal(isEventAccessible("open", "open"), true);
});

test("closed main event blocks its sub events", () => {
  assert.equal(isEventAccessible("open", "closed"), false);
});

test("closed sub event is not accessible", () => {
  assert.equal(isEventAccessible("closed", "open"), false);
});

test("only admin can close a main event", () => {
  assert.equal(canCloseEvent("admin", true), true);
  assert.equal(canCloseEvent("pic", true), false);
  assert.equal(canCloseEvent("admin", false), false);
});
