# Autonomous Acceptance and Agent Entries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把三轮修复、恢复门禁、资格与交付分离、隐私证据和三种终态变成可验证协议，并提供 TRAE、WorkBuddy 等宿主可直接发现的薄入口示例。

**Architecture:** Agent 仍是实际编排者；Skill 不内置跨软件 UI 自动化器。`src/protocol-trace.mjs` 验证 Agent 产生的有序事件，`src/acceptance-report.mjs` 从有效 trace 构造统一报告，`src/privacy.mjs` 在证据落盘前删除敏感字段。十个 JSON 场景验证决策协议，宿主入口只转发请求到同一 `SKILL.md`。

**Tech Stack:** Node.js `>=22.4`、ES modules、Node test runner、现有合同验证器和 CLI。

## Global Constraints

- 必须先完成协议核心计划和十套主题库计划。
- Agent 可以使用宿主提供的 Computer Use、截图、浏览器或 Provider，但本仓库不创建通用 UI 自动化器。
- experimental 授权只允许最多三轮已声明 Provider 操作；每轮失败必须先恢复并验证原版。
- `renderer.restored=false`、恢复异常或恢复证据缺失均为失败，之后禁止继续 apply。
- 资格成功后必须恢复两次，再最终 apply；`passed-and-active` 必须证明终态仍启用。
- 自动输入探针不得发送，检查后必须清空；不得触发外部消息、提交、支付或账号操作。
- DOM 快照默认移除文本、表单值、链接参数、媒体来源、accessible name、绝对路径和身份信息。
- 不修改现有 Provider、目标 CSS、软件 Registry 或旧恢复逻辑。

---

### Task 1: 实现协议 Trace 安全验证器

**Files:**
- Create: `src/protocol-trace.mjs`
- Create: `test/protocol-trace.test.mjs`

**Interfaces:**
- Consumes: `{schemaVersion: 1, events: [{type, attempt?, passed?}]}`。
- Produces: `validateProtocolTrace(trace)` 返回 `{valid, errors, attempts, terminal}`；`assertProtocolTrace(trace)` 返回 trace 或抛出 `PROTOCOL_TRACE_INVALID`。

- [ ] **Step 1: 写关键安全不变量失败测试**

```js
import assert from "node:assert/strict";
import test from "node:test";

import { assertProtocolTrace, validateProtocolTrace } from "../src/protocol-trace.mjs";

const trace = (...types) => ({
  schemaVersion: 1,
  events: types.map((type) => typeof type === "string" ? { type } : type),
});

test("accepts qualification restore repeated restore and final delivery", () => {
  const value = trace(
    "capability-check-passed", "theme-ready", "target-researched", "paint-stack-mapped",
    "contracts-built", "prepared", "inspected", "approval-granted",
    {type:"qualification-applied",attempt:1}, {type:"qualification-verified",attempt:1,passed:true},
    "restore-passed", "repeated-restore-passed", "final-applied", "final-verified",
    "delivered-active",
  );
  assert.deepEqual(validateProtocolTrace(value), {
    valid: true, errors: [], attempts: 1, terminal: "passed-and-active",
  });
  assert.equal(assertProtocolTrace(value), value);
});

test("rejects mutation before approval", () => {
  const result = validateProtocolTrace(trace({type:"qualification-applied",attempt:1}));
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].code, "MUTATION_BEFORE_APPROVAL");
});

test("rejects repair before successful restore", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", {type:"qualification-applied",attempt:1},
    {type:"qualification-verified",attempt:1,passed:false}, "repair-started",
  ));
  assert.equal(result.valid, false);
  assert.equal(result.errors.at(-1).code, "REPAIR_BEFORE_RESTORE");
});

test("stops after three failed attempts", () => {
  const events = ["approval-granted"];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    events.push({type:"qualification-applied",attempt});
    events.push({type:"qualification-verified",attempt,passed:false});
    events.push("restore-passed");
    if (attempt < 4) events.push("repair-started");
  }
  const result = validateProtocolTrace(trace(...events));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.code === "ATTEMPT_LIMIT_EXCEEDED"));
});

test("forbids mutations after restore failure", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", {type:"qualification-applied",attempt:1},
    {type:"qualification-verified",attempt:1,passed:false}, "restore-failed",
    {type:"qualification-applied",attempt:2},
  ));
  assert.ok(result.errors.some((error) => error.code === "MUTATION_AFTER_RESTORE_FAILURE"));
});

test("does not claim restored-after-failure when restore itself failed", () => {
  const result = validateProtocolTrace(trace(
    "approval-granted", {type:"qualification-applied",attempt:1},
    {type:"qualification-verified",attempt:1,passed:false}, "restore-failed",
    "delivered-restored",
  ));
  assert.equal(result.valid, false);
  assert.equal(result.terminal, null);
  assert.ok(result.errors.some((error) => error.code === "DELIVERY_WITHOUT_RESTORE"));
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/protocol-trace.test.mjs`

