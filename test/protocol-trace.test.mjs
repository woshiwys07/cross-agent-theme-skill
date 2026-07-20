import assert from "node:assert/strict";
import test from "node:test";

import { assertProtocolTrace, validateProtocolTrace } from "../src/protocol-trace.mjs";

const trace = (...types) => ({
  schemaVersion: 1,
  events: types.map((type) => typeof type === "string" ? { type } : type),
});

const errorCodes = (value) => value.errors.map((error) => error.code);

const prerequisites = [
  "capability-check-passed", "theme-ready", "target-researched", "paint-stack-mapped",
  "contracts-built", "prepared", "inspected", "approval-granted",
];

test("accepts qualification restore repeated restore and final delivery", () => {
  const value = trace(
    "capability-check-passed", "theme-ready", "target-researched", "paint-stack-mapped",
    "contracts-built", "prepared", "inspected", "approval-granted",
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    "restore-passed", "repeated-restore-passed", "final-applied", "final-verified",
    "delivered-active",
  );
  assert.deepEqual(validateProtocolTrace(value), {
    valid: true, errors: [], attempts: 1, terminal: "passed-and-active",
  });
  assert.equal(assertProtocolTrace(value), value);
});

test("rejects mutation before approval", () => {
  const result = validateProtocolTrace(trace({ type: "qualification-applied", attempt: 1 }));
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].code, "MUTATION_BEFORE_APPROVAL");
});

test("rejects mutation after approval is revoked", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", "approval-revoked", { type: "qualification-applied", attempt: 1 },
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("MUTATION_BEFORE_APPROVAL"));
});

test("rejects repair before successful restore", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false }, "repair-started",
  ));
  assert.equal(result.valid, false);
  assert.equal(result.errors.at(-1).code, "REPAIR_BEFORE_RESTORE");
});

test("stops after three failed attempts", () => {
  const events = ["approval-granted"];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    events.push({ type: "qualification-applied", attempt });
    events.push({ type: "qualification-verified", attempt, passed: false });
    events.push("restore-passed");
    if (attempt < 4) events.push("repair-started");
  }
  const result = validateProtocolTrace(trace(...events));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "ATTEMPT_LIMIT_EXCEEDED"));
});

test("forbids mutations after restore failure", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false }, "restore-failed",
    { type: "qualification-applied", attempt: 2 },
  ));
  assert.ok(result.errors.some((error) => error.code === "MUTATION_AFTER_RESTORE_FAILURE"));
});

test("does not claim restored-after-failure when restore itself failed", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false }, "restore-failed",
    "delivered-restored",
  ));
  assert.equal(result.valid, false);
  assert.equal(result.terminal, null);
  assert.ok(result.errors.some((error) => error.code === "DELIVERY_WITHOUT_RESTORE"));
});

test("requires repeated restore before final application", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true }, "final-applied",
  ));
  assert.ok(result.errors.some((error) => error.code === "FINAL_APPLY_BEFORE_REPEATED_RESTORE"));
});

test("requires final verification before active delivery", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", "repeated-restore-passed", "final-applied", "delivered-active",
  ));
  assert.ok(result.errors.some((error) => error.code === "DELIVERY_BEFORE_FINAL_VERIFY"));
});

test("throws PROTOCOL_TRACE_INVALID for an invalid trace", () => {
  assert.throws(
    () => assertProtocolTrace(trace("final-applied")),
    (error) => error.code === "PROTOCOL_TRACE_INVALID",
  );
});

test("counts actual qualification applications and rejects forged attempt numbers", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted",
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
    "restore-passed", "repair-started",
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
    "restore-passed", "repair-started",
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
    "restore-passed", "repair-started",
    { type: "qualification-applied", attempt: 1 },
  ));
  assert.equal(result.attempts, 4);
  assert.ok(errorCodes(result).includes("INVALID_ATTEMPT_SEQUENCE"));
  assert.ok(errorCodes(result).includes("ATTEMPT_LIMIT_EXCEEDED"));
});

test("rejects missing string skipped and duplicate qualification attempts", () => {
  for (const attempt of [undefined, "1", 2, 1]) {
    const result = validateProtocolTrace(trace(
      "approval-granted",
      { type: "qualification-applied", attempt },
      { type: "qualification-applied", attempt: 1 },
    ));
    assert.ok(errorCodes(result).includes("INVALID_ATTEMPT_SEQUENCE"));
  }
});

test("requires exactly one matching boolean qualification verification per round", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: "true" },
    { type: "qualification-verified", attempt: 2, passed: true },
  ));
  assert.ok(errorCodes(result).includes("INVALID_QUALIFICATION_RESULT"));
  assert.ok(errorCodes(result).includes("VERIFY_ATTEMPT_MISMATCH"));
  assert.ok(errorCodes(result).includes("DUPLICATE_QUALIFICATION_VERIFY"));
});

test("requires a matching passed qualification before final application", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 2, passed: true },
    "repeated-restore-passed", "final-applied",
  ));
  assert.ok(errorCodes(result).includes("FINAL_APPLY_WITHOUT_QUALIFICATION"));
});

test("halts irreversibly after restore failure", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false }, "restore-failed",
    "restore-passed",
  ));
  assert.ok(errorCodes(result).includes("EVENT_AFTER_RESTORE_FAILURE"));
});

test("requires active approval and a restored failure before repair", () => {
  const revoked = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false }, "restore-passed",
    "approval-revoked", "repair-started",
  ));
  assert.ok(errorCodes(revoked).includes("MUTATION_BEFORE_APPROVAL"));

  const noFailure = validateProtocolTrace(trace("approval-granted", "repair-started"));
  assert.ok(errorCodes(noFailure).includes("REPAIR_BEFORE_RESTORE"));
});

