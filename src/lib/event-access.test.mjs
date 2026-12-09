import assert from "node:assert/strict";
import test from "node:test";
import {
  canCloseEvent,
  canCreateMainEvent,
  getVisibleEventsQuery,
  isEventAccessible,
} from "./event-access.ts";

test("open sub event under open main event is accessible", () => {
  assert.equal(isEventAccessible("open", "open"), true);
});

test("closed main event blocks its sub events", () => {
  assert.equal(isEventAccessible("open", "closed"), false);
});

test("closed sub event is not accessible", () => {
  assert.equal(isEventAccessible("closed", "open"), false);
});

test("closed events are excluded from every non-admin event list", () => {
  for (const role of ["pic", "asisten", "user"]) {
    const query = getVisibleEventsQuery({ role, userId: 7 });
    assert.match(query.sql, /e\.status = 'open'/);
    assert.match(query.sql, /p\.status IS NULL OR p\.status = 'open'/);
  }
});

test("only admins can create main events", () => {
  assert.equal(canCreateMainEvent("admin"), true);
  assert.equal(canCreateMainEvent("pic"), false);
  assert.equal(canCreateMainEvent("asisten"), false);
  assert.equal(canCreateMainEvent("user"), false);
});

test("only admin can close a main event", () => {
  assert.equal(canCloseEvent("admin", true), true);
  assert.equal(canCloseEvent("pic", true), false);
  assert.equal(canCloseEvent("admin", false), false);
});
