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
  results: { technical: [], visual: [], interaction: [], contrast: [] },
  receipts: { apply: "apply.json", restore: "restore.json", finalApply: "final.json" },
  knownBoundaries: [],
};

const activeTrace = {
  schemaVersion: 1,
  events: [
    { type: "approval-granted" },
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
    trace: {
      schemaVersion: 1,
      events: [
        { type: "approval-granted" },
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

test("derives qualification from the last verified round rather than any historical pass", () => {
  const report = buildAcceptanceReport({
    ...base,
    trace: {
      schemaVersion: 1,
      events: [
        { type: "approval-granted" },
        { type: "qualification-applied", attempt: 1 },
        { type: "qualification-verified", attempt: 1, passed: true },
        { type: "restore-passed" },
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
      trace: { schemaVersion: 1, events: [{ type: "blocked-before-mutation" }] },
    }));

    assert.deepEqual(await readdir(root), ["report.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
