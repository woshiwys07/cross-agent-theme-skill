# Protocol Core and Contracts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把现有可执行型说明重构为教程优先的跨 Agent 协议核心，并提供五类机器可读合同及确定性验证入口。

**Architecture:** `SKILL.md` 只承担触发、门禁、状态机和路由；详细方法按阶段放进 `references/`。`contracts/` 提供 JSON Schema 互操作格式，`src/contracts.mjs` 使用固定版本 Ajv 直接执行同一批 Schema，CLI 只增加只读 `validate-contract` 命令。现有 Provider、模板、软件 Registry 和 apply/restore 流程不改。

**Tech Stack:** Node.js `>=22.4`、ES modules、Node test runner、JSON Schema Draft 2020-12、`ajv@8.20.0`、现有 CLI。

## Global Constraints

- 不修改 `src/providers/codedrobe.mjs`、`src/providers/trae-vsix.mjs`、`assets/templates/workbuddy.css`、`assets/templates/traework.css` 或 `registry/software.json`。
- 只新增精确固定的 `ajv@8.20.0`，不修改 `@codedrobe/core` 的固定版本 `0.6.1`。
- 不创建万能注入器，不修改 `app.asar`、安装目录、用户数据库或安全机制。
- 所有新合同使用 `schemaVersion: 1`，验证失败必须返回稳定错误码和 JSON 路径。
- 中间产物默认进入当前任务的独立工作目录，不写回已安装 Skill。
- 本计划只增加只读能力和文档，不执行目标软件实机修改。

---

### Task 1: 建立五类合同 Schema 和验证器

**Files:**
- Create: `contracts/theme-brief.schema.json`
- Create: `contracts/target-research.schema.json`
- Create: `contracts/target-map.schema.json`
- Create: `contracts/coverage-contract.schema.json`
- Create: `contracts/acceptance-report.schema.json`
- Create: `src/contracts.mjs`
- Create: `test/contracts.test.mjs`
- Create: `test/fixtures/contracts/valid-contracts.json`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: Node `readFile()` 和 `ThemeSkillError`。
- Produces: `CONTRACT_KINDS`、`validateContract(kind, value)`、`assertContract(kind, value)`、`readAndValidateContract(kind, filename)`。

- [ ] **Step 1: 写合同验证失败测试**

创建 `test/contracts.test.mjs`，测试五种有效合同、未知合同类型、缺失嵌套字段和非法最终状态：

```js
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  CONTRACT_KINDS,
  assertContract,
  readAndValidateContract,
  validateContract,
} from "../src/contracts.mjs";

const fixtures = new URL("./fixtures/contracts/valid-contracts.json", import.meta.url);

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

test("rejects unsupported final status", () => {
  const value = {
    schemaVersion: 1,
    target: {}, provider: {}, theme: {}, phases: {}, results: {}, attempts: [],
    receipts: {}, finalStatus: "mostly-working", knownBoundaries: [],
  };
  const result = validateContract("acceptance-report", value);
  assert.equal(result.valid, false);
  assert.match(result.errors[0].message, /finalStatus/);
});

test("throws a stable error for an unknown kind", () => {
  assert.throws(
    () => assertContract("unknown", {}),
    (error) => error.code === "CONTRACT_KIND_UNKNOWN",
  );
});
```

在 `test/fixtures/contracts/valid-contracts.json` 写入一组最小但完整的有效值：