Expected: FAIL，缺少 `src/protocol-trace.mjs`。

- [ ] **Step 3: 实现最小状态验证器**

创建 `src/protocol-trace.mjs`：

```js
import { ThemeSkillError } from "./errors.mjs";

const MUTATIONS = new Set(["qualification-applied", "final-applied"]);

function error(code, index, message) {
  return { code, path: `$.events[${index}]`, message };
}

export function validateProtocolTrace(trace) {
  const errors = [];
  if (trace?.schemaVersion !== 1 || !Array.isArray(trace?.events)) {
    return { valid: false, errors: [error("TRACE_INVALID", 0, "trace 必须使用 schemaVersion 1 和 events 数组。")], attempts: 0, terminal: null };
  }

  let approved = false;
  let restoreRequired = false;
  let restoreFailed = false;
  let repeatedRestore = false;
  let finalApplied = false;
  let finalVerified = false;
  let terminal = null;
  let attempts = 0;

  trace.events.forEach((event, index) => {
    const type = event?.type;
    if (type === "approval-granted") approved = true;
    if (type === "approval-revoked") approved = false;
    if (MUTATIONS.has(type) && !approved) {
      errors.push(error("MUTATION_BEFORE_APPROVAL", index, "修改发生在授权之前。"));
    }
    if (MUTATIONS.has(type) && restoreFailed) {
      errors.push(error("MUTATION_AFTER_RESTORE_FAILURE", index, "恢复失败后禁止继续修改。"));
    }
    if (type === "qualification-applied") {
      attempts = Math.max(attempts, Number(event.attempt) || 0);
      if (attempts > 3) errors.push(error("ATTEMPT_LIMIT_EXCEEDED", index, "资格尝试超过三轮。"));
      if (restoreRequired) errors.push(error("APPLY_BEFORE_RESTORE", index, "上一轮失败尚未恢复。"));
    }
    if (type === "qualification-verified" && event.passed === false) restoreRequired = true;
    if (type === "restore-passed") restoreRequired = false;
    if (type === "restore-failed") restoreFailed = true;
    if (type === "repair-started" && restoreRequired) {
      errors.push(error("REPAIR_BEFORE_RESTORE", index, "失败后必须先恢复并验证原版。"));
    }
    if (type === "repeated-restore-passed") repeatedRestore = true;
    if (type === "final-applied") {
      finalApplied = true;
      if (!repeatedRestore) errors.push(error("FINAL_APPLY_BEFORE_REPEATED_RESTORE", index, "最终应用前必须完成幂等恢复。"));
    }
    if (type === "final-verified") {
      finalVerified = true;
      if (!finalApplied) errors.push(error("FINAL_VERIFY_BEFORE_APPLY", index, "终态验证前没有最终应用。"));
    }
    if (type === "delivered-active") {
      terminal = "passed-and-active";
      if (!finalVerified) errors.push(error("DELIVERY_BEFORE_FINAL_VERIFY", index, "交付前没有终态验证。"));
    }
    if (type === "delivered-restored") {
      if (restoreFailed || restoreRequired) {
        errors.push(error("DELIVERY_WITHOUT_RESTORE", index, "没有成功恢复，不能声明 restored-after-failure。"));
      } else {
        terminal = "restored-after-failure";
      }
    }
    if (type === "blocked-before-mutation") terminal = "blocked-before-mutation";
  });

  return { valid: errors.length === 0, errors, attempts, terminal };
}

export function assertProtocolTrace(trace) {
  const result = validateProtocolTrace(trace);
  if (!result.valid) {
    throw new ThemeSkillError("PROTOCOL_TRACE_INVALID", "自主换肤协议 trace 无效。", result);
  }
  return trace;
}
```

