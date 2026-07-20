import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  CONTRACT_KINDS,
  assertContract,
  readAndValidateContract,
  validateContract,
} from "../src/contracts.mjs";

const fixtures = new URL("./fixtures/contracts/valid-contracts.json", import.meta.url);
const acceptancePages = [
  "welcome", "conversation", "long-conversation", "table", "code", "quote", "menu",
  "modal", "settings",
];
const acceptanceContrast = [["body-text", 4.5], ["large-text", 3], ["non-text", 3]];
const acceptanceInteractions = [
  "input-not-sent", "input-cleared", "focus-ring", "vertical-scroll",
  "horizontal-overflow", "menu", "modal", "settings-navigation",
];
const acceptanceTechnical = [
  ["qualification", "compatible"], ["qualification", "installed"],
  ["qualification", "theme-id"], ["qualification", "style-present"],
  ["qualification", "missing-empty"], ["qualification", "warnings-clear"],
  ["qualification", "no-horizontal-overflow"], ["restore", "original-restored"],
  ["restore", "renderer-restored"], ["repeated-restore", "idempotent-restored"],
  ["repeated-restore", "renderer-restored"], ["final-apply", "applied"],
  ["final-verify", "full-matrix"], ["final-active", "theme-active"],
];
const coveragePages = [
  ["welcome", "home", "[data-home]"],
  ["conversation", "conversation", "[data-chat]"],
  ["long-conversation", "conversation", "[data-chat]"],
  ["table", "messages", "table"],
  ["code", "code-surface", "pre"],
  ["quote", "messages", "blockquote"],
  ["menu", "overlay", "[role=menu]"],
  ["modal", "overlay", "[role=dialog]"],
  ["settings", "settings", "[data-settings]"],
].map(([name, surface, selector]) => ({
  name,
  status: "supported",
  when: { any: [selector] },
  required: [{ name: `${name}-page`, surface, any: [selector] }],
  recommended: [],
}));

function artifact(path, mediaType) {
  return {
    path,
    sha256: createHash("sha256").update(path).digest("hex"),
    ...(mediaType ? { mediaType } : {}),
  };
}

function activeAcceptanceReport() {
  return {
    schemaVersion: 1,
    target: { software: "Example", os: "Windows 11", version: "1.0.0" },
    provider: { id: "example", version: "1.0.0" },
    theme: { id: "sakura-glass", source: "preset" },
    phases: { qualification: "passed", restore: "passed", repeatedRestore: "passed", delivery: "passed" },
    results: {
      technical: acceptanceTechnical.map(([phase, check]) => ({
        phase, check, passed: true, evidence: artifact(`${phase}-${check}.json`),
      })),
      visual: ["qualification", "final"].flatMap((phase) => acceptancePages.map((page) => ({
        phase, page, passed: true, screenshot: artifact(`${phase}-${page}.png`, "image/png"),
      }))),
      interaction: ["qualification", "final"].flatMap((phase) => (
        acceptanceInteractions.map((check) => ({
          phase, check, passed: true, evidence: artifact(`${phase}-${check}.json`),
        }))
      )),
      contrast: ["qualification", "final"].flatMap((phase) => (
        acceptancePages.flatMap((page) => acceptanceContrast.map(([category, threshold]) => ({
      phase, page, category, ratio: threshold + 1, threshold, passed: true,
      evidence: artifact(`${phase}-${page}-${category}.json`),
        })))
      )),
    },
    attempts: [
      { type: "qualification-applied", attempt: 1 },
      { type: "qualification-verified", attempt: 1, passed: true },
    ],
    receipts: Object.fromEntries([
      ["apply", "apply.json"], ["restore", "restore.json"],
      ["repeatedRestore", "repeated-restore.json"], ["finalApply", "final-apply.json"],
      ["finalVerify", "final-verify.json"],
    ].map(([key, path]) => [key, artifact(path)])),
    finalStatus: "passed-and-active",
    knownBoundaries: [],
  };
}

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

test("rejects empty or untyped nested shells in the four planning contracts", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));

  const theme = structuredClone(values["theme-brief"]);
  theme.colors.background = "not-a-css-color";
  theme.appearance.radius = null;
  theme.assets = { hero: null, texture: null, preview: null };
  theme.contrast = { text: null, muted: null, control: null, focus: null };
  theme.source = { type: null };
  theme.license = { spdx: null, redistribution: null };
  assert.equal(validateContract("theme-brief", theme).valid, false);

  const research = structuredClone(values["target-research"]);
  research.target = {};
  research.officialEntrypoints = [];
  research.communityProjects = [];
  research.candidates = [];
  research.selectedPath = {};
  research.risks = [];
  research.stopConditions = [];
  assert.equal(validateContract("target-research", research).valid, false);

  const targetMap = structuredClone(values["target-map"]);
  targetMap.renderer = {};
  for (const surface of Object.values(targetMap.surfaces)) {
    surface.landmarks = [];
  }
  assert.equal(validateContract("target-map", targetMap).valid, false);

  const coverage = structuredClone(values["coverage-contract"]);
  coverage.contexts = [{ name: "shell", when: {}, required: [], recommended: [] }];
  assert.equal(validateContract("coverage-contract", coverage).valid, false);
});