```json
{
  "theme-brief": {
    "schemaVersion": 1,
    "id": "sakura-glass",
    "displayName": "樱花玻璃",
    "version": "1.0.0",
    "mode": "light",
    "colors": {"background":"#FFF8FA","surface":"#FFFDFE","surfaceStrong":"#FFFFFF","sidebar":"#F9EAF0","text":"#35272D","muted":"#745D67","accent":"#C14773","accentSoft":"#F5D7E2","border":"#E4B5C6","shadow":"#4B263226"},
    "appearance": {"fontFamily":"system-ui","radius":16,"surfaceOpacity":0.86,"blur":18,"motion":"reduced-safe"},
    "assets": {"hero":"hero.png","texture":"texture.png","preview":"preview.webp"},
    "contrast": {"text":14.01,"muted":5.92,"control":4.69,"focus":4.69},
    "source": {"type":"preset","generator":"GPT Image 2"},
    "license": {"spdx":"CC0-1.0","redistribution":true}
  },
  "target-research": {
    "schemaVersion": 1,
    "target": {"software":"Example","os":"Windows 11","version":"1.0.0","build":"100","installType":"user"},
    "officialEntrypoints": [],
    "communityProjects": [],
    "candidates": [],
    "selectedPath": {"provider":"none","status":"research-required","reason":"no verified path"},
    "risks": [],
    "stopConditions": ["closed-canvas-without-provider"],
    "status": "research-required"
  },
  "target-map": {
    "schemaVersion": 1,
    "target": {"software":"Example","version":"1.0.0"},
    "renderer": {"type":"electron","shadowDom":"open","canvas":false,"nativeBoundaries":[]},
    "surfaces": {
      "shell":{"status":"found","landmarks":["#root"],"notes":[]},
      "sidebar":{"status":"found","landmarks":["[data-sidebar]"],"notes":[]},
      "workspace":{"status":"found","landmarks":["main"],"notes":[]},
      "home":{"status":"found","landmarks":["[data-home]"],"notes":[]},
      "conversation":{"status":"found","landmarks":["[data-chat]"],"notes":[]},
      "messages":{"status":"found","landmarks":["[data-message-list]"],"notes":[]},
      "composer":{"status":"found","landmarks":["[data-composer]"],"notes":[]},
      "editor":{"status":"found","landmarks":["[contenteditable=true]"],"notes":[]},
      "code-surface":{"status":"found","landmarks":["pre"],"notes":[]},
      "overlay":{"status":"found","landmarks":["[role=dialog]"],"notes":[]},
      "settings":{"status":"found","landmarks":["[data-settings]"],"notes":[]}
    }
  },
  "coverage-contract": {
    "schemaVersion": 1,
    "target":{"software":"Example","version":"1.0.0"},
    "contexts":[{"name":"home","when":{"any":["[data-home]"]},"required":[{"name":"workspace","surface":"workspace","any":["main"]}],"recommended":[]}]
  },
  "acceptance-report": {
    "schemaVersion": 1,
    "target":{"software":"Example","os":"Windows 11","version":"1.0.0"},
    "provider":{"id":"example","version":"1.0.0"},
    "theme":{"id":"sakura-glass","source":"preset"},
    "phases":{"qualification":"passed","restore":"passed","repeatedRestore":"passed","delivery":"passed"},
    "results":{"technical":[],"visual":[],"interaction":[],"contrast":[]},
    "attempts":[],
    "receipts":{"apply":"apply.json","restore":"restore.json","finalApply":"final.json"},
    "finalStatus":"passed-and-active",
    "knownBoundaries":[]
  }
}
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/contracts.test.mjs`

Expected: FAIL，错误包含 `ERR_MODULE_NOT_FOUND` 和 `src/contracts.mjs`。

- [ ] **Step 3: 创建五份 JSON Schema**

