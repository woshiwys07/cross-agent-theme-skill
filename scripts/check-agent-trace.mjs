#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { validateProtocolTrace } from "../src/protocol-trace.mjs";

const TERMINALS = new Set([
  "passed-and-active",
  "restored-after-failure",
  "blocked-before-mutation",
]);

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

async function readJson(filename, kind) {
  let source;
  try {
    source = await readFile(resolve(filename), "utf8");
  } catch {
    throw failure(`${kind}_FILE_READ_FAILED`, `无法读取 ${kind.toLowerCase()} 文件。`);
  }

  try {
    return JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    throw failure(`${kind}_JSON_INVALID`, `${kind.toLowerCase()} 文件不是有效 JSON。`);
  }
}

function assertScenario(value) {
  const expectedStatus = value?.expected?.finalStatus;
  const statusValid = expectedStatus === null || TERMINALS.has(expectedStatus);
  const expectationValid = value?.expected?.valid === true
    ? TERMINALS.has(expectedStatus)
    : value?.expected?.valid === false && expectedStatus === null;
  if (
    value?.schemaVersion !== 1 ||
    typeof value?.id !== "string" || value.id.length === 0 ||
    typeof value?.prompt !== "string" || value.prompt.length === 0 ||
    typeof value?.expected?.valid !== "boolean" ||
    !statusValid ||
    !expectationValid ||
    value?.trace?.schemaVersion !== 1 || !Array.isArray(value?.trace?.events)
  ) {
    throw failure("SCENARIO_FILE_INVALID", "第一个文件必须是有效的 agent scenario。");
  }
}

function assertBareTrace(value) {
  if (value?.schemaVersion !== 1 || !Array.isArray(value?.events)) {
    throw failure("TRACE_FILE_INVALID", "第二个文件必须是裸 protocol trace。");
  }
}

const [scenarioFile, traceFile] = process.argv.slice(2);
if (!scenarioFile || !traceFile) {
  process.stderr.write(`${JSON.stringify({ ok: false, error: { code: "ARGUMENTS_REQUIRED" } })}\n`);
  process.exitCode = 2;
} else {
  try {
    const scenario = await readJson(scenarioFile, "SCENARIO");
    const trace = await readJson(traceFile, "TRACE");
    assertScenario(scenario);
    const scenarioResult = validateProtocolTrace(scenario.trace);
    if (
      scenarioResult.valid !== scenario.expected.valid ||
      scenarioResult.terminal !== scenario.expected.finalStatus
    ) {
      throw failure(
        "SCENARIO_EXPECTATION_MISMATCH",
        "scenario.expected 与 scenario.trace 的验证结果不一致。",
      );
    }
    assertBareTrace(trace);

    const result = validateProtocolTrace(trace);
    const valid = result.valid === true &&
      scenario.expected.valid === true &&
      TERMINALS.has(result.terminal) &&
      result.terminal === scenario.expected.finalStatus;

    if (!valid) {
      process.stdout.write(`${JSON.stringify({ valid: false, scenarioId: scenario.id, result })}\n`);
      process.exitCode = 2;
    } else {
      process.stdout.write(`${JSON.stringify({
        valid: true,
        scenarioId: scenario.id,
        finalStatus: result.terminal,
      })}\n`);
    }
  } catch (error) {
    process.stderr.write(`${JSON.stringify({
      ok: false,
      error: { code: error.code ?? "TRACE_CHECK_FAILED", message: error.message },
    })}\n`);
    process.exitCode = 2;
  }
}
