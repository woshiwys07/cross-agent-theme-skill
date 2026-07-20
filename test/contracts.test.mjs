import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  CONTRACT_KINDS,
  assertContract,
  readAndValidateContract,
  validateContract,
} from "../src/contracts.mjs";

const fixtures = new URL("./fixtures/contracts/valid-contracts.json", import.meta.url);

test("validates all five contract kinds", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  assert.deepEqual(CONTRACT_KINDS, [
    "theme-brief",
    "target-research",
    "target-map",
    "coverage-contract",
    "acceptance-report",
  ]);
  for (const kind of CONTRACT_KINDS) {
    assert.deepEqual(validateContract(kind, values[kind]), { valid: true, errors: [] });
  }
  assert.equal((await readAndValidateContract("theme-brief", fixtures)).id, "sakura-glass");
});

test("reports stable paths for missing required fields", () => {
  const result = validateContract("theme-brief", { schemaVersion: 1, id: "broken" });
  assert.equal(result.valid, false);
  assert.deepEqual(result.errors.map((error) => error.path), [
    "$.displayName", "$.version", "$.mode", "$.colors", "$.appearance",
    "$.assets", "$.contrast", "$.source", "$.license",
  ]);
});

test("rejects unsupported final status", () => {
  const value = {
    schemaVersion: 1,
    target: {}, provider: {}, theme: {}, phases: {}, results: {}, attempts: [],
    receipts: {}, finalStatus: "mostly-working", knownBoundaries: [],
  };
  const result = validateContract("acceptance-report", value);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => /finalStatus/.test(error.message)));
});

test("requires typed qualification final restore and active acceptance evidence", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const valid = values["acceptance-report"];
  assert.deepEqual(validateContract("acceptance-report", valid), { valid: true, errors: [] });

  const missingQualification = structuredClone(valid);
  missingQualification.results.visual = missingQualification.results.visual.filter(
    (item) => item.phase !== "qualification",
  );
  assert.equal(validateContract("acceptance-report", missingQualification).valid, false);

  const missingRepeatedRestore = structuredClone(valid);
  delete missingRepeatedRestore.receipts.repeatedRestore;
  assert.equal(validateContract("acceptance-report", missingRepeatedRestore).valid, false);

  const untypedVisual = structuredClone(valid);
  untypedVisual.results.visual[0] = { phase: "qualification", passed: true };
  assert.equal(validateContract("acceptance-report", untypedVisual).valid, false);
});

test("throws a stable error for an unknown kind", () => {
  assert.throws(
    () => assertContract("unknown", {}),
    (error) => error.code === "CONTRACT_KIND_UNKNOWN",
  );
});
