import assert from "node:assert/strict";
import test from "node:test";
import {
  canCloseEvent,
  canCreateMainEvent,
  canCreateSubEventUnderMain,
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

test("PICs can see open main events even when another account created them", () => {
  const query = getVisibleEventsQuery({ role: "pic", userId: 7 });
  assert.match(query.sql, /e\.parent_event_id IS NULL/);
  assert.match(query.sql, /e\.status = 'open'/);
});

test("only admins can create main events", () => {
  assert.equal(canCreateMainEvent("admin"), true);
  assert.equal(canCreateMainEvent("pic"), false);
  assert.equal(canCreateMainEvent("asisten"), false);
  assert.equal(canCreateMainEvent("user"), false);
});

test("PICs can create their own sub events under an open main event", () => {
  assert.equal(canCreateSubEventUnderMain("pic"), true);
  assert.equal(canCreateSubEventUnderMain("admin"), true);
  assert.equal(canCreateSubEventUnderMain("asisten"), false);
  assert.equal(canCreateSubEventUnderMain("user"), false);
});

test("only admin can close a main event", () => {
  assert.equal(canCloseEvent("admin", true), true);
  assert.equal(canCloseEvent("pic", true), false);
  assert.equal(canCloseEvent("admin", false), false);
});