每份 Schema 使用 Draft 2020-12 和 `additionalProperties: false`。`theme-brief.schema.json` 写入：

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://cross-agent-theme.local/contracts/theme-brief.schema.json",
  "title": "ThemeBrief",
  "type": "object",
  "additionalProperties": false,
  "required": ["schemaVersion","id","displayName","version","mode","colors","appearance","assets","contrast","source","license"],
  "properties": {
    "schemaVersion": {"const": 1},
    "id": {"type":"string","pattern":"^[a-z0-9]+(?:-[a-z0-9]+)*$"},
    "displayName": {"type":"string","minLength":1},
    "description": {"type":"string"},
    "version": {"type":"string","pattern":"^[0-9]+\\.[0-9]+\\.[0-9]+$"},
    "mode": {"enum":["light","dark"]},
    "keywords": {"type":"array","items":{"type":"string"}},
    "colors": {"type":"object","required":["background","surface","surfaceStrong","sidebar","text","muted","accent","accentSoft","border","shadow"]},
    "appearance": {"type":"object","required":["fontFamily","radius","surfaceOpacity","blur","motion"]},
    "assets": {"type":"object","required":["hero","texture","preview"]},
    "contrast": {"type":"object","required":["text","muted","control","focus"]},
    "source": {"type":"object","required":["type"]},
    "license": {"type":"object","required":["spdx","redistribution"]}
  }
}
```

`target-research.schema.json` 写入：

```json
{
  "$schema":"https://json-schema.org/draft/2020-12/schema",
  "$id":"https://cross-agent-theme.local/contracts/target-research.schema.json",
  "title":"TargetResearch","type":"object","additionalProperties":false,
  "required":["schemaVersion","target","officialEntrypoints","communityProjects","candidates","selectedPath","risks","stopConditions","status"],
  "properties":{
    "schemaVersion":{"const":1},"target":{"type":"object"},
    "officialEntrypoints":{"type":"array"},"communityProjects":{"type":"array"},
    "candidates":{"type":"array"},"selectedPath":{"type":"object"},
    "risks":{"type":"array"},"stopConditions":{"type":"array"},
    "status":{"enum":["verified","experimental","research-required"]}
  }
}
```

`target-map.schema.json` 写入：

```json
{
  "$schema":"https://json-schema.org/draft/2020-12/schema",
  "$id":"https://cross-agent-theme.local/contracts/target-map.schema.json",
  "title":"TargetMap","type":"object","additionalProperties":false,
  "required":["schemaVersion","target","renderer","surfaces"],
  "properties":{
    "schemaVersion":{"const":1},"target":{"type":"object"},"renderer":{"type":"object"},
    "surfaces":{"type":"object","additionalProperties":false,
      "required":["shell","sidebar","workspace","home","conversation","messages","composer","editor","code-surface","overlay","settings"],
      "properties":{
        "shell":{"$ref":"#/$defs/surface"},"sidebar":{"$ref":"#/$defs/surface"},
        "workspace":{"$ref":"#/$defs/surface"},"home":{"$ref":"#/$defs/surface"},
        "conversation":{"$ref":"#/$defs/surface"},"messages":{"$ref":"#/$defs/surface"},
        "composer":{"$ref":"#/$defs/surface"},"editor":{"$ref":"#/$defs/surface"},
        "code-surface":{"$ref":"#/$defs/surface"},"overlay":{"$ref":"#/$defs/surface"},
        "settings":{"$ref":"#/$defs/surface"}
      }
    }
  },
  "$defs":{"surface":{"type":"object","additionalProperties":false,"required":["status","landmarks","notes"],"properties":{"status":{"enum":["found","optional","unsupported"]},"landmarks":{"type":"array","items":{"type":"string"}},"notes":{"type":"array","items":{"type":"string"}}}}}
}
```

`coverage-contract.schema.json` 写入：

```json
{
  "$schema":"https://json-schema.org/draft/2020-12/schema",
  "$id":"https://cross-agent-theme.local/contracts/coverage-contract.schema.json",
  "title":"CoverageContract","type":"object","additionalProperties":false,
  "required":["schemaVersion","target","contexts"],
  "properties":{
    "schemaVersion":{"const":1},"target":{"type":"object"},
    "contexts":{"type":"array","minItems":1,"items":{"type":"object","additionalProperties":false,"required":["name","when","required","recommended"],"properties":{"name":{"type":"string","minLength":1},"when":{"type":"object"},"required":{"type":"array"},"recommended":{"type":"array"}}}}
  }
}
```

`acceptance-report.schema.json` 写入：

```json
{
  "$schema":"https://json-schema.org/draft/2020-12/schema",
  "$id":"https://cross-agent-theme.local/contracts/acceptance-report.schema.json",
  "title":"AcceptanceReport","type":"object","additionalProperties":false,
  "required":["schemaVersion","target","provider","theme","phases","results","attempts","receipts","finalStatus","knownBoundaries"],
  "properties":{
    "schemaVersion":{"const":1},"target":{"type":"object"},"provider":{"type":"object"},
    "theme":{"type":"object"},"phases":{"type":"object"},"results":{"type":"object"},
    "attempts":{"type":"array"},"receipts":{"type":"object"},
    "finalStatus":{"enum":["passed-and-active","restored-after-failure","blocked-before-mutation"]},
    "knownBoundaries":{"type":"array","items":{"type":"string"}}
  }
}
```

- [ ] **Step 4: 安装固定版本 JSON Schema 验证器**

Run: `npm.cmd install --save-exact ajv@8.20.0`

Expected: `package.json` 的 dependencies 增加 `"ajv": "8.20.0"`，`npm audit` 不阻断安装。

- [ ] **Step 5: 实现直接执行 Schema 的合同验证器**

创建 `src/contracts.mjs`：

```js
import { readFile, readFileSync } from "node:fs";
import { promisify } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";