test("requires all canonical coverage contexts or an explicit unsupported boundary", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const valid = values["coverage-contract"];

  const missing = structuredClone(valid);
  missing.contexts = missing.contexts.slice(0, 1);
  assert.equal(validateContract("coverage-contract", missing).valid, false);

  const unsupported = structuredClone(valid);
  unsupported.contexts[0] = {
    ...unsupported.contexts[0], status: "unsupported", required: [],
  };
  assert.equal(validateContract("coverage-contract", unsupported).valid, false);
  unsupported.contexts[0].boundary = "Native title bar is outside the renderer.";
  assert.equal(validateContract("coverage-contract", unsupported).valid, true);

  const crossWired = structuredClone(valid);
  crossWired.contexts[0].required[0].surface = "sidebar";
  assert.equal(validateContract("coverage-contract", crossWired).valid, false);
});

test("requires an independent exact nine-page coverage dimension", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const valid = structuredClone(values["coverage-contract"]);
  valid.pages = structuredClone(coveragePages);
  assert.deepEqual(validateContract("coverage-contract", valid), { valid: true, errors: [] });

  const missing = structuredClone(valid);
  missing.pages.pop();
  assert.equal(validateContract("coverage-contract", missing).valid, false);

  const duplicate = structuredClone(valid);
  duplicate.pages[8].name = "welcome";
  assert.equal(validateContract("coverage-contract", duplicate).valid, false);

  const extra = structuredClone(valid);
  extra.pages.push({ ...structuredClone(valid.pages[0]), name: "dashboard" });
  assert.equal(validateContract("coverage-contract", extra).valid, false);

  const surfacesMasqueradingAsPages = structuredClone(valid);
  surfacesMasqueradingAsPages.pages = structuredClone(valid.contexts);
  assert.equal(validateContract("coverage-contract", surfacesMasqueradingAsPages).valid, false);

  const emptySupported = structuredClone(valid);
  emptySupported.pages[0].when.any = [];
  emptySupported.pages[0].required = [];
  assert.equal(validateContract("coverage-contract", emptySupported).valid, false);

  const unsupported = structuredClone(valid);
  unsupported.pages[0] = { name: "welcome", status: "unsupported" };
  assert.equal(validateContract("coverage-contract", unsupported).valid, false);
  unsupported.pages[0].boundary = "The host exposes no welcome page.";
  assert.equal(validateContract("coverage-contract", unsupported).valid, true);
});

test("binds research selection and paint-stack coverage to explicit evidence", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));

  const research = structuredClone(values["target-research"]);
  research.selectedPath.status = "verified";
  assert.equal(validateContract("target-research", research).valid, false);
  research.selectedPath.status = research.status;
  research.selectedPath.evidence = [];
  assert.equal(validateContract("target-research", research).valid, false);

  const targetMap = structuredClone(values["target-map"]);
  delete targetMap.paintStack;
  assert.equal(validateContract("target-map", targetMap).valid, false);
  targetMap.paintStack = {
    root: { landmarks: ["#root"] },
    background: { landmarks: ["body"], strategy: "fixed-canvas" },
    coverage: { status: "complete", surfaces: ["shell"] },
    stackingContexts: [],
  };
  assert.equal(validateContract("target-map", targetMap).valid, false);
});

test("checks declared ThemeBrief contrast against the actual surface colors", async () => {
  const values = JSON.parse(await readFile(fixtures, "utf8"));
  const theme = structuredClone(values["theme-brief"]);
  theme.colors.accent = theme.colors.surface;
  theme.contrast.control = 99;
  theme.contrast.focus = 99;

  const result = validateContract("theme-brief", theme);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "THEME_BRIEF_CONTRAST_INVALID"));

  const unevaluatedShorthand = structuredClone(values["theme-brief"]);
  unevaluatedShorthand.colors.surface = "#fff";
  unevaluatedShorthand.colors.text = "#fff";
  assert.equal(validateContract("theme-brief", unevaluatedShorthand).valid, false);

  const mixedSource = structuredClone(values["theme-brief"]);
  mixedSource.source.imagePath = "private-reference.png";
  mixedSource.source.regenerationRequired = true;
  assert.equal(validateContract("theme-brief", mixedSource).valid, false);
});

