import assert from "node:assert/strict";
import test from "node:test";
import {
  canStartImpersonation,
  canImpersonateRole,
  canRestoreAdminSession,
} from "./auth-impersonation.ts";

test("only admins can start user impersonation", () => {
  assert.equal(canStartImpersonation("admin"), true);
  assert.equal(canStartImpersonation("pic"), false);
  assert.equal(canStartImpersonation("asisten"), false);
  assert.equal(canStartImpersonation("user"), false);
});

test("only regular users can be impersonated", () => {
  assert.equal(canImpersonateRole("user"), true);
  assert.equal(canImpersonateRole("admin"), false);
  assert.equal(canImpersonateRole("pic"), false);
  assert.equal(canImpersonateRole("asisten"), false);
});

test("admin restoration requires the matching signed backup identity", () => {
  assert.equal(canRestoreAdminSession("user", 12, 12, "admin"), true);
  assert.equal(canRestoreAdminSession("user", 12, 13, "admin"), false);
  assert.equal(canRestoreAdminSession("user", 12, 12, "pic"), false);
  assert.equal(canRestoreAdminSession("admin", 12, 12, "admin"), false);
  assert.equal(canRestoreAdminSession("user", undefined, 12, "admin"), false);
});