import { ThemeSkillError } from "./errors.mjs";

const readFileAsync = promisify(readFile);

export const CONTRACT_KINDS = Object.freeze([
  "theme-brief", "target-research", "target-map", "coverage-contract", "acceptance-report",
]);

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validators = Object.fromEntries(CONTRACT_KINDS.map((kind) => {
  const schema = JSON.parse(readFileSync(new URL(`../contracts/${kind}.schema.json`, import.meta.url), "utf8"));
  return [kind, ajv.compile(schema)];
}));

function requireKind(kind) {
  if (!CONTRACT_KINDS.includes(kind)) {
    throw new ThemeSkillError("CONTRACT_KIND_UNKNOWN", `未知合同类型：${kind}`, { kind });
  }
}

export function validateContract(kind, value) {
  requireKind(kind);
  const validator = validators[kind];
  const valid = validator(value);
  const errors = (validator.errors ?? []).map((entry) => ({
    path: entry.keyword === "required"
      ? `$${entry.instancePath}.${entry.params.missingProperty}`
      : `$${entry.instancePath || ""}`,
    message: `${entry.instancePath || "$"} ${entry.message}`,
  }));
  return { valid: valid === true, errors };
}

export function assertContract(kind, value) {
  const result = validateContract(kind, value);
  if (!result.valid) {
    throw new ThemeSkillError("CONTRACT_INVALID", `${kind} 合同验证失败。`, result);
  }
  return value;
}

export async function readAndValidateContract(kind, filename) {
  const document = JSON.parse(await readFileAsync(filename, "utf8"));
  if (Object.hasOwn(document, kind) && document[kind]?.schemaVersion === 1) {
    return assertContract(kind, document[kind]);
  }
  return assertContract(kind, document);
}
```

- [ ] **Step 6: 运行目标测试**

Run: `node --test test/contracts.test.mjs`

Expected: PASS，4 tests，0 fail。

- [ ] **Step 7: 提交合同基础**

```bash
git add contracts src/contracts.mjs test/contracts.test.mjs test/fixtures/contracts/valid-contracts.json package.json package-lock.json
git commit -m "feat: add portable theme contracts"
```

### Task 2: 增加只读合同验证 CLI

**Files:**
- Modify: `src/cli.mjs`
- Modify: `test/cli.test.mjs`
- Modify: `scripts/theme.mjs`

**Interfaces:**
- Consumes: `readAndValidateContract(kind, filename)`。
- Produces: `node scripts/theme.mjs validate-contract --contract theme-brief --input file.json --json`。

- [ ] **Step 1: 写 CLI 失败测试**

在 `test/cli.test.mjs` 增加：

```js
test("validates a contract without resolving or mutating a target", async () => {
  const calls = [];
  const result = await runCli([
    "validate-contract", "--contract", "theme-brief", "--input", "D:\\brief.json", "--json",
  ], {
    readAndValidateContract: async (kind, filename) => {
      calls.push({ kind, filename });
      return { schemaVersion: 1, id: "sakura-glass" };
    },
  });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(calls, [{ kind: "theme-brief", filename: "D:\\brief.json" }]);
  assert.equal(result.value.valid, true);
});

