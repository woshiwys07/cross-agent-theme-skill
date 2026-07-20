import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildAcceptanceReport, writeAcceptanceReport } from "../src/acceptance-report.mjs";

const base = {
  target: { software: "Example", os: "Windows 11", version: "1.0.0" },
  provider: { id: "example", version: "1.0.0" },
  theme: { id: "sakura-glass", source: "preset" },
  results: {
    technical: [
      { phase: "final-apply", check: "applied", passed: true, evidence: "final-apply.json" },
      { phase: "final-verify", check: "full-matrix", passed: true, evidence: "final-verify.json" },
      { phase: "final-active", check: "theme-active", passed: true, evidence: "final-active.json" },
    ],
    visual: [
      { phase: "qualification", page: "welcome", passed: true, screenshot: "qualification-welcome.png" },
      { phase: "final", page: "welcome", passed: true, screenshot: "final-welcome.png" },
    ],
    interaction: [
      { phase: "qualification", check: "input-cleared", passed: true, evidence: "qualification-interaction.json" },
      { phase: "final", check: "input-cleared", passed: true, evidence: "final-interaction.json" },
    ],
    contrast: [
      { phase: "qualification", page: "conversation", ratio: 7, threshold: 4.5, passed: true, evidence: "qualification-contrast.json" },
      { phase: "final", page: "conversation", ratio: 7, threshold: 4.5, passed: true, evidence: "final-contrast.json" },
    ],
  },
  receipts: {
    apply: "apply.json",
    restore: "restore.json",
    repeatedRestore: "repeated-restore.json",
    finalApply: "final-apply.json",
    finalVerify: "final-verify.json",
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
      { phase: "restore", check: "original-restored", passed: true, evidence: "restore.json" },
    ],
    visual: [], interaction: [], contrast: [],
  },
  receipts: { apply: "apply.json", restore: "restore.json" },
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