test("requires typed unique hashed evidence and the full contrast page matrix", async () => {
  const active = activeAcceptanceReport();
  assert.deepEqual(validateContract("acceptance-report", active), { valid: true, errors: [] });

  const sameVisualPath = structuredClone(active);
  for (const item of sameVisualPath.results.visual) item.screenshot.path = "same.png";
  assert.equal(validateContract("acceptance-report", sameVisualPath).valid, false);

  const sameVisualHash = structuredClone(active);
  for (const item of sameVisualHash.results.visual) item.screenshot.sha256 = "a".repeat(64);
  assert.equal(validateContract("acceptance-report", sameVisualHash).valid, false);

  const sameReceipt = structuredClone(active);
  for (const item of Object.values(sameReceipt.receipts)) {
    item.path = "same.json";
    item.sha256 = "b".repeat(64);
  }
  assert.equal(validateContract("acceptance-report", sameReceipt).valid, false);

  const sharedAcrossFiveGroups = structuredClone(active);
  const shared = artifact("shared-artifact.bin");
  sharedAcrossFiveGroups.results.technical[0].evidence = structuredClone(shared);
  sharedAcrossFiveGroups.results.visual[0].screenshot = { ...structuredClone(shared), mediaType: "image/png" };
  sharedAcrossFiveGroups.results.interaction[0].evidence = structuredClone(shared);
  sharedAcrossFiveGroups.results.contrast[0].evidence = structuredClone(shared);
  sharedAcrossFiveGroups.receipts.apply = structuredClone(shared);
  assert.equal(validateContract("acceptance-report", sharedAcrossFiveGroups).valid, false);

  const sameHashDifferentPath = structuredClone(active);
  sameHashDifferentPath.results.technical[0].evidence = {
    path: "technical-a.json", sha256: "c".repeat(64),
  };
  sameHashDifferentPath.results.visual[0].screenshot = {
    path: "visual-b.png", sha256: "c".repeat(64), mediaType: "image/png",
  };
  const sameHashResult = validateContract("acceptance-report", sameHashDifferentPath);
  assert.equal(sameHashResult.valid, false);
  assert.ok(sameHashResult.errors.some(
    (error) => error.path === "$.results.visual[0].screenshot.sha256",
  ));

  const samePathDifferentHash = structuredClone(active);
  samePathDifferentHash.results.technical[0].evidence = {
    path: "shared-path.bin", sha256: "d".repeat(64),
  };
  samePathDifferentHash.results.visual[0].screenshot = {
    path: "shared-path.bin", sha256: "e".repeat(64), mediaType: "image/png",
  };
  const samePathResult = validateContract("acceptance-report", samePathDifferentHash);
  assert.equal(samePathResult.valid, false);
  assert.ok(samePathResult.errors.some(
    (error) => error.path === "$.results.visual[0].screenshot.path",
  ));

  const missingContrast = structuredClone(active);
  missingContrast.results.contrast = missingContrast.results.contrast.filter((item) => !(
    item.phase === "final" && item.page === "settings" && item.category === "non-text"
  ));
  assert.equal(validateContract("acceptance-report", missingContrast).valid, false);
});

