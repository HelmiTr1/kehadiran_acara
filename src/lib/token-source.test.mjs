import assert from "node:assert/strict";
import test from "node:test";
import { getTokenSourceLabel } from "./token-source.ts";

test("token source label identifies PIC and assistant issuers", () => {
  assert.equal(getTokenSourceLabel({ name: "Dewi", role: "pic" }), "PIC: Dewi");
  assert.equal(
    getTokenSourceLabel({ name: "Raka", role: "asisten" }),
    "Asisten: Raka"
  );
});

test("token source label handles other roles and missing issuer", () => {
  assert.equal(getTokenSourceLabel({ name: "Admin", role: "admin" }), "Admin: Admin");
  assert.equal(getTokenSourceLabel({ name: null, role: null }), "PIC event");
});