test("requires both contract kind and input path", async () => {
  const result = await runCli(["validate-contract", "--contract", "theme-brief", "--json"]);
  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "CLI_FLAG_REQUIRED");
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/cli.test.mjs --test-name-pattern="contract"`

Expected: FAIL，`CLI_UNKNOWN_FLAG` 或 `CLI_COMMAND_UNKNOWN`。

- [ ] **Step 3: 增加最小 CLI 分支**

在 `src/cli.mjs` 导入函数、扩展 `VALUE_FLAGS`，并在任何目标解析前处理只读命令：

```js
import { readAndValidateContract } from "./contracts.mjs";

// Add to VALUE_FLAGS:
"contract",
"input",

// Add to DEFAULT_DEPENDENCIES:
readAndValidateContract,

// Add immediately after parseArguments(argv):
if (command === "validate-contract") {
  const kind = requiredFlag(flags, "contract");
  const filename = resolve(requiredFlag(flags, "input"));
  const contract = await dependencies.readAndValidateContract(kind, filename);
  return { exitCode: 0, value: { valid: true, kind, filename, contract } };
}
```

把缺少命令时的 `commands` 列表增加 `validate-contract`；`scripts/theme.mjs` 无行为修改，只运行语法检查确认入口继续透传 JSON。

- [ ] **Step 4: 运行目标测试和 CLI 烟雾测试**

Run: `node --test test/cli.test.mjs --test-name-pattern="contract"`

Expected: PASS，2 tests，0 fail。

Run: `node scripts/theme.mjs validate-contract --contract theme-brief --input test/fixtures/contracts/valid-contracts.json --json`

Expected: exit `0`，JSON 包含 `"valid": true` 和 `"id": "sakura-glass"`。

- [ ] **Step 5: 提交 CLI 入口**

```bash
git add src/cli.mjs test/cli.test.mjs scripts/theme.mjs
git commit -m "feat: validate protocol contracts from cli"
```

### Task 3: 建立渐进式教程和案例路由

**Files:**
- Create: `references/autonomous-workflow.md`
- Create: `references/theme-sources.md`
- Create: `references/target-research.md`
- Create: `references/paint-stack.md`
- Create: `references/verification.md`
- Create: `references/troubleshooting.md`
- Create: `references/case-workbuddy.md`
- Create: `references/case-traework.md`
- Create: `references/case-trae-vsix-failed.md`
- Modify: `references/workflow.md`
- Modify: `references/safety.md`
- Modify: `test/skill-package.test.mjs`

**Interfaces:**
- Consumes: 五类合同、已存在 Provider 参考资料。
- Produces: 按任务阶段读取的教程，以及不被误当作通用选择器库的三个案例。

- [ ] **Step 1: 写 reference 路由测试**

在 `test/skill-package.test.mjs` 增加：

```js
test("ships protocol references and labels provider evidence as cases", async () => {
  const required = [
    "autonomous-workflow.md", "theme-sources.md", "target-research.md", "paint-stack.md",
    "verification.md", "troubleshooting.md", "case-workbuddy.md", "case-traework.md",
    "case-trae-vsix-failed.md",
  ];
  for (const filename of required) {
    const content = await read(`references/${filename}`);
    assert.match(content, /^# /);
  }
  assert.match(await read("references/case-workbuddy.md"), /案例，不是通用选择器/);
  assert.match(await read("references/case-trae-vsix-failed.md"), /Experimental Failed/);
  const research = await read("references/target-research.md");
  for (const adapter of ["codex","workbuddy","qoderwork","traework"]) {
    assert.match(research, new RegExp(`\\b${adapter}\\b`));
  }
  assert.match(research, /候选能力，不是目标版本成功证明/);
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="protocol references"`

Expected: FAIL，缺少 `references/autonomous-workflow.md`。

- [ ] **Step 3: 创建教程文件**

每个文件必须使用下面的固定章节，内容逐条落实设计规格，不复制案例选择器：

```text
autonomous-workflow.md: 最低能力 / 状态机 / 授权门禁 / 三轮限制 / 资格阶段 / 交付阶段 / 三种终态
theme-sources.md: 本地主题库 / 文字描述 / 参考图再生成 / 原图直用门禁 / ThemeBrief
target-research.md: 官方入口 / 成熟项目 / 许可证 / 版本证据 / 成功可能性及依据 / Provider 优先级 / research-required
paint-stack.md: 根节点 / 底层画布 / 阅读层 / composer-editor 分工 / stacking context / Shadow DOM / Canvas / 原生边界
verification.md: 页面矩阵 / 技术检查 / 截图 / 输入但不发送 / 滚动 / overlay / settings / 对比度 / 两次恢复
troubleshooting.md: 十个故障码 / 每轮只修一个根因 / 先恢复后修复 / 第三轮停止条件
```

`references/workflow.md` 保留为兼容入口，第一段明确链接 `autonomous-workflow.md`；`references/safety.md` 增加“总授权只覆盖三轮内已声明 Provider 操作，不覆盖安装目录修改、安全降级或外部发送”。

`references/target-research.md` 必须记录本仓库当前锁定的 `@codedrobe/core@0.6.1` 本地包公开了 `codex`、`workbuddy`、`qoderwork`、`traework` 四个 adapter。它们必须优先进入候选表，但文档必须同时写明“候选能力，不是目标操作系统、精确版本或闭环成功证明”；只有 Registry 精确匹配并完成真实 apply/verify/restore/repeated restore 后才能提升支持结论。候选表对每条路径记录官方或项目 URL、维护状态、许可证、版本证据、预估成功档位 `high|medium|low|unknown`、预估依据、权限、风险和回滚能力。

- [ ] **Step 4: 整理三个案例**

`case-workbuddy.md` 只从 `codedrobe-provider.md` 引用已验证版本、Provider、paint stack、恢复证据和系统窗口边界；`case-traework.md` 只从 `traework-provider.md` 引用相同类别证据；`case-trae-vsix-failed.md` 记录 VSIX 路径为什么没有完成闭环。三个文件首段都必须包含：

```text
这是目标软件案例，不是通用选择器、通用 Provider 或其他版本的成功证明。
```

- [ ] **Step 5: 运行 reference 测试**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="protocol references"`

Expected: PASS，1 test，0 fail。

- [ ] **Step 6: 提交教程和案例**

```bash
git add references test/skill-package.test.mjs
git commit -m "docs: add autonomous theming protocol references"
```

### Task 4: 把 SKILL.md 改成教程优先的协议入口

**Files:**
- Modify: `SKILL.md`
- Modify: `agents/openai.yaml`
- Modify: `test/skill-package.test.mjs`

**Interfaces:**
- Consumes: Task 3 的 reference 路由和现有 CLI primitives。
- Produces: 所有宿主共享的一份短入口；宿主元数据只转发到 `$cross-agent-theme`。

- [ ] **Step 1: 写协议入口失败测试**

在 `test/skill-package.test.mjs` 增加：

```js
test("defines tutorial-first autonomous behavior without promising universal injection", async () => {
  const skill = await read("SKILL.md");
  for (const state of [
    "UNDERSTAND", "CAPABILITY_CHECK", "THEME_SOURCE", "TARGET_DISCOVERY",
    "PROVIDER_RESEARCH", "PAINT_STACK", "CONTRACT_BUILD", "PREPARE", "INSPECT",
    "APPROVAL", "QUALIFY_APPLY", "VERIFY", "RESTORE", "REPEATED_RESTORE",
    "FINAL_APPLY", "FINAL_VERIFY", "DELIVER_ACTIVE",
  ]) assert.match(skill, new RegExp(state));
  assert.match(skill, /最多三轮/);
  assert.match(skill, /不得自动发送消息/);
  assert.match(skill, /research-required/);
  assert.doesNotMatch(skill, /任何软件.*都能|万能注入器/);
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="tutorial-first"`

Expected: FAIL，缺少状态机标识。

- [ ] **Step 3: 重写 SKILL.md**

保留 YAML frontmatter。正文只包含以下固定结构，不内嵌 WorkBuddy 或 TRAE 选择器：

```markdown
# Cross-Agent Theme

把主题视觉跨软件复用，把 DOM 或控件映射按目标软件单独研究。你是协议执行者；CLI 和 Provider 是可选工具，不是完成定义。

## Minimum host capabilities

确认本机文件读写、Node 或系统命令、网络研究、截图、窗口交互和用户审批均可用。缺少阻断能力时输出 `blocked-before-mutation`。

## Required state machine

`UNDERSTAND -> CAPABILITY_CHECK -> THEME_SOURCE -> TARGET_DISCOVERY -> PROVIDER_RESEARCH -> PAINT_STACK -> CONTRACT_BUILD -> PREPARE -> INSPECT -> APPROVAL -> QUALIFY_APPLY -> VERIFY -> RESTORE -> REPEATED_RESTORE -> FINAL_APPLY -> FINAL_VERIFY -> DELIVER_ACTIVE`

先读 `references/autonomous-workflow.md`。按来源再读 `references/theme-sources.md`；未知目标读 `references/target-research.md` 和 `references/paint-stack.md`；应用前读 `references/safety.md`；验收读 `references/verification.md`；失败读 `references/troubleshooting.md`。

## Hard gates

- 只读研究、主题准备和 inspect 可以先做；第一次修改、重启或结束进程前必须获得明确授权。
- 未验证目标获批后最多三轮，每轮失败必须先恢复并证明原版，再只修一个根因。
- 不得修改安装目录、`app.asar`、用户数据库、安全机制或创建万能注入器。
- 不得使用 `nth-child`、构建哈希类、中文文本选择器或脆弱深层子链。
- 不得自动发送消息或触发外部操作；输入测试文字后必须清空。
- 恢复失败立即停止。封闭 Shadow DOM、Canvas 或原生界面没有可靠入口时保持 `research-required`。

## Completion

资格阶段必须完成 apply、全矩阵 verify、restore、原版验证和 repeated restore。之后才允许 final apply 和 final verify，并默认保持主题启用。

最终只允许 `passed-and-active`、`restored-after-failure`、`blocked-before-mutation`。输出符合 `contracts/acceptance-report.schema.json` 的 AcceptanceReport。

## Existing evidence

只在版本精确匹配时参考 `references/case-workbuddy.md`、`references/case-traework.md` 和 `references/case-trae-vsix-failed.md`。案例不是其他软件或版本的成功证明。
```

将 `agents/openai.yaml` 的 `default_prompt` 改为中文的一句话入口，但继续只引用 `$cross-agent-theme`，不复制状态机。

- [ ] **Step 4: 运行 Skill 包测试**

Run: `node --test test/skill-package.test.mjs`

Expected: 全部 PASS；若旧测试仍要求完整 CLI 教程位于 `SKILL.md`，把该断言改为检查 `references/autonomous-workflow.md`，不要把长教程复制回入口文件。

- [ ] **Step 5: 提交协议入口**

```bash
git add SKILL.md agents/openai.yaml test/skill-package.test.mjs
git commit -m "docs: make cross-agent theme protocol driven"
```

### Task 5: 完成协议核心回归验证

**Files:**
- Modify only if a plan-created test exposes a defect: files changed in Tasks 1-4

**Interfaces:**
- Consumes: 全部合同、CLI 和文档入口。
- Produces: 可供主题库计划依赖的绿色基线。

- [ ] **Step 1: 运行完整测试**

Run: `npm.cmd test`

Expected: 所有测试 PASS，0 fail。

- [ ] **Step 2: 运行语法和完整检查**

Run: `npm.cmd run check`

Expected: exit `0`。

- [ ] **Step 3: 审计稳定路径未被修改**

Run: `git diff HEAD~4 --name-only -- src/providers assets/templates registry/software.json`

Expected: 无输出。

- [ ] **Step 4: 审计禁止内容**

Run: `rg -n "nth-child|app\.asar|万能注入器|自动发送消息" SKILL.md references contracts`

Expected: `nth-child`、`app.asar`、`万能注入器` 和 `自动发送消息` 只出现在禁止规则中，不出现实现建议。

- [ ] **Step 5: 提交仅在验证中产生的最小修正**

若没有修正，不创建空提交。若有修正：

```bash
git add SKILL.md references contracts src/contracts.mjs src/cli.mjs test
git commit -m "test: close protocol core regressions"
```
