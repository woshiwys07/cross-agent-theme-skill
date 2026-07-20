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

test("rejects semantic-key duplicate padding across every active evidence matrix", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const active = values["acceptance-report"];
  const cases = [
    ["visual", (value) => {
      value.results.visual = [
        ...Array.from({ length: 9 }, (_, index) => ({
          phase: "qualification", page: "welcome", passed: true,
          screenshot: `qualification-welcome-${index}.png`,
        })),
        ...active.results.visual.filter((item) => item.phase === "final"),
      ];
    }],
    ["interaction", (value) => {
      value.results.interaction = [
        ...Array.from({ length: 8 }, (_, index) => ({
          phase: "qualification", check: "input-cleared", passed: true,
          evidence: `qualification-input-cleared-${index}.json`,
        })),
        ...active.results.interaction.filter((item) => item.phase === "final"),
      ];
    }],
    ["technical", (value) => {
      value.results.technical = [
        ...Array.from({ length: 7 }, (_, index) => ({
          phase: "qualification", check: "compatible", passed: true,
          evidence: `qualification-compatible-${index}.json`,
        })),
        ...active.results.technical.filter((item) => item.phase !== "qualification"),
      ];
    }],
    ["contrast", (value) => {
      value.results.contrast = [
        ...Array.from({ length: 3 }, (_, index) => ({
          phase: "qualification", category: "body-text", page: "conversation",
          ratio: 5.5, threshold: 4.5, passed: true,
          evidence: `qualification-body-text-${index}.json`,
        })),
        ...active.results.contrast.filter((item) => item.phase === "final"),
      ];
    }],
  ];

  for (const [kind, mutate] of cases) {
    const value = structuredClone(active);
    mutate(value);
    const result = validateContract("acceptance-report", value);
    assert.equal(result.valid, false, kind);
    assert.ok(result.errors.some((error) => error.code === "ACCEPTANCE_EVIDENCE_DUPLICATE"), kind);
  }
});

test("rejects contradictory or duplicate restored evidence", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const blocked = structuredClone(values["acceptance-report"]);
  blocked.finalStatus = "restored-after-failure";
  blocked.phases = {
    qualification: "not-passed", restore: "passed", repeatedRestore: "not-run",
    delivery: "not-active",
  };
  blocked.attempts = [
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
  ];
  blocked.results = {
    technical: [
      { phase: "restore", check: "original-restored", passed: true, evidence: "original.json" },
      { phase: "restore", check: "renderer-restored", passed: true, evidence: "renderer-true.json" },
      { phase: "restore", check: "renderer-restored", passed: false, evidence: "renderer-false.json" },
    ],
    visual: [], interaction: [], contrast: [],
  };
  blocked.receipts = { apply: "apply.json", restore: "restore.json" };

  const result = validateContract("acceptance-report", blocked);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "ACCEPTANCE_EVIDENCE_DUPLICATE"));
  assert.ok(result.errors.some((error) => error.code === "ACCEPTANCE_RESULT_FAILED"));
});

test("requires strict continuous applied verified attempt pairs for every terminal", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const active = values["acceptance-report"];
  const invalidActiveAttempts = [
    [{ type: "qualification-verified", attempt: 1, passed: true }],
    [{ type: "qualification-applied", attempt: 1 }],
    [
      { type: "qualification-applied", attempt: 1 },
      { type: "qualification-verified", attempt: 1, passed: true },
      { type: "qualification-applied", attempt: 2 },
      { type: "qualification-verified", attempt: 2, passed: true },
    ],
    [
      { type: "qualification-applied", attempt: 2 },
      { type: "qualification-verified", attempt: 2, passed: true },
    ],
  ];
  for (const attempts of invalidActiveAttempts) {
    const value = structuredClone(active);
    value.attempts = attempts;
    const result = validateContract("acceptance-report", value);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.code === "ACCEPTANCE_ATTEMPTS_INVALID"));
  }

  const restored = structuredClone(active);
  restored.finalStatus = "restored-after-failure";
  restored.phases = {
    qualification: "not-passed", restore: "passed", repeatedRestore: "not-run",
    delivery: "not-active",
  };
  restored.results = {
    technical: [
      { phase: "restore", check: "original-restored", passed: true, evidence: "original.json" },
      { phase: "restore", check: "renderer-restored", passed: true, evidence: "renderer.json" },
    ],
    visual: [], interaction: [], contrast: [],
  };
  restored.receipts = { apply: "apply.json", restore: "restore.json" };
  restored.attempts = [
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: false },
    { type: "qualification-applied", attempt: 2 },
  ];
  assert.ok(validateContract("acceptance-report", restored).errors.some(
    (error) => error.code === "ACCEPTANCE_ATTEMPTS_INVALID",
  ));
});

test("requires nonblank acceptance identities and boundaries", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const active = values["acceptance-report"];
  for (const field of ["target", "provider", "theme"]) {
    const value = structuredClone(active);
    value[field] = {};
    assert.equal(validateContract("acceptance-report", value).valid, false, field);
  }

  const blankBoundary = structuredClone(active);
  blankBoundary.knownBoundaries = ["   "];
  assert.equal(validateContract("acceptance-report", blankBoundary).valid, false);
});

test("rejects Unicode format-only acceptance strings without rejecting real text", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const active = values["acceptance-report"];
  const formatOnlyCases = [
    ["target software", (value) => { value.target.software = "\u200B"; }],
    ["provider id", (value) => { value.provider.id = "\u200B"; }],
    ["theme source", (value) => { value.theme.source = "\u200B"; }],
    ["known boundary", (value) => { value.knownBoundaries = ["\u200B"]; }],
    ["receipt", (value) => { value.receipts.apply = "\u200B"; }],
    ["technical evidence", (value) => { value.results.technical[0].evidence = "\u200B"; }],
  ];
  for (const [name, mutate] of formatOnlyCases) {
    const value = structuredClone(active);
    mutate(value);
    assert.equal(validateContract("acceptance-report", value).valid, false, name);
  }

  const realText = structuredClone(active);
  realText.target.software = "TRAE 中文版";
  realText.provider.id = "提供方-1";
  realText.theme.source = "主题库";
  realText.knownBoundaries = ["Windows 原生标题栏"];
  realText.receipts.apply = "证据/apply.json";
  realText.results.technical[0].evidence = "证据/compatible.json";
  assert.deepEqual(validateContract("acceptance-report", realText), { valid: true, errors: [] });
});

test("throws a stable error for an unknown kind", () => {
  assert.throws(
    () => assertContract("unknown", {}),
    (error) => error.code === "CONTRACT_KIND_UNKNOWN",
  );
});