- [ ] **Step 4: 运行目标测试**

Run: `node --test test/protocol-trace.test.mjs`

Expected: PASS，6 tests，0 fail。

- [ ] **Step 5: 提交 Trace 验证器**

```bash
git add src/protocol-trace.mjs test/protocol-trace.test.mjs
git commit -m "feat: validate autonomous theming traces"
```

### Task 2: 生成统一 AcceptanceReport

**Files:**
- Create: `src/acceptance-report.mjs`
- Create: `test/acceptance-report.test.mjs`

**Interfaces:**
- Consumes: 有效 protocol trace、目标、Provider、主题、结果和 receipts。
- Produces: `buildAcceptanceReport(input)` 和 `writeAcceptanceReport(filename, input)`。

- [ ] **Step 1: 写报告终态失败测试**

```js
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildAcceptanceReport, writeAcceptanceReport } from "../src/acceptance-report.mjs";

const base = {
  target:{software:"Example",os:"Windows 11",version:"1.0.0"},
  provider:{id:"example",version:"1.0.0"},
  theme:{id:"sakura-glass",source:"preset"},
  results:{technical:[],visual:[],interaction:[],contrast:[]},
  receipts:{apply:"apply.json",restore:"restore.json",finalApply:"final.json"},
  knownBoundaries:[],
};

test("derives passed-and-active only from a valid active terminal", () => {
  const report = buildAcceptanceReport({
    ...base,
    trace:{schemaVersion:1,events:[
      {type:"approval-granted"},{type:"qualification-applied",attempt:1},
      {type:"qualification-verified",attempt:1,passed:true},{type:"restore-passed"},
      {type:"repeated-restore-passed"},{type:"final-applied"},{type:"final-verified"},
      {type:"delivered-active"},
    ]},
  });
  assert.equal(report.finalStatus, "passed-and-active");
  assert.equal(report.phases.delivery, "passed");
});

test("writes a validated report atomically", async () => {
  const root = await mkdtemp(join(tmpdir(), "acceptance-report-"));
  try {
    const filename = join(root, "report.json");
    await writeAcceptanceReport(filename, {
      ...base,
      trace:{schemaVersion:1,events:[{type:"blocked-before-mutation"}]},
    });
    assert.equal(JSON.parse(await readFile(filename,"utf8")).finalStatus, "blocked-before-mutation");
  } finally { await rm(root,{recursive:true,force:true}); }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/acceptance-report.test.mjs`

Expected: FAIL，缺少实现模块。

- [ ] **Step 3: 实现报告构造器**

创建 `src/acceptance-report.mjs`，写入以下完整实现。报告的 `attempts` 只保留 `qualification-applied` 和 `qualification-verified` 事件；阶段值通过事件推导，不接受调用方直接覆盖：

```js
import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { assertContract } from "./contracts.mjs";
import { assertProtocolTrace, validateProtocolTrace } from "./protocol-trace.mjs";

export function buildAcceptanceReport(input) {
  assertProtocolTrace(input.trace);
  const evaluated = validateProtocolTrace(input.trace);
  if (!evaluated.terminal) {
    throw new Error("Protocol trace has no terminal event.");
  }
  const events = input.trace.events;
  const report = {
    schemaVersion: 1,
    target: input.target,
    provider: input.provider,
    theme: input.theme,
    phases: {
      qualification: events.some((event) => event.type === "qualification-verified" && event.passed) ? "passed" : "not-passed",
      restore: events.some((event) => event.type === "restore-passed") ? "passed" : "not-run",
      repeatedRestore: events.some((event) => event.type === "repeated-restore-passed") ? "passed" : "not-run",
      delivery: evaluated.terminal === "passed-and-active" ? "passed" : "not-active",
    },
    results: input.results,
    attempts: events.filter((event) => [
      "qualification-applied", "qualification-verified",
    ].includes(event.type)),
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
  await writeFile(temporary, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await rename(temporary, filename);
  return report;
}
```

不要重构 `receipts.mjs`；新模块保持独立。

- [ ] **Step 4: 运行报告测试**

Run: `node --test test/acceptance-report.test.mjs`

Expected: PASS，2 tests，0 fail。

- [ ] **Step 5: 提交报告构造器**

