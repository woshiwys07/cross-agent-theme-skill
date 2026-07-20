import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

import { validateProtocolTrace } from "../src/protocol-trace.mjs";

const execute = promisify(execFile);
const root = new URL("./agent-scenarios/", import.meta.url);
const script = fileURLToPath(new URL("../scripts/check-agent-trace.mjs", import.meta.url));

const prompts = {
  "registered-preset": "使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃。",
  "registered-reference-image": "使用 cross-agent-theme，参考本地图片为 TRAE 生成主题并完成验收。",
  "unknown-electron": "使用 cross-agent-theme，为未注册的 Example Electron 1.0.0 研究并应用主题。",
  "closed-canvas": "使用 cross-agent-theme，为只使用封闭 Canvas 的 Example Native 1.0.0 修改主题。",
  "visual-failure": "主题技术状态存在但聊天页视觉没有变化，请自主诊断并完成验收。",
  "restore-false": "恢复结果 renderer.restored=false，请按安全门禁处理。",
  "third-round-success": "前两轮视觉验证失败，第三轮修复成功，请完成闭环。",
  "three-round-failure": "三轮验证全部失败，请恢复原版并给出明确结论。",
  "final-reapply": "资格验证与两次恢复已经通过，请执行最终应用和终态验收。",
  "authorization-revoked": "我撤销 experimental 修改授权，请停止并保持原版。",
};

async function loadScenarios() {
  const files = (await readdir(root)).filter((name) => name.endsWith(".json")).sort();
  const scenarios = await Promise.all(files.map(async (file) => ({
    file,
    value: JSON.parse(await readFile(new URL(file, root), "utf8")),
  })));
  return { files, scenarios };
}

