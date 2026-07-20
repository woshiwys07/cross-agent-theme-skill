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

  const onlyWelcome = structuredClone(valid);
  onlyWelcome.results.visual = onlyWelcome.results.visual.filter((item) => item.page === "welcome");
  assert.equal(validateContract("acceptance-report", onlyWelcome).valid, false);

  const duplicateFill = structuredClone(valid);
  duplicateFill.results.visual = ["qualification", "final"].flatMap((phase) => (
    Array.from({ length: 9 }, (_, index) => ({
      phase, page: "welcome", passed: true, screenshot: `${phase}-${index}.png`,
    }))
  ));
  duplicateFill.results.interaction = ["qualification", "final"].flatMap((phase) => (
    Array.from({ length: 8 }, (_, index) => ({
      phase, check: "input-cleared", passed: true, evidence: `${phase}-${index}.json`,
    }))
  ));
  assert.equal(validateContract("acceptance-report", duplicateFill).valid, false);

  const failedResult = structuredClone(valid);
  failedResult.results.interaction[0].passed = false;
  assert.equal(validateContract("acceptance-report", failedResult).valid, false);

  const weakContrast = structuredClone(valid);
  weakContrast.results.contrast[0].ratio = 1;
  weakContrast.results.contrast[0].threshold = 1;
  assert.equal(validateContract("acceptance-report", weakContrast).valid, false);

  for (const phase of ["qualification", "restore", "repeated-restore"]) {
    const missingTechnical = structuredClone(valid);
    missingTechnical.results.technical = missingTechnical.results.technical.filter(
      (item) => item.phase !== phase,
    );
    assert.equal(validateContract("acceptance-report", missingTechnical).valid, false, phase);
  }
});

test("binds evidence phases attempts and receipts to each acceptance terminal", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const active = values["acceptance-report"];

  const blocked = structuredClone(active);
  blocked.finalStatus = "blocked-before-mutation";
  assert.equal(validateContract("acceptance-report", blocked).valid, false);
  blocked.phases = {
    qualification: "not-run", restore: "not-run", repeatedRestore: "not-run",
    delivery: "not-active",
  };
  blocked.attempts = [];
  blocked.results = { technical: [], visual: [], interaction: [], contrast: [] };
  blocked.receipts = {};
  assert.deepEqual(validateContract("acceptance-report", blocked), { valid: true, errors: [] });

  const restored = structuredClone(blocked);
  restored.finalStatus = "restored-after-failure";
  restored.phases = {
    qualification: "not-passed", restore: "passed", repeatedRestore: "not-run",
    delivery: "not-active",
  };
  restored.attempts = [
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
  ];
  restored.results.technical = [
    { phase: "restore", check: "original-restored", passed: true, evidence: "original.json" },
    { phase: "restore", check: "renderer-restored", passed: true, evidence: "renderer.json" },
  ];
  restored.receipts = { apply: "apply.json", restore: "restore.json" };
  assert.deepEqual(validateContract("acceptance-report", restored), { valid: true, errors: [] });

  restored.results.technical.push(
    { phase: "final-active", check: "theme-active", passed: true, evidence: "active.json" },
  );
  assert.equal(validateContract("acceptance-report", restored).valid, false);
});

test("throws a stable error for an unknown kind", () => {
  assert.throws(
    () => assertContract("unknown", {}),
    (error) => error.code === "CONTRACT_KIND_UNKNOWN",
  );
});
