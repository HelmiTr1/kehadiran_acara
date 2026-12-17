import assert from "node:assert/strict";
import test from "node:test";
import {
  canCloseEvent,
  canCreateEvent,
  canCreateMainEvent,
  canCreateSubEventUnderMain,
  canGenerateEventToken,
  canGenerateTokenForEvent,
  canModifyEvent,
  canViewEventAttendance,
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

test("assistants can see open events owned by their assigned PIC", () => {
  const query = getVisibleEventsQuery({ role: "asisten", userId: 17 });
  assert.match(query.sql, /SELECT pic_user_id FROM pic_assistants WHERE assistant_user_id = \$1/);
  assert.deepEqual(query.args, [17]);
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

test("assistants can generate tokens but cannot create events", () => {
  assert.equal(canCreateEvent("admin"), true);
  assert.equal(canCreateEvent("pic"), true);
  assert.equal(canCreateEvent("asisten"), false);
  assert.equal(canCreateEvent("user"), false);
  assert.equal(canGenerateEventToken("admin"), true);
  assert.equal(canGenerateEventToken("pic"), true);
  assert.equal(canGenerateEventToken("asisten"), true);
  assert.equal(canGenerateEventToken("user"), false);
});

test("only assigned PICs and assistants can generate a token for their event", () => {
  assert.equal(canGenerateTokenForEvent("admin", false), true);
  assert.equal(canGenerateTokenForEvent("pic", true), true);
  assert.equal(canGenerateTokenForEvent("pic", false), false);
  assert.equal(canGenerateTokenForEvent("asisten", true), true);
  assert.equal(canGenerateTokenForEvent("asisten", false), false);
  assert.equal(canGenerateTokenForEvent("user", true), false);
});

test("assistants cannot edit or delete events, even when they own one", () => {
  assert.equal(canModifyEvent("asisten", true), false);
  assert.equal(canModifyEvent("asisten", false), false);
  assert.equal(canModifyEvent("pic", true), true);
  assert.equal(canModifyEvent("pic", false), false);
  assert.equal(canModifyEvent("admin", false), true);
});

test("admins can view attendance for closed sub events", () => {
  assert.equal(canViewEventAttendance("admin", false, false), true);
  assert.equal(canViewEventAttendance("admin", true, false), false);
  assert.equal(canViewEventAttendance("pic", false, false), false);
  assert.equal(canViewEventAttendance("asisten", false, false), false);
  assert.equal(canViewEventAttendance("pic", false, true), true);
});

test("only admin can close a main event", () => {
  assert.equal(canCloseEvent("admin", true), true);
  assert.equal(canCloseEvent("pic", true), false);
  assert.equal(canCloseEvent("admin", false), false);
});