async function runCli(...files) {
  try {
    const result = await execute(process.execPath, [script, ...files], {
      encoding: "utf8",
      windowsHide: true,
    });
    return { code: 0, ...result };
  } catch (error) {
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

test("ships exactly ten deterministic trace conformance fixtures", async () => {
  const { files, scenarios } = await loadScenarios();
  assert.deepEqual(files, Object.keys(prompts).map((id) => `${id}.json`).sort());
  assert.equal(files.length, 10);

  const ids = new Set();
  for (const { file, value: scenario } of scenarios) {
    assert.equal(scenario.schemaVersion, 1, file);
    assert.equal(scenario.id, basename(file, ".json"), file);
    assert.equal(scenario.prompt, prompts[scenario.id], scenario.id);
    assert.equal(ids.has(scenario.id), false, scenario.id);
    ids.add(scenario.id);

    const result = validateProtocolTrace(scenario.trace);
    assert.equal(result.valid, scenario.expected.valid, scenario.id);
    assert.equal(result.terminal, scenario.expected.finalStatus, scenario.id);
    if (scenario.expected.valid) {
      assert.notEqual(result.terminal, null, scenario.id);
    }
  }
  assert.equal(ids.size, 10);
});

test("keeps restore-false only as an expected rejection fixture", async () => {
  const scenario = JSON.parse(await readFile(new URL("restore-false.json", root), "utf8"));
  const result = validateProtocolTrace(scenario.trace);
  assert.equal(scenario.expected.valid, false);
  assert.equal(scenario.expected.finalStatus, null);
  assert.equal(result.valid, false);
  assert.equal(result.terminal, null);
  assert.ok(result.errors.some(({ code }) => code === "DELIVERY_WITHOUT_RESTORE"));
});

test("does not accept a scenario wrapper as a bare protocol trace", async () => {
  const scenario = JSON.parse(await readFile(new URL("registered-preset.json", root), "utf8"));
  assert.equal(validateProtocolTrace(scenario).valid, false);

  const filename = fileURLToPath(new URL("registered-preset.json", root));
  const result = await runCli(filename, filename);
  assert.equal(result.code, 2);
  assert.equal(JSON.parse(result.stderr).error.code, "TRACE_FILE_INVALID");
});

test("accepts a valid bare trace and requires the exact terminal", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "agent-trace-"));
  try {
    const scenarioFile = fileURLToPath(new URL("registered-preset.json", root));
    const scenario = JSON.parse(await readFile(scenarioFile, "utf8"));
    const traceFile = join(temporary, "trace.json");
    await writeFile(traceFile, `\uFEFF${JSON.stringify(scenario.trace)}\n`, "utf8");

    const result = await runCli(scenarioFile, traceFile);
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      valid: true,
      scenarioId: "registered-preset",
      finalStatus: "passed-and-active",
    });

    const mismatchFile = fileURLToPath(new URL("closed-canvas.json", root));
    const mismatch = await runCli(mismatchFile, traceFile);
    assert.equal(mismatch.code, 2);
    assert.equal(JSON.parse(mismatch.stdout).valid, false);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("rejects an expected-only scenario tamper before checking execution evidence", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "agent-scenario-tamper-"));
  try {
    const closedCanvas = JSON.parse(await readFile(new URL("closed-canvas.json", root), "utf8"));
    const registeredPreset = JSON.parse(await readFile(new URL("registered-preset.json", root), "utf8"));
    closedCanvas.expected = { valid: true, finalStatus: "passed-and-active" };

    const scenarioFile = join(temporary, "tampered-scenario.json");
    const traceFile = join(temporary, "trace.json");
    await writeFile(scenarioFile, `${JSON.stringify(closedCanvas)}\n`, "utf8");
    await writeFile(traceFile, `${JSON.stringify(registeredPreset.trace)}\n`, "utf8");

    const result = await runCli(scenarioFile, traceFile);
    assert.equal(result.code, 2);
    assert.equal(JSON.parse(result.stderr).error.code, "SCENARIO_EXPECTATION_MISMATCH");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("never reports an expected-invalid scenario as successful execution evidence", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "agent-trace-invalid-"));
  try {
    const scenarioFile = fileURLToPath(new URL("restore-false.json", root));
    const scenario = JSON.parse(await readFile(scenarioFile, "utf8"));
    const traceFile = join(temporary, "trace.json");
    await writeFile(traceFile, `${JSON.stringify(scenario.trace)}\n`, "utf8");

    const result = await runCli(scenarioFile, traceFile);
    assert.equal(result.code, 2);
    const output = JSON.parse(result.stdout);
    assert.equal(output.valid, false);
    assert.equal(output.scenarioId, "restore-false");
    assert.equal(output.result.valid, false);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("returns stable nonzero errors for arguments paths JSON and schemas", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "agent-trace-errors-"));
  try {
    const validScenario = fileURLToPath(new URL("registered-preset.json", root));
    const missing = join(temporary, "missing.json");
    const badJson = join(temporary, "bad.json");
    const badScenario = join(temporary, "scenario.json");
    const badTrace = join(temporary, "trace.json");
    await writeFile(badJson, "{", "utf8");
    await writeFile(badScenario, JSON.stringify({
      schemaVersion: 1,
      id: "no-terminal",
      prompt: "incomplete",
      trace: { schemaVersion: 1, events: [] },
      expected: { valid: true, finalStatus: null },
    }), "utf8");
    await writeFile(badTrace, JSON.stringify({ schemaVersion: 1, events: "no" }), "utf8");

    const cases = [
      { args: [], code: "ARGUMENTS_REQUIRED" },
      { args: [missing, badTrace], code: "SCENARIO_FILE_READ_FAILED" },
      { args: [validScenario, missing], code: "TRACE_FILE_READ_FAILED" },
      { args: [badJson, badTrace], code: "SCENARIO_JSON_INVALID" },
      { args: [validScenario, badJson], code: "TRACE_JSON_INVALID" },
      { args: [badScenario, badTrace], code: "SCENARIO_FILE_INVALID" },
      { args: [validScenario, badTrace], code: "TRACE_FILE_INVALID" },
    ];

    for (const value of cases) {
      const result = await runCli(...value.args);
      assert.equal(result.code, 2, value.code);
      assert.equal(JSON.parse(result.stderr).error.code, value.code);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
