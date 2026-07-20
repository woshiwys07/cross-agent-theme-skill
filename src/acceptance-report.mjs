import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { assertContract } from "./contracts.mjs";
import { ThemeSkillError } from "./errors.mjs";
import { assertProtocolTrace, validateProtocolTrace } from "./protocol-trace.mjs";

const ATTEMPT_EVENTS = new Set([
  "qualification-applied",
  "qualification-verified",
]);

function qualificationPhase(events) {
  const lastVerification = events.findLast((event) => event.type === "qualification-verified");
  if (!lastVerification) return "not-run";
  return lastVerification.passed === true ? "passed" : "not-passed";
}

function isEvidenceString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function hasPassed(items, predicate) {
  return Array.isArray(items) && items.some((item) => item?.passed === true && predicate(item));
}

function requireAcceptanceEvidence(report) {
  const missing = [];
  const results = report.results ?? {};
  const receipts = report.receipts ?? {};

  if (report.finalStatus === "passed-and-active") {
    for (const phase of ["qualification", "final"]) {
      if (!hasPassed(results.visual, (item) => (
        item.phase === phase && isEvidenceString(item.page) && isEvidenceString(item.screenshot)
      ))) missing.push(`visual:${phase}`);
      if (!hasPassed(results.interaction, (item) => (
        item.phase === phase && isEvidenceString(item.check) && isEvidenceString(item.evidence)
      ))) missing.push(`interaction:${phase}`);
      if (!hasPassed(results.contrast, (item) => (
        item.phase === phase &&
        isEvidenceString(item.page) &&
        isEvidenceString(item.evidence) &&
        Number.isFinite(item.ratio) &&
        Number.isFinite(item.threshold) &&
        item.threshold > 0 &&
        item.ratio >= item.threshold
      ))) missing.push(`contrast:${phase}`);
    }

    for (const [phase, check] of [
      ["final-apply", "applied"],
      ["final-verify", "full-matrix"],
      ["final-active", "theme-active"],
    ]) {
      if (!hasPassed(results.technical, (item) => (
        item.phase === phase && item.check === check && isEvidenceString(item.evidence)
      ))) missing.push(`technical:${phase}`);
    }

    for (const receipt of ["apply", "restore", "repeatedRestore", "finalApply", "finalVerify"]) {
      if (!isEvidenceString(receipts[receipt])) missing.push(`receipt:${receipt}`);
    }
  }

  if (report.finalStatus === "restored-after-failure") {
    if (!hasPassed(results.technical, (item) => (
      item.phase === "restore" &&
      item.check === "original-restored" &&
      isEvidenceString(item.evidence)
    ))) missing.push("technical:restore");
    for (const receipt of ["apply", "restore"]) {
      if (!isEvidenceString(receipts[receipt])) missing.push(`receipt:${receipt}`);
    }
  }

  if (missing.length > 0) {
    throw new ThemeSkillError(
      "ACCEPTANCE_EVIDENCE_INCOMPLETE",
      "AcceptanceReport 缺少与终态匹配的验收证据。",
      { finalStatus: report.finalStatus, missing },
    );
  }
}

export function buildAcceptanceReport(input) {
  const trace = input?.trace;
  assertProtocolTrace(trace);
  const evaluated = validateProtocolTrace(trace);
  if (!evaluated.terminal) {
    throw new ThemeSkillError(
      "PROTOCOL_TRACE_INCOMPLETE",
      "自主换肤协议 trace 尚未进入终态。",
      evaluated,
    );
  }

  const events = trace.events;
  const report = {
    schemaVersion: 1,
    target: input.target,
    provider: input.provider,
    theme: input.theme,
    phases: {
      qualification: qualificationPhase(events),
      restore: events.some((event) => event.type === "restore-passed") ? "passed" : "not-run",
      repeatedRestore: events.some((event) => event.type === "repeated-restore-passed")
        ? "passed"
        : "not-run",
      delivery: evaluated.terminal === "passed-and-active" ? "passed" : "not-active",
    },
    results: input.results,
    attempts: events.filter((event) => ATTEMPT_EVENTS.has(event.type)),
    receipts: input.receipts,
    finalStatus: evaluated.terminal,
    knownBoundaries: input.knownBoundaries,
  };
  requireAcceptanceEvidence(report);
  return assertContract("acceptance-report", report);
}

export async function writeAcceptanceReport(filename, input) {
  const report = buildAcceptanceReport(input);
  await mkdir(dirname(filename), { recursive: true });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
  return report;
}
