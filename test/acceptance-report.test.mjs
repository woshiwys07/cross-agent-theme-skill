import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildAcceptanceReport, writeAcceptanceReport } from "../src/acceptance-report.mjs";

const pages = [
  "welcome", "conversation", "long-conversation", "table", "code", "quote", "menu",
  "modal", "settings",
];
const interactionChecks = [
  "input-not-sent", "input-cleared", "focus-ring", "vertical-scroll",
  "horizontal-overflow", "menu", "modal", "settings-navigation",
];
const contrastRules = [["body-text", 4.5], ["large-text", 3], ["non-text", 3]];
const technicalChecks = [
  ["qualification", "compatible"], ["qualification", "installed"],
  ["qualification", "theme-id"], ["qualification", "style-present"],
  ["qualification", "missing-empty"], ["qualification", "warnings-clear"],
  ["qualification", "no-horizontal-overflow"], ["restore", "original-restored"],
  ["restore", "renderer-restored"], ["repeated-restore", "idempotent-restored"],
  ["repeated-restore", "renderer-restored"], ["final-apply", "applied"],
  ["final-verify", "full-matrix"], ["final-active", "theme-active"],
];

function artifact(path, mediaType) {
  return {
    path,
    sha256: createHash("sha256").update(path).digest("hex"),
    ...(mediaType ? { mediaType } : {}),
  };
}

const base = {
  target: { software: "Example", os: "Windows 11", version: "1.0.0" },
  provider: { id: "example", version: "1.0.0" },
  theme: { id: "sakura-glass", source: "preset" },
  results: {
    technical: technicalChecks.map(([phase, check]) => ({
      phase, check, passed: true, evidence: artifact(`${phase}-${check}.json`),
    })),
    visual: ["qualification", "final"].flatMap((phase) => pages.map((page) => ({
      phase, page, passed: true, screenshot: artifact(`${phase}-${page}.png`, "image/png"),
    }))),
    interaction: ["qualification", "final"].flatMap((phase) => interactionChecks.map((check) => ({
      phase, check, passed: true, evidence: artifact(`${phase}-${check}.json`),
    }))),
    contrast: ["qualification", "final"].flatMap((phase) => (
      pages.flatMap((page) => contrastRules.map(([category, threshold]) => ({
        phase, category, page, ratio: threshold + 1, threshold, passed: true,
        evidence: artifact(`${phase}-${page}-${category}.json`),
      })))
    )),
  },
  receipts: {
    apply: artifact("apply.json"),
    restore: artifact("restore.json"),
    repeatedRestore: artifact("repeated-restore.json"),
    finalApply: artifact("final-apply.json"),
    finalVerify: artifact("final-verify.json"),
  },
  knownBoundaries: [],
};

const emptyEvidence = {
  results: { technical: [], visual: [], interaction: [], contrast: [] },
  receipts: {},
};

const restoredEvidence = {
  results: {
    technical: [
      { phase: "restore", check: "original-restored", passed: true, evidence: artifact("restore-proof.json") },
      { phase: "restore", check: "renderer-restored", passed: true, evidence: artifact("renderer.json") },
    ],
    visual: [], interaction: [], contrast: [],
  },
  receipts: { apply: artifact("apply.json"), restore: artifact("restore.json") },
};

const prerequisites = [
  { type: "capability-check-passed" },
  { type: "theme-ready" },
  { type: "target-researched" },
  { type: "paint-stack-mapped" },
  { type: "contracts-built" },
  { type: "prepared" },
  { type: "inspected" },
  { type: "approval-granted" },
];

const activeTrace = {
  schemaVersion: 1,
  events: [
    ...prerequisites,
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
    { type: "restore-passed" },
    { type: "repeated-restore-passed" },
    { type: "final-applied" },
    { type: "final-verified" },
    { type: "delivered-active" },
  ],
};