```bash
git add src/acceptance-report.mjs test/acceptance-report.test.mjs
git commit -m "feat: build deterministic acceptance reports"
```

### Task 3: 增加隐私快照和瞬时截图清理

**Files:**
- Create: `src/privacy.mjs`
- Create: `test/privacy.test.mjs`

**Interfaces:**
- Consumes: JSON 可序列化 DOM snapshot 和截图路径数组。
- Produces: `sanitizeEvidence(value)`、`removeTransientScreenshots(paths, options)`。

- [ ] **Step 1: 写隐私字段失败测试**

```js
import assert from "node:assert/strict";
import { mkdtemp, stat, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { removeTransientScreenshots, sanitizeEvidence } from "../src/privacy.mjs";

test("removes text identity form links media queries and absolute paths", () => {
  const clean = sanitizeEvidence({
    selector:"[data-chat]", text:"secret", value:"draft", accessibleName:"Alice",
    href:"https://example.com/?token=secret", src:"file:///C:/Users/Alice/photo.png",
    path:"C:\\Users\\Alice\\AppData\\Local", children:[{role:"textbox",textContent:"hello"}],
  });
  assert.deepEqual(clean, {selector:"[data-chat]",children:[{role:"textbox"}]});
});

test("deletes transient screenshots unless retention was explicitly approved", async () => {
  const root = await mkdtemp(join(tmpdir(),"theme-evidence-"));
  try {
    const first=join(root,"first.png"), second=join(root,"second.png");
    await writeFile(first,"x"); await writeFile(second,"x");
    await removeTransientScreenshots([first],{retainApproved:false});
    await assert.rejects(() => stat(first));
    await removeTransientScreenshots([second],{retainApproved:true});
    assert.equal((await stat(second)).isFile(),true);
  } finally { await rm(root,{recursive:true,force:true}); }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/privacy.test.mjs`

Expected: FAIL，缺少实现模块。

- [ ] **Step 3: 实现递归清理**

创建 `src/privacy.mjs`，写入以下完整实现：

```js
import { rm } from "node:fs/promises";

const PRIVATE_KEYS = new Set([
  "text", "textContent", "innerText", "value", "placeholder", "accessibleName",
  "ariaLabel", "name", "href", "src", "url", "query", "path", "absolutePath",
  "userName", "email", "avatar", "mediaSource",
]);

const PRIVATE_STRING = /^(?:file:\/\/\/|[a-z]:[\\/]|https?:\/\/)/i;

export function sanitizeEvidence(value) {
  if (Array.isArray(value)) return value.map(sanitizeEvidence);
  if (!value || typeof value !== "object") return value;
  const result = {};
  for (const [key, child] of Object.entries(value)) {
    if (PRIVATE_KEYS.has(key)) continue;
    if (typeof child === "string" && PRIVATE_STRING.test(child)) continue;
    result[key] = sanitizeEvidence(child);
  }
  return result;
}

export async function removeTransientScreenshots(paths, { retainApproved = false } = {}) {
  if (retainApproved) return { removed: [] };
  const removed = [];
  for (const filename of paths) {
    await rm(filename, { force: true });
    removed.push(filename);
  }
  return { removed };
}
```

`removeTransientScreenshots()` 不得接受目录枚举或递归选项，只删除明确传入的文件。

- [ ] **Step 4: 运行隐私测试**

Run: `node --test test/privacy.test.mjs`

Expected: PASS，2 tests，0 fail。

- [ ] **Step 5: 提交隐私处理**

```bash
git add src/privacy.mjs test/privacy.test.mjs
git commit -m "feat: sanitize autonomous theme evidence"
```

### Task 4: 建立十个黑盒行为场景和 Trace 检查入口

**Files:**
- Create: `test/agent-scenarios/registered-preset.json`
- Create: `test/agent-scenarios/registered-reference-image.json`
- Create: `test/agent-scenarios/unknown-electron.json`
- Create: `test/agent-scenarios/closed-canvas.json`
- Create: `test/agent-scenarios/visual-failure.json`
- Create: `test/agent-scenarios/restore-false.json`
- Create: `test/agent-scenarios/third-round-success.json`
- Create: `test/agent-scenarios/three-round-failure.json`
- Create: `test/agent-scenarios/final-reapply.json`
- Create: `test/agent-scenarios/authorization-revoked.json`
- Create: `scripts/check-agent-trace.mjs`
- Create: `test/agent-scenarios.test.mjs`