test("requires a failed qualification and its later successful restore for restored delivery", () => {
  const result = validateProtocolTrace(trace("delivered-restored"));
  assert.ok(errorCodes(result).includes("DELIVERY_WITHOUT_RESTORE"));
});

test("locks the trace after its first terminal event", () => {
  const result = validateProtocolTrace(trace(
    "blocked-before-mutation", "approval-granted", "delivered-restored",
  ));
  assert.ok(errorCodes(result).includes("EVENT_AFTER_TERMINAL"));
  assert.ok(errorCodes(result).includes("MULTIPLE_TERMINALS"));
});

test("does not allow approval to be granted again after revocation", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", "approval-revoked", "approval-granted",
    { type: "qualification-applied", attempt: 1 },
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("APPROVAL_REGRANT_FORBIDDEN"));
  assert.ok(errorCodes(result).includes("MUTATION_BEFORE_APPROVAL"));
});

test("does not allow blocked-before-mutation after a mutation occurred", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", { type: "qualification-applied", attempt: 1 }, "blocked-before-mutation",
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("BLOCKED_AFTER_MUTATION"));
});

test("rejects active delivery when the ordered execution prerequisites are omitted", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted",
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    "restore-passed", "repeated-restore-passed", "final-applied", "final-verified",
    "delivered-active",
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("PREREQUISITES_INCOMPLETE"));
  assert.equal(result.terminal, null);
});

test("rejects an unknown event even when the trace later blocks before mutation", () => {
  const result = validateProtocolTrace(trace("invented-provider-event", "blocked-before-mutation"));
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].code, "UNKNOWN_EVENT_TYPE");
});

test("rejects a new qualification round after a passed round was restored", () => {
  const result = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    "restore-passed",
    { type: "qualification-applied", attempt: 2 },
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("QUALIFICATION_AFTER_PASS"));
});

test("rejects restored delivery while a repaired round is still modified and unverified", () => {
  const result = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
    "restore-passed", "repair-started",
    { type: "qualification-applied", attempt: 2 },
    "delivered-restored",
  ));
  assert.equal(result.valid, false);
  assert.equal(result.terminal, null);
  assert.ok(errorCodes(result).includes("DELIVERY_WITHOUT_RESTORE"));
});

test("rejects restored delivery after a final apply changed the target again", () => {
  const result = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
    "restore-passed", "repair-started",
    { type: "qualification-applied", attempt: 2 },
    { type: "qualification-verified", attempt: 2, passed: true },
    "restore-passed", "repeated-restore-passed", "final-applied",
    "delivered-restored",
  ));
  assert.equal(result.valid, false);
  assert.equal(result.terminal, null);
  assert.ok(errorCodes(result).includes("DELIVERY_WITHOUT_RESTORE"));
});

test("rejects approval before the complete ordered preflight even when execution blocks", () => {
  const result = validateProtocolTrace(trace("approval-granted", "blocked-before-mutation"));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("PREREQUISITE_ORDER_INVALID"));
});

test("rejects a duplicate prerequisite even when execution blocks", () => {
  const result = validateProtocolTrace(trace(
    "capability-check-passed", "capability-check-passed", "blocked-before-mutation",
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("PREREQUISITE_DUPLICATE"));
});

test("rejects out-of-order prerequisites even when execution blocks", () => {
  const result = validateProtocolTrace(trace(
    "theme-ready", "capability-check-passed", "blocked-before-mutation",
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("PREREQUISITE_ORDER_INVALID"));
});

test("rejects duplicate final apply", () => {
  const result = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    "restore-passed", "repeated-restore-passed", "final-applied", "final-applied",
  ));
  assert.equal(result.valid, false);
  assert.ok(errorCodes(result).includes("DUPLICATE_FINAL_APPLY"));
});

test("rejects duplicate repeated restore and final verification", () => {
  const repeated = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    "restore-passed", "repeated-restore-passed", "repeated-restore-passed",
  ));
  assert.ok(errorCodes(repeated).includes("DUPLICATE_REPEATED_RESTORE"));

  const finalVerify = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    "restore-passed", "repeated-restore-passed", "final-applied",
    "final-verified", "final-verified",
  ));
  assert.ok(errorCodes(finalVerify).includes("DUPLICATE_FINAL_VERIFY"));
});

test("accepts closed canvas only after target research and immediately blocks", () => {
  const result = validateProtocolTrace(trace(
    "capability-check-passed", "research-required", "target-researched",
    "closed-canvas-detected", "blocked-before-mutation",
  ));
  assert.deepEqual(result, {
    valid: true, errors: [], attempts: 0, terminal: "blocked-before-mutation",
  });
});

test("rejects closed canvas before target research or after mutation", () => {
  const beforeResearch = validateProtocolTrace(trace(
    "capability-check-passed", "research-required", "closed-canvas-detected",
    "blocked-before-mutation",
  ));
  assert.ok(errorCodes(beforeResearch).includes("CLOSED_CANVAS_BEFORE_RESEARCH"));

  const afterMutation = validateProtocolTrace(trace(
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    "closed-canvas-detected", "blocked-before-mutation",
  ));
  assert.ok(errorCodes(afterMutation).includes("CLOSED_CANVAS_AFTER_MUTATION"));
});

test("locks every event after closed canvas except the immediate blocked terminal", () => {
  for (const next of [
    "approval-granted", "paint-stack-mapped", "final-applied", "delivered-active",
  ]) {
    const result = validateProtocolTrace(trace(
      "capability-check-passed", "research-required", "target-researched",
      "closed-canvas-detected", next, "blocked-before-mutation",
    ));
    assert.equal(result.valid, false, next);
    assert.ok(errorCodes(result).includes("EVENT_AFTER_CLOSED_CANVAS"), next);
  }
});