test("derives passed-and-active phases and attempts only from a valid active terminal", () => {
  const report = buildAcceptanceReport({
    ...base,
    trace: activeTrace,
    finalStatus: "blocked-before-mutation",
    phases: { qualification: "not-passed", delivery: "not-active" },
    attempts: [{ type: "forged" }],
  });

  assert.equal(report.finalStatus, "passed-and-active");
  assert.deepEqual(report.phases, {
    qualification: "passed",
    restore: "passed",
    repeatedRestore: "passed",
    delivery: "passed",
  });
  assert.deepEqual(report.attempts, [
    { type: "qualification-applied", attempt: 1 },
    { type: "qualification-verified", attempt: 1, passed: true },
  ]);
});

test("derives blocked-before-mutation without claiming phases ran", () => {
  const report = buildAcceptanceReport({
    ...base,
    ...emptyEvidence,
    trace: { schemaVersion: 1, events: [{ type: "blocked-before-mutation" }] },
    phases: { qualification: "passed", restore: "passed", delivery: "passed" },
  });

  assert.equal(report.finalStatus, "blocked-before-mutation");
  assert.deepEqual(report.phases, {
    qualification: "not-run",
    restore: "not-run",
    repeatedRestore: "not-run",
    delivery: "not-active",
  });
  assert.deepEqual(report.attempts, []);
});

test("derives restored-after-failure from the failed round and successful restore", () => {
  const report = buildAcceptanceReport({
    ...base,
    ...restoredEvidence,
    trace: {
      schemaVersion: 1,
      events: [
        ...prerequisites,
        { type: "qualification-applied", attempt: 1 },
        { type: "qualification-verified", attempt: 1, passed: false },
        { type: "restore-passed" },
        { type: "delivered-restored" },
      ],
    },
  });

  assert.equal(report.finalStatus, "restored-after-failure");
  assert.deepEqual(report.phases, {
    qualification: "not-passed",
    restore: "passed",
    repeatedRestore: "not-run",
    delivery: "not-active",
  });
});

test("derives qualification from the last failed round after restored repairs", () => {
  const report = buildAcceptanceReport({
    ...base,
    ...restoredEvidence,
    trace: {
      schemaVersion: 1,
      events: [
        ...prerequisites,
        { type: "qualification-applied", attempt: 1 },
        { type: "qualification-verified", attempt: 1, passed: false },
        { type: "restore-passed" }, { type: "repair-started" },
        { type: "qualification-applied", attempt: 2 },
        { type: "qualification-verified", attempt: 2, passed: false },
        { type: "restore-passed" },
        { type: "delivered-restored" },
      ],
    },
  });

  assert.equal(report.finalStatus, "restored-after-failure");
  assert.equal(report.phases.qualification, "not-passed");
});

test("reads the input trace once before validating and deriving the report", () => {
  let reads = 0;
  const input = {
    ...base,
    get trace() {
      reads += 1;
      if (reads > 1) throw new Error("trace was read more than once");
      return activeTrace;
    },
  };

  assert.equal(buildAcceptanceReport(input).finalStatus, "passed-and-active");
  assert.equal(reads, 1);
});

test("rejects valid traces that have no terminal event", () => {
  assert.throws(
    () => buildAcceptanceReport({
      ...base,
      trace: { schemaVersion: 1, events: [{ type: "capability-check-passed" }] },
    }),
    (error) => error.code === "PROTOCOL_TRACE_INCOMPLETE",
  );
});

test("rejects invalid traces instead of generating a report", () => {
  assert.throws(
    () => buildAcceptanceReport({
      ...base,
      trace: {
        schemaVersion: 1,
        events: [
          { type: "qualification-applied", attempt: 1 },
          { type: "blocked-before-mutation" },
        ],
      },
    }),
    (error) => error.code === "PROTOCOL_TRACE_INVALID",
  );
});