test("reports exact artifact field paths across every acceptance artifact kind", () => {
  const cases = [
    [
      "technical",
      (report) => report.results.technical[0].evidence,
      (report) => report.results.technical[1].evidence,
      "$.results.technical[1].evidence",
    ],
    [
      "visual",
      (report) => report.results.visual[0].screenshot,
      (report) => report.results.visual[1].screenshot,
      "$.results.visual[1].screenshot",
    ],
    [
      "interaction",
      (report) => report.results.interaction[0].evidence,
      (report) => report.results.interaction[1].evidence,
      "$.results.interaction[1].evidence",
    ],
    [
      "contrast",
      (report) => report.results.contrast[0].evidence,
      (report) => report.results.contrast[1].evidence,
      "$.results.contrast[1].evidence",
    ],
    [
      "receipt",
      (report) => report.receipts.apply,
      (report) => report.receipts.restore,
      "$.receipts.restore",
    ],
  ];

  for (const [kind, firstArtifact, secondArtifact, location] of cases) {
    const invalidPath = activeAcceptanceReport();
    secondArtifact(invalidPath).path = "Evidence/not-canonical.json";
    let result = validateContract("acceptance-report", invalidPath);
    assert.ok(result.errors.some((error) => (
      error.code === "ACCEPTANCE_ARTIFACT_PATH_INVALID" &&
      error.path === `${location}.path`
    )), `${kind}: invalid path`);

    const duplicatePath = activeAcceptanceReport();
    secondArtifact(duplicatePath).path = firstArtifact(duplicatePath).path;
    result = validateContract("acceptance-report", duplicatePath);
    assert.ok(result.errors.some((error) => (
      error.code === "ACCEPTANCE_EVIDENCE_ARTIFACT_DUPLICATE" &&
      error.path === `${location}.path`
    )), `${kind}: duplicate path`);

    const duplicateHash = activeAcceptanceReport();
    secondArtifact(duplicateHash).sha256 = firstArtifact(duplicateHash).sha256;
    result = validateContract("acceptance-report", duplicateHash);
    assert.ok(result.errors.some((error) => (
      error.code === "ACCEPTANCE_EVIDENCE_ARTIFACT_DUPLICATE" &&
      error.path === `${location}.sha256`
    )), `${kind}: duplicate SHA-256`);
  }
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
  const valid = activeAcceptanceReport();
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
  const active = activeAcceptanceReport();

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
    { phase: "restore", check: "original-restored", passed: true, evidence: artifact("original.json") },
    { phase: "restore", check: "renderer-restored", passed: true, evidence: artifact("renderer.json") },
  ];
  restored.receipts = { apply: artifact("apply.json"), restore: artifact("restore.json") };
  assert.deepEqual(validateContract("acceptance-report", restored), { valid: true, errors: [] });

  restored.results.technical.push(
    { phase: "final-active", check: "theme-active", passed: true, evidence: artifact("active.json") },
  );
  assert.equal(validateContract("acceptance-report", restored).valid, false);
});

test("rejects semantic-key duplicate padding across every active evidence matrix", async () => {
  const active = activeAcceptanceReport();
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
  const blocked = activeAcceptanceReport();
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
  const active = activeAcceptanceReport();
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
  const active = activeAcceptanceReport();
  for (const field of ["target", "provider", "theme"]) {
    const value = structuredClone(active);
    value[field] = {};
    assert.equal(validateContract("acceptance-report", value).valid, false, field);
  }

  const blankBoundary = structuredClone(active);
  blankBoundary.knownBoundaries = ["   "];
  assert.equal(validateContract("acceptance-report", blankBoundary).valid, false);
});

test("requires one strict portable canonical relative path for every evidence artifact and receipt", () => {
  const reviewerAlias = activeAcceptanceReport();
  reviewerAlias.results.technical[0].evidence.path = "evidence/shared.json";
  reviewerAlias.results.visual[0].screenshot.path = "evidence/./shared.json";
  let result = validateContract("acceptance-report", reviewerAlias);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => (
    error.code === "ACCEPTANCE_ARTIFACT_PATH_INVALID" &&
    error.path === "$.results.visual[0].screenshot.path"
  )));

  const invalidPaths = [
    "Evidence/shared.json",
    "evidence\\shared.json",
    "../shared.json",
    "/evidence/shared.json",
    "C:/evidence/shared.json",
    "//server/share/shared.json",
    "evidence//shared.json",
    "evidence/shared.json/",
  ];
  for (const path of invalidPaths) {
    const report = activeAcceptanceReport();
    report.receipts.finalVerify.path = path;
    result = validateContract("acceptance-report", report);
    assert.equal(result.valid, false, path);
    assert.ok(result.errors.some((error) => (
      error.code === "ACCEPTANCE_ARTIFACT_PATH_INVALID" &&
      error.path === "$.receipts.finalVerify.path"
    )), path);
  }

  const canonical = activeAcceptanceReport();
  canonical.receipts.finalVerify.path = "evidence/final/final-verify.json";
  canonical.receipts.finalVerify.sha256 = createHash("sha256")
    .update(canonical.receipts.finalVerify.path)
    .digest("hex");
  assert.deepEqual(validateContract("acceptance-report", canonical), { valid: true, errors: [] });
});

test("rejects Unicode format-only acceptance strings without rejecting real text", async () => {
  const active = activeAcceptanceReport();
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
  realText.receipts.apply.path = "evidence/apply.json";
  realText.results.technical[0].evidence.path = "evidence/compatible.json";
  realText.receipts.apply.sha256 = createHash("sha256").update(realText.receipts.apply.path).digest("hex");
  realText.results.technical[0].evidence.sha256 = createHash("sha256")
    .update(realText.results.technical[0].evidence.path)
    .digest("hex");
  assert.deepEqual(validateContract("acceptance-report", realText), { valid: true, errors: [] });
});

test("throws a stable error for an unknown kind", () => {
  assert.throws(
    () => assertContract("unknown", {}),
    (error) => error.code === "CONTRACT_KIND_UNKNOWN",
  );
});