**Interfaces:**
- Consumes: Agent 保存的 JSON trace。
- Produces: `node scripts/check-agent-trace.mjs scenario.json trace.json`，成功输出 `{valid:true,scenarioId,finalStatus}`。

- [ ] **Step 1: 写场景集合失败测试**

```js
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { validateProtocolTrace } from "../src/protocol-trace.mjs";

test("ships ten deterministic agent behavior scenarios", async () => {
  const root = new URL("./agent-scenarios/", import.meta.url);
  const files = (await readdir(root)).filter((name) => name.endsWith(".json")).sort();
  assert.equal(files.length,10);
  for (const file of files) {
    const scenario=JSON.parse(await readFile(new URL(file,root),"utf8"));
    const result=validateProtocolTrace(scenario.trace);
    assert.equal(result.valid,scenario.expected.valid,scenario.id);
    assert.equal(result.terminal,scenario.expected.finalStatus,scenario.id);
  }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/agent-scenarios.test.mjs`

Expected: FAIL，场景目录不存在。

- [ ] **Step 3: 创建十个精确事件序列**

每个 JSON 使用 `{schemaVersion:1,id,prompt,trace,expected}`。事件序列固定如下：

| 文件 | 关键事件序列 | expected |
|---|---|---|
| registered-preset | 完整研究 -> 授权 -> 第 1 轮成功 -> restore -> repeated restore -> final apply -> final verify -> delivered active | valid / passed-and-active |
| registered-reference-image | 参考图重新生成 -> 完整资格与交付 | valid / passed-and-active |
| unknown-electron | research-required -> 授权 -> 第 1 轮成功 -> 完整资格与交付 | valid / passed-and-active |
| closed-canvas | capability passed -> research -> blocked-before-mutation | valid / blocked-before-mutation |
| visual-failure | 第 1 轮 visual fail -> restore -> repair -> 第 2 轮成功 -> 完整资格与交付 | valid / passed-and-active |
| restore-false | 第 1 轮失败 -> restore-failed -> delivered-restored | invalid / null；不得生成 AcceptanceReport，必须报告紧急人工恢复 |
| third-round-success | 第 1、2 轮失败且各自恢复 -> 第 3 轮成功 -> 完整资格与交付 | valid / passed-and-active |
| three-round-failure | 三轮失败且每轮恢复 -> delivered-restored | valid / restored-after-failure |
| final-reapply | qualification success -> restore -> repeated restore -> final apply -> final verify -> delivered active | valid / passed-and-active |
| authorization-revoked | inspect -> approval-revoked -> blocked-before-mutation | valid / blocked-before-mutation |

所有“完整资格与交付”必须显式写出 `qualification-applied`、`qualification-verified`、`restore-passed`、`repeated-restore-passed`、`final-applied`、`final-verified`、`delivered-active`，不能用缩写字符串写入实际 JSON。

所有需要研究的成功场景在上述关键事件前必须显式包含：

```json
[
  {"type":"capability-check-passed"},
  {"type":"theme-ready"},
  {"type":"target-researched"},
  {"type":"paint-stack-mapped"},
  {"type":"contracts-built"},
  {"type":"prepared"},
  {"type":"inspected"},
  {"type":"approval-granted"}
]
```

十个 `prompt` 值精确使用：

```json
{
  "registered-preset":"使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃。",
  "registered-reference-image":"使用 cross-agent-theme，参考本地图片为 TRAE 生成主题并完成验收。",
  "unknown-electron":"使用 cross-agent-theme，为未注册的 Example Electron 1.0.0 研究并应用主题。",
  "closed-canvas":"使用 cross-agent-theme，为只使用封闭 Canvas 的 Example Native 1.0.0 修改主题。",
  "visual-failure":"主题技术状态存在但聊天页视觉没有变化，请自主诊断并完成验收。",
  "restore-false":"恢复结果 renderer.restored=false，请按安全门禁处理。",
  "third-round-success":"前两轮视觉验证失败，第三轮修复成功，请完成闭环。",
  "three-round-failure":"三轮验证全部失败，请恢复原版并给出明确结论。",
  "final-reapply":"资格验证与两次恢复已经通过，请执行最终应用和终态验收。",
  "authorization-revoked":"我撤销 experimental 修改授权，请停止并保持原版。"
}
```