test("writes a validated report atomically and replaces an existing report", async () => {
  const root = await mkdtemp(join(tmpdir(), "acceptance-report-"));
  try {
    const filename = join(root, "nested", "report.json");
    await mkdir(join(root, "nested"));
    await writeFile(filename, "stale", "utf8");

    const report = await writeAcceptanceReport(filename, {
      ...base,
      ...emptyEvidence,
      trace: { schemaVersion: 1, events: [{ type: "blocked-before-mutation" }] },
    });

    assert.equal(report.finalStatus, "blocked-before-mutation");
    assert.equal(JSON.parse(await readFile(filename, "utf8")).finalStatus, "blocked-before-mutation");
    assert.deepEqual((await readdir(join(root, "nested"))).sort(), ["report.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("removes its temporary file when atomic replacement fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "acceptance-report-failure-"));
  try {
    const destination = join(root, "report.json");
    await mkdir(destination);

    await assert.rejects(() => writeAcceptanceReport(destination, {
      ...base,
      ...emptyEvidence,
      trace: { schemaVersion: 1, events: [{ type: "blocked-before-mutation" }] },
    }));

    assert.deepEqual(await readdir(root), ["report.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects passed-and-active when results and receipts are empty", () => {
  assert.throws(
    () => buildAcceptanceReport({ ...base, ...emptyEvidence, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("requires qualification and final visual interaction and contrast evidence", () => {
  for (const phase of ["qualification", "final"]) {
    const results = Object.fromEntries(Object.entries(base.results).map(([kind, items]) => [
      kind,
      ["visual", "interaction", "contrast"].includes(kind)
        ? items.filter((item) => item.phase !== phase)
        : items,
    ]));
    assert.throws(
      () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
      (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
      phase,
    );
  }
});

test("requires restore repeated restore and every final technical proof", () => {
  for (const receipt of ["restore", "repeatedRestore"]) {
    const receipts = { ...base.receipts };
    delete receipts[receipt];
    assert.throws(
      () => buildAcceptanceReport({ ...base, receipts, trace: activeTrace }),
      (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
      receipt,
    );
  }

  for (const phase of ["final-apply", "final-verify", "final-active"]) {
    const results = {
      ...base.results,
      technical: base.results.technical.filter((item) => item.phase !== phase),
    };
    assert.throws(
      () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
      (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
      phase,
    );
  }
});

test("requires successful restore evidence for restored-after-failure", () => {
  const trace = {
    schemaVersion: 1,
    events: [
      ...prerequisites,
      { type: "qualification-applied", attempt: 1 },
      { type: "qualification-verified", attempt: 1, passed: false },
      { type: "restore-passed" },
      { type: "delivered-restored" },
    ],
  };
  assert.throws(
    () => buildAcceptanceReport({ ...base, ...emptyEvidence, trace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects whitespace-only evidence and receipts", () => {
  const results = {
    ...base.results,
    visual: base.results.visual.map((item) => (
      item.phase === "qualification" ? { ...item, screenshot: "   " } : item
    )),
  };
  const receipts = { ...base.receipts, restore: "   " };
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, receipts, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects active evidence that covers only one page and one interaction", () => {
  const welcomeByPhase = Object.fromEntries(["qualification", "final"].map((phase) => [
    phase,
    base.results.visual.find((item) => item.phase === phase && item.page === "welcome"),
  ]));
  const inputByPhase = Object.fromEntries(["qualification", "final"].map((phase) => [
    phase,
    base.results.interaction.find((item) => item.phase === phase && item.check === "input-cleared"),
  ]));
  const results = {
    ...base.results,
    visual: ["qualification", "final"].flatMap((phase) => Array.from({ length: 9 }, (_, index) => ({
      ...welcomeByPhase[phase], screenshot: `${phase}-duplicate-${index}.png`,
    }))),
    interaction: ["qualification", "final"].flatMap((phase) => Array.from({ length: 8 }, (_, index) => ({
      ...inputByPhase[phase], evidence: `${phase}-duplicate-${index}.json`,
    }))),
  };
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects any failed result item in an active report", () => {
  const results = {
    ...base.results,
    visual: [
      ...base.results.visual,
      { phase: "final", page: "settings", passed: false, screenshot: "failed.png" },
    ],
  };
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects contrast evidence that lowers both ratio and threshold", () => {
  const results = {
    ...base.results,
    contrast: base.results.contrast.map((item) => ({ ...item, ratio: 1, threshold: 1 })),
  };
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("requires qualification restore and repeated-restore technical coverage", () => {
  for (const phase of ["qualification", "restore", "repeated-restore"]) {
    const results = {
      ...base.results,
      technical: base.results.technical.filter((item) => item.phase !== phase),
    };
    assert.throws(
      () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
      (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
      phase,
    );
  }
});

test("rejects mutation evidence on blocked-before-mutation", () => {
  assert.throws(
    () => buildAcceptanceReport({
      ...base,
      trace: { schemaVersion: 1, events: [{ type: "blocked-before-mutation" }] },
    }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects final or repeated evidence on restored-after-failure", () => {
  const trace = {
    schemaVersion: 1,
    events: [
      ...prerequisites,
      { type: "qualification-applied", attempt: 1 },
      { type: "qualification-verified", attempt: 1, passed: false },
      { type: "restore-passed" },
      { type: "delivered-restored" },
    ],
  };
  const results = {
    ...restoredEvidence.results,
    technical: [
      ...restoredEvidence.results.technical,
      { phase: "final-active", check: "theme-active", passed: true, evidence: "active.json" },
    ],
  };
  const receipts = { ...restoredEvidence.receipts, repeatedRestore: "repeated.json" };
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, receipts, trace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects malformed restored evidence with a stable acceptance error", () => {
  const trace = {
    schemaVersion: 1,
    events: [
      ...prerequisites,
      { type: "qualification-applied", attempt: 1 },
      { type: "qualification-verified", attempt: 1, passed: false },
      { type: "restore-passed" },
      { type: "delivered-restored" },
    ],
  };
  const results = { ...restoredEvidence.results, technical: {} };
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, receipts: restoredEvidence.receipts, trace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects same semantic evidence key even when evidence filenames differ", () => {
  const results = structuredClone(base.results);
  results.visual.push({
    phase: "qualification", page: "welcome", passed: true,
    screenshot: "qualification-welcome-second.png",
  });
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
    (error) => (
      error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE" &&
      error.details.errors.some((entry) => entry.code === "ACCEPTANCE_EVIDENCE_DUPLICATE")
    ),
  );
});

test("rejects restored false result even when a true result uses the same key", () => {
  const trace = {
    schemaVersion: 1,
    events: [
      ...prerequisites,
      { type: "qualification-applied", attempt: 1 },
      { type: "qualification-verified", attempt: 1, passed: false },
      { type: "restore-passed" },
      { type: "delivered-restored" },
    ],
  };
  const results = structuredClone(restoredEvidence.results);
  results.technical.push({
    phase: "restore", check: "renderer-restored", passed: false,
    evidence: "renderer-false.json",
  });
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, receipts: restoredEvidence.receipts, trace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("rejects blank report identity and known-boundary strings", () => {
  assert.throws(
    () => buildAcceptanceReport({ ...base, target: {}, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
  assert.throws(
    () => buildAcceptanceReport({ ...base, knownBoundaries: ["  "], trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});

test("builder rejects Unicode format-only receipt and evidence strings", () => {
  assert.throws(
    () => buildAcceptanceReport({
      ...base,
      receipts: { ...base.receipts, apply: "\u200B" },
      trace: activeTrace,
    }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );

  const results = structuredClone(base.results);
  results.visual[0].screenshot = "\u200B";
  assert.throws(
    () => buildAcceptanceReport({ ...base, results, trace: activeTrace }),
    (error) => error.code === "ACCEPTANCE_EVIDENCE_INCOMPLETE",
  );
});
