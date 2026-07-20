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
  if (events.some((event) => event.type === "qualification-verified" && event.passed === true)) {
    return "passed";
  }
  if (events.some((event) => event.type === "qualification-verified" && event.passed === false)) {
    return "not-passed";
  }
  return "not-run";
}

export function buildAcceptanceReport(input) {
  assertProtocolTrace(input?.trace);
  const evaluated = validateProtocolTrace(input.trace);
  if (!evaluated.terminal) {
    throw new ThemeSkillError(
      "PROTOCOL_TRACE_INCOMPLETE",
      "自主换肤协议 trace 尚未进入终态。",
      evaluated,
    );
  }

  const events = input.trace.events;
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