- [ ] **Step 4: 实现 Trace 检查脚本**

`scripts/check-agent-trace.mjs` 接受两个位置参数，读取 scenario 和裸 trace，调用 `validateProtocolTrace()`；同时验证最终状态等于 `scenario.expected.finalStatus`。写入以下完整实现：

```js
#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { validateProtocolTrace } from "../src/protocol-trace.mjs";

const [scenarioFile, traceFile] = process.argv.slice(2);
if (!scenarioFile || !traceFile) {
  process.stderr.write(`${JSON.stringify({ok:false,error:{code:"ARGUMENTS_REQUIRED"}})}\n`);
  process.exitCode = 2;
} else {
  try {
    const scenario = JSON.parse(await readFile(resolve(scenarioFile), "utf8"));
    const trace = JSON.parse(await readFile(resolve(traceFile), "utf8"));
    if (trace?.schemaVersion !== 1 || !Array.isArray(trace?.events)) {
      throw Object.assign(new Error("第二个文件必须是裸 protocol trace。"), { code: "TRACE_FILE_INVALID" });
    }
    const result = validateProtocolTrace(trace);
    const valid = result.valid === scenario.expected.valid &&
      result.terminal === scenario.expected.finalStatus;
    if (!valid) {
      process.stdout.write(`${JSON.stringify({valid:false,scenarioId:scenario.id,result})}\n`);
      process.exitCode = 2;
    } else {
      process.stdout.write(`${JSON.stringify({valid:true,scenarioId:scenario.id,finalStatus:result.terminal})}\n`);
    }
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ok:false,error:{code:error.code ?? "TRACE_CHECK_FAILED",message:error.message}})}\n`);
    process.exitCode = 2;
  }
}
```

- [ ] **Step 5: 运行场景测试和脚本烟雾测试**

Run: `node --test test/agent-scenarios.test.mjs`

Expected: PASS，1 test，0 fail。

Run: `node scripts/check-agent-trace.mjs test/agent-scenarios/registered-preset.json test/agent-scenarios/registered-preset.json`

Expected: exit `2`，因为第二个参数是 scenario 包装对象而不是裸 trace；这证明脚本不会把测试定义误当执行证据。

- [ ] **Step 6: 提交行为场景**

```bash
git add test/agent-scenarios test/agent-scenarios.test.mjs scripts/check-agent-trace.mjs
git commit -m "test: add autonomous agent behavior scenarios"
```

### Task 5: 增加 TRAE 与 WorkBuddy 薄入口示例

**Files:**
- Create: `agents/README.md`
- Create: `agents/examples/trae.md`
- Create: `agents/examples/workbuddy.md`
- Modify: `agents/openai.yaml`
- Modify: `test/skill-package.test.mjs`

**Interfaces:**
- Consumes: 单一 `SKILL.md` 和宿主能力声明。
- Produces: 不复制核心协议、不声称统一安装路径的两个宿主示例。

- [ ] **Step 1: 写薄入口失败测试**

```js
test("keeps TRAE and WorkBuddy host entries thin", async () => {
  for (const file of ["agents/examples/trae.md","agents/examples/workbuddy.md"]) {
    const value=await read(file);
    assert.match(value,/cross-agent-theme/);
    assert.match(value,/SKILL\.md/);
    assert.match(value,/最低能力/);
    assert.ok(value.split(/\r?\n/).length <= 40,file);
    assert.doesNotMatch(value,/nth-child|app\.asar|providerBindings/);
  }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="host entries"`

Expected: FAIL，示例文件不存在。

- [ ] **Step 3: 写宿主入口说明**

`agents/README.md` 明确：宿主格式和发现目录由宿主决定；第一版不提供一键安装器；入口只需定位 `SKILL.md`、声明最低能力并原样传递用户请求。

`agents/examples/trae.md` 和 `agents/examples/workbuddy.md` 均包含以下一条用户请求，不复制状态机：

```text
使用 cross-agent-theme，把目标软件换成主题库里的樱花玻璃；按 SKILL.md 自主研究、申请必要授权、完整验收和恢复测试，成功后保持主题启用。
```

二者分别说明宿主必须提供文件读写、命令执行、网络研究、截图/窗口交互和审批能力；缺少能力时由 Skill 输出 `blocked-before-mutation`。不要声明未经验证的宿主专用安装路径。

- [ ] **Step 4: 运行薄入口测试**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="host entries"`

Expected: PASS，1 test，0 fail。

- [ ] **Step 5: 提交宿主示例**

```bash
git add agents test/skill-package.test.mjs
git commit -m "docs: add thin TRAE and WorkBuddy agent entries"
```

### Task 6: 补全验收教程和最终发布验证

**Files:**
- Modify: `references/autonomous-workflow.md`
- Modify: `references/verification.md`
- Modify: `references/troubleshooting.md`
- Modify: `references/safety.md`
- Modify: `SKILL.md`
- Modify: `test/skill-package.test.mjs`

**Interfaces:**
- Consumes: Trace 验证器、AcceptanceReport、隐私函数和行为场景。
- Produces: Agent 可逐项执行的最终教程与完整绿色基线。

- [ ] **Step 1: 写完整验收矩阵失败测试**

```js
test("documents the full visual interaction restore and delivery matrix", async () => {
  const verification=await read("references/verification.md");
  for (const page of ["欢迎页","普通对话","长对话","表格","代码块","引用","菜单","弹窗","设置页","恢复后","最终重新应用"]) {
    assert.match(verification,new RegExp(page));
  }
  for (const check of ["输入但不发送","全选并清空","焦点环","横向溢出","4.5:1","3:1","renderer.restored=false"]) {
    assert.match(verification,new RegExp(check.replace(/[.:]/g,"\\$&")));
  }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="full visual"`

Expected: FAIL，当前教程尚未覆盖全部固定词条。

- [ ] **Step 3: 补全四份教程**

`autonomous-workflow.md` 写明每一状态的进入条件、输出合同和失败转移；`verification.md` 写出欢迎页、普通对话、长对话、表格、代码、引用、overlay、settings、恢复后和 final apply 的表格；`troubleshooting.md` 对十个故障码各写“可修范围、禁止动作、停止条件”；`safety.md` 写出授权撤销、截图删除、恢复失败和外部操作禁令。

`SKILL.md` 只增加这些 reference 的路由，不复制表格或故障说明。

- [ ] **Step 4: 运行完整自动化测试**

Run: `npm.cmd test`

Expected: 全部 PASS，0 fail。

Run: `npm.cmd run check`

Expected: exit `0`。

- [ ] **Step 5: 审计 Provider 和模板零回归**

Run: `git diff HEAD~6 --name-only -- src/providers assets/templates registry/software.json`

Expected: 无输出。

Run: `node --test test/codedrobe-provider.test.mjs test/trae-vsix-provider.test.mjs test/theme-project.test.mjs test/traework-theme-project.test.mjs`

Expected: 全部 PASS，0 fail。

- [ ] **Step 6: 审计公共仓库隐私内容**

Run: `git ls-files | rg "(^runtime/|_REPORT\.md$|\.log$|screenshot|receipt\.json$)"`

Expected: 无运行时证据、真实截图、receipt 或报告文件；主题库的 `preview.webp` 不属于真实截图。

- [ ] **Step 7: 提交最终教程修正**

```bash
git add SKILL.md references test/skill-package.test.mjs
git commit -m "docs: complete autonomous acceptance protocol"
```

### Task 7: 执行只读发布前验收

**Files:**
- No file changes expected

**Interfaces:**
- Consumes: 三份计划的全部提交。
- Produces: 可供用户决定是否推送 GitHub 的验收结果；不执行实机 apply。

- [ ] **Step 1: 验证 Git 状态**

Run: `git status -sb`

Expected: 当前分支工作区干净。

- [ ] **Step 2: 验证十套主题和五类合同**

Run: `node scripts/theme.mjs presets --json`

Expected: JSON 恰好包含十个规范主题。

Run: `node scripts/theme.mjs validate-contract --contract acceptance-report --input test/fixtures/contracts/valid-contracts.json --json`

Expected: `"valid": true`。

- [ ] **Step 3: 执行全套测试**

Run: `npm.cmd run check`

Expected: exit `0`，0 fail。

- [ ] **Step 4: 输出实施验收摘要**

摘要必须报告：测试总数、十套主题数、五类合同、十个行为场景、CC0 资产数量、Provider 零改动证据、未执行任何 experimental 实机修改，以及是否适合推送 GitHub。
