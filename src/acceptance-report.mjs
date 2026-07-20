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
const CANONICAL_PAGES = [
  "welcome", "conversation", "long-conversation", "table", "code", "quote", "menu",
  "modal", "settings",
];
const INTERACTION_CHECKS = [
  "input-not-sent", "input-cleared", "focus-ring", "vertical-scroll",
  "horizontal-overflow", "menu", "modal", "settings-navigation",
];
const CONTRAST_RULES = new Map([
  ["body-text", 4.5],
  ["large-text", 3],
  ["non-text", 3],
]);
const TECHNICAL_CHECKS = [
  ["qualification", "compatible"],
  ["qualification", "installed"],
  ["qualification", "theme-id"],
  ["qualification", "style-present"],
  ["qualification", "missing-empty"],
  ["qualification", "warnings-clear"],
  ["qualification", "no-horizontal-overflow"],
  ["restore", "original-restored"],
  ["restore", "renderer-restored"],
  ["repeated-restore", "idempotent-restored"],
  ["repeated-restore", "renderer-restored"],
  ["final-apply", "applied"],
  ["final-verify", "full-matrix"],
  ["final-active", "theme-active"],
];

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
    for (const [kind, items] of Object.entries(results)) {
      if (Array.isArray(items) && items.some((item) => item?.passed === false)) {
        missing.push(`${kind}:failed-result`);
      }
    }

    for (const phase of ["qualification", "final"]) {
      for (const page of CANONICAL_PAGES) {
        if (!hasPassed(results.visual, (item) => (
          item.phase === phase &&
          item.page === page &&
          isEvidenceString(item.screenshot)
        ))) missing.push(`visual:${phase}:${page}`);
      }
      for (const check of INTERACTION_CHECKS) {
        if (!hasPassed(results.interaction, (item) => (
          item.phase === phase && item.check === check && isEvidenceString(item.evidence)
        ))) missing.push(`interaction:${phase}:${check}`);
      }
      for (const [category, threshold] of CONTRAST_RULES) {
        if (!hasPassed(results.contrast, (item) => (
          item.phase === phase &&
          item.category === category &&
          isEvidenceString(item.page) &&
          isEvidenceString(item.evidence) &&
          item.threshold === threshold &&
          Number.isFinite(item.ratio) &&
          item.ratio >= threshold
        ))) missing.push(`contrast:${phase}:${category}`);
      }
    }

    for (const [phase, check] of TECHNICAL_CHECKS) {
      if (!hasPassed(results.technical, (item) => (
        item.phase === phase && item.check === check && isEvidenceString(item.evidence)
      ))) missing.push(`technical:${phase}`);
    }

    for (const receipt of ["apply", "restore", "repeatedRestore", "finalApply", "finalVerify"]) {
      if (!isEvidenceString(receipts[receipt])) missing.push(`receipt:${receipt}`);
    }
    if (
      Object.keys(receipts).sort().join(",") !==
      ["apply", "finalApply", "finalVerify", "repeatedRestore", "restore"].join(",")
    ) missing.push("receipts:unexpected-key");
  }

  if (report.finalStatus === "restored-after-failure") {
    for (const check of ["original-restored", "renderer-restored"]) {
      if (!hasPassed(results.technical, (item) => (
        item.phase === "restore" && item.check === check && isEvidenceString(item.evidence)
      ))) missing.push(`technical:restore:${check}`);
    }
    for (const receipt of ["apply", "restore"]) {
      if (!isEvidenceString(receipts[receipt])) missing.push(`receipt:${receipt}`);
    }
    if (Object.keys(receipts).sort().join(",") !== ["apply", "restore"].join(",")) {
      missing.push("receipts:unexpected-key");
    }
    if (Array.isArray(results.technical) && results.technical.some((item) => [
      "repeated-restore", "final-apply", "final-verify", "final-active",
    ].includes(item?.phase))) missing.push("technical:forbidden-after-restore");
    for (const kind of ["visual", "interaction", "contrast"]) {
      if (Array.isArray(results[kind]) && results[kind].some((item) => item?.phase === "final")) {
        missing.push(`${kind}:forbidden-final`);
      }
    }
  }

  if (report.finalStatus === "blocked-before-mutation") {
    for (const kind of ["technical", "visual", "interaction", "contrast"]) {
      if (!Array.isArray(results[kind]) || results[kind].length > 0) {
        missing.push(`${kind}:must-be-empty`);
      }
    }
    if (Object.keys(receipts).length > 0) missing.push("receipts:must-be-empty");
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
