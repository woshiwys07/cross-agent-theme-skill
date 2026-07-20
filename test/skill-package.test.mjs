import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import yaml from "js-yaml";

const read = (filename) => readFile(new URL(`../${filename}`, import.meta.url), "utf8");
const execute = promisify(execFile);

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
  for (const adapter of ["codex", "workbuddy", "qoderwork", "traework"]) {
    assert.match(research, new RegExp(`\\b${adapter}\\b`));
  }
  assert.match(research, /候选能力，不是目标版本成功证明/);
});

test("routes protocol states to fixed references and keeps their document contracts", async () => {
  const autonomous = await read("references/autonomous-workflow.md");
  for (const [state, reference] of [
    ["THEME_SOURCE", "theme-sources.md"],
    ["TARGET_DISCOVERY", "target-research.md"],
    ["PROVIDER_RESEARCH", "target-research.md"],
    ["PAINT_STACK", "paint-stack.md"],
    ["CONTRACT_BUILD", "paint-stack.md"],
    ["APPROVAL", "safety.md"],
    ["VERIFY", "verification.md"],
    ["RESTORE", "verification.md"],
    ["REPEATED_RESTORE", "verification.md"],
    ["FINAL_VERIFY", "verification.md"],
    ["失败诊断", "troubleshooting.md"],
  ]) {
    assert.match(autonomous, new RegExp(`${state}[\\s\\S]*${reference}`));
  }
  assert.match(await read("references/workflow.md"), /autonomous-workflow\.md#状态到-reference-文件/);

  const headings = {
    "references/autonomous-workflow.md": ["最低能力", "状态机", "授权门禁", "三轮限制", "资格阶段", "交付阶段", "三种终态"],
    "references/theme-sources.md": ["本地主题库", "文字描述", "参考图再生成", "原图直用门禁", "ThemeBrief"],
    "references/target-research.md": ["官方入口", "成熟项目", "许可证", "版本证据", "成功可能性及依据", "Provider 优先级", "research-required"],
    "references/paint-stack.md": ["根节点", "底层画布", "阅读层", "composer-editor 分工", "stacking context", "Shadow DOM", "Canvas", "原生边界"],
    "references/verification.md": ["页面矩阵", "技术检查", "截图", "输入但不发送", "滚动", "overlay", "settings", "对比度", "两次恢复"],
    "references/troubleshooting.md": ["十个故障码", "每轮只修一个根因", "先恢复后修复", "第三轮停止条件"],
  };
  for (const [filename, expected] of Object.entries(headings)) {
    const content = await read(filename);
    for (const heading of expected) assert.match(content, new RegExp(`^## ${heading}$`, "m"));
  }

  assert.match(await read("references/safety.md"), /总授权只覆盖三轮内已声明的 Provider 操作，不覆盖安装目录修改、安全降级或外部发送/);
  for (const filename of ["case-workbuddy.md", "case-traework.md", "case-trae-vsix-failed.md"]) {
    assert.match(await read(`references/${filename}`), /案例，不是通用选择器/);
  }
});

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

test("keeps the workflow tutorial in references instead of the protocol entry", async () => {
  const skill = await read("SKILL.md");
  const workflow = await read("references/autonomous-workflow.md");
  const continuation = await read("references/continuation.md");

  assert.match(workflow, /状态机/);
  assert.match(continuation, /copy-ready|继续/i);
  assert.doesNotMatch(skill, /theme\.mjs/);
});

test("documents the full visual interaction restore and delivery matrix", async () => {
  const verification = await read("references/verification.md");
  for (const page of [
    "欢迎页", "普通对话", "长对话", "表格", "代码块", "引用", "菜单", "弹窗",
    "设置页", "恢复后", "最终重新应用",
  ]) {
    assert.match(verification, new RegExp(page));
  }
  for (const check of [
    "输入但不发送", "全选并清空", "焦点环", "横向溢出", "4.5:1", "3:1",
    "renderer.restored=false",
  ]) {
    assert.match(verification, new RegExp(check.replace(/[.:]/g, "\\$&")));
  }
});

test("documents structural surfaces and canonical pages as separate coverage dimensions", async () => {
  const paintStack = await read("references/paint-stack.md");
  const verification = await read("references/verification.md");
  assert.match(paintStack, /11 个 structural surfaces\/contexts/);
  assert.match(paintStack, /9 个 canonical pages/);
  assert.match(paintStack, /不能用 surfaces 冒充 pages/);
  for (const page of [
    "welcome", "conversation", "long-conversation", "table", "code", "quote",
    "menu", "modal", "settings",
  ]) {
    assert.match(verification, new RegExp(`\\b${page}\\b`));
  }
});

test("treats protocol traces as immutable execution history", async () => {
  const troubleshooting = await read("references/troubleshooting.md");
  assert.match(troubleshooting, /历史 trace.*不可改写/);
  assert.match(troubleshooting, /修复编排器[\s\S]*全新 trace/);
  assert.match(troubleshooting, /撤权[\s\S]*单条 trace[\s\S]*不可逆/);
  assert.doesNotMatch(troubleshooting, /修正 trace/);
});

test("publishes canonical acceptance keys and evidence trust boundaries", async () => {
  const verification = await read("references/verification.md");
  for (const key of [
    "welcome", "conversation", "long-conversation", "table", "code", "quote", "menu",
    "modal", "settings", "input-not-sent", "input-cleared", "focus-ring",
    "vertical-scroll", "horizontal-overflow", "settings-navigation", "body-text",
    "large-text", "non-text",
  ]) assert.match(verification, new RegExp(`\\b${key}\\b`));
  assert.match(verification, /不鉴真[\s\S]*截图像素[\s\S]*文件存在性[\s\S]*receipt 内容[\s\S]*Provider 操作/);
  assert.match(verification, /不能把 contract pass 当成外部事实完成/);
  assert.match(verification, /raw JSON Schema[\s\S]*只验证结构/);
  assert.match(verification, /validateContract[\s\S]*CLI/);
  assert.match(verification, /整份 AcceptanceReport[\s\S]*一证据一 artifact/);
  assert.match(verification, /本版本不建立采集关联抽象/);

  const schema = JSON.parse(await read("contracts/acceptance-report.schema.json"));
  assert.match(schema.$comment, /structure only/);
  assert.match(schema.$comment, /validateContract/);
});

test("provides copy-ready prompts for adding themes and target software", async () => {
  const continuation = await read("references/continuation.md");
  const workflow = await read("references/workflow.md");

  assert.match(continuation, /固定十套 canonical Theme Pack/);
  assert.match(continuation, /第十一套.*显式版本.*Registry 策略/);
  assert.doesNotMatch(continuation, /assets\/presets\/<theme>\.json|继续增加一个内置主题/);
  assert.match(continuation, /继续支持一个新的目标软件/);
  assert.match(continuation, /不要修改现有 WorkBuddy 稳定路径/);
  for (const phase of ["资格", "restore", "repeated restore", "final apply", "final verify"]) {
    assert.match(continuation, new RegExp(phase, "i"));
    assert.match(workflow, new RegExp(phase, "i"));
  }
  assert.match(workflow, /autonomous-workflow\.md/);
  assert.match(workflow, /verification\.md/);
  const themeSources = await read("references/theme-sources.md");
  assert.match(themeSources, /hero[\s\S]*texture[\s\S]*realpath[\s\S]*dev\/ino[\s\S]*SHA-256/);
  assert.match(themeSources, /symlink[\s\S]*hardlink[\s\S]*逐字节相同副本/);
  assert.match(themeSources, /REFERENCE_ASSET_REUSE_FORBIDDEN/);
});

test("keeps public source separate from local runtime evidence", async () => {
  const ignore = await read(".gitignore");

  assert.match(ignore, /^node_modules\/$/m);
  assert.match(ignore, /^runtime\/$/m);
  assert.match(ignore, /^assets\/generated\/$/m);
  assert.match(ignore, /^\*_REPORT\.md$/m);
  assert.match(ignore, /^\.superpowers\/sdd\/$/m);

  const repository = fileURLToPath(new URL("../", import.meta.url));
  const { stdout } = await execute("git", ["ls-files"], { cwd: repository, encoding: "utf8" });
  const allowedReportFiles = new Set([
    "contracts/acceptance-report.schema.json",
    "src/acceptance-report.mjs",
    "src/acceptance-report-semantics.mjs",
    "test/acceptance-report.test.mjs",
  ]);
  const allowedReceiptFiles = new Set(["src/receipts.mjs", "test/receipts.test.mjs"]);
  const forbidden = stdout.split(/\r?\n/).filter(Boolean).filter((filename) => {
    const normalized = filename.replaceAll("\\", "/").toLowerCase();
    const base = normalized.split("/").at(-1);
    if (normalized.startsWith(".superpowers/sdd/") || normalized.startsWith("runtime/")) return true;
    if (base.endsWith(".log") || base.includes("screenshot")) return true;
    if (base.includes("report") && !allowedReportFiles.has(normalized)) return true;
    if (/^receipt(?:[._-]|$)/i.test(base) && !allowedReceiptFiles.has(normalized)) return true;
    return false;
  });
  assert.deepEqual(forbidden, []);
});

test("labels scenarios as deterministic trace conformance fixtures rather than real Agent E2E", async () => {
  const troubleshooting = await read("references/troubleshooting.md");
  assert.match(troubleshooting, /deterministic trace conformance fixtures/i);
  assert.match(troubleshooting, /不运行真实 Agent/);
  assert.match(troubleshooting, /没有宿主 runner.*真实 Agent E2E.*边界/);
});

test("records the verified WorkBuddy version without promoting CDP beyond experimental", async () => {
  const registry = JSON.parse(await read("registry/software.json"));
  const workbuddy = registry.software.find((entry) => entry.softwareId === "workbuddy");

  assert.equal(workbuddy.supportTier, "experimental");
  assert.deepEqual(workbuddy.verifiedVersions, ["5.2.6"]);
});

test("keeps the version-bound CodeDrobe traework closed loop in case evidence", async () => {
  const caseEvidence = await read("references/case-traework.md");
  const reference = await read("references/traework-provider.md");

  assert.match(caseEvidence, /TRAE SOLO CN `0\.1\.36`/);
  assert.match(reference, /CodeDrobe `0\.6\.1`/);
  assert.match(reference, /provider app id: `traework`/i);
  assert.match(reference, /Windows 11 25H2, build `26200\.8655`/);
  assert.match(reference, /renderer\.restored=true/);
  assert.match(reference, /system title bar/i);
});

test("keeps Agent metadata platform-neutral", async () => {
  const metadata = await read("agents/openai.yaml");
  const parsed = yaml.load(metadata);

  assert.ok(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  assert.deepEqual(Object.keys(parsed), ["interface"]);
  assert.ok(parsed.interface && typeof parsed.interface === "object" && !Array.isArray(parsed.interface));
  assert.equal(parsed.interface.display_name, "Cross-Agent Theme");
  assert.equal(typeof parsed.interface.short_description, "string");
  assert.equal(typeof parsed.interface.default_prompt, "string");
  assert.match(metadata, /\$cross-agent-theme/);
  assert.doesNotMatch(metadata, /reversible WorkBuddy theme/i);
  assert.match(metadata, /目标软件/);
});

test("keeps TRAE and WorkBuddy host entries thin", async () => {
  const request = "使用 cross-agent-theme，把目标软件换成主题库里的樱花玻璃；按 SKILL.md 自主研究、申请必要授权、完整验收和恢复测试，成功后保持主题启用。";
  const capabilities = ["文件读写", "命令执行", "网络研究", "截图/窗口交互", "审批能力"];
  const copiedProtocol = [
    /\bUNDERSTAND\s*->|CAPABILITY_CHECK|THEME_SOURCE|TARGET_DISCOVERY|PROVIDER_RESEARCH|PAINT_STACK|CONTRACT_BUILD|QUALIFY_APPLY|REPEATED_RESTORE|FINAL_APPLY|FINAL_VERIFY|DELIVER_ACTIVE/,
    /^#{1,6}\s*(?:Required state machine|协议状态机|状态机)\s*$|状态机\s*[：:]/im,
    /providerBindings|(?:CodeDrobe[^\n]*Provider|Provider[^\n]*CodeDrobe)|(?:CodeDrobe|Provider)[^\n]*(?:绑定|binding|app id|provider app id)|(?:绑定|binding|app id|provider app id)[^\n]*(?:CodeDrobe|Provider)/i,
  ];
  const copiedExamples = [
    "UNDERSTAND -> CAPABILITY_CHECK -> THEME_SOURCE",
    "## Required state machine",
    "CodeDrobe Provider 绑定：traework",
  ];
  copiedProtocol.forEach((pattern, index) => assert.match(copiedExamples[index], pattern));
  copiedProtocol.forEach((pattern) => assert.doesNotMatch("blocked-before-mutation", pattern));

  const readme = await read("agents/README.md");
  assert.match(readme, /宿主格式和发现目录由宿主决定/);
  assert.match(readme, /不提供一键安装器/);
  assert.match(readme, /定位 `SKILL\.md`/);
  assert.match(readme, /(?:原样传递.*用户请求|用户请求原样传递)/);

  for (const file of ["agents/examples/trae.md", "agents/examples/workbuddy.md"]) {
    const value = await read(file);
    assert.match(value, /cross-agent-theme/);
    assert.match(value, /SKILL\.md/);
    assert.match(value, /最低能力/);
    assert.ok(value.includes(request), `${file} must preserve the copy-ready request verbatim`);
    for (const capability of capabilities) assert.match(value, new RegExp(capability));
    assert.match(value, /blocked-before-mutation/);
    assert.ok(value.split(/\r?\n/).length <= 40, file);
    assert.doesNotMatch(value, /nth-child|app\.asar/);
    for (const pattern of copiedProtocol) assert.doesNotMatch(value, pattern);
    assert.doesNotMatch(value, /已在.*(?:TRAE|WorkBuddy).*验证|官方.*(?:安装|集成)/i);
  }

  const metadata = await read("agents/openai.yaml");
  assert.match(metadata, /SKILL\.md/);
  assert.doesNotMatch(metadata, /一键安装|官方.*(?:TRAE|WorkBuddy)/i);
});

test("ships the license and notice required by the adapted CodeDrobe files", async () => {
  const license = await read("third_party/codedrobe/LICENSE");
  const notice = await read("third_party/codedrobe/NOTICE");
  const notices = await read("THIRD_PARTY_NOTICES.md");

  assert.match(license, /Apache License\s+Version 2\.0/);
  assert.match(notice, /Copyright 2026 anhao and CodeDrobe contributors/);
  assert.match(notices, /third_party\/codedrobe\/LICENSE/);
  assert.match(notices, /third_party\/codedrobe\/NOTICE/);
});

test("documents all canonical themes and limits CC0 to declared preset assets", async () => {
  const source = await read("references/theme-sources.md");
  for (const [id, name] of [
    ["sakura-glass", "樱花玻璃"],
    ["cloud-paper", "云岚纸境"],
    ["amber-study", "琥珀书房"],
    ["celadon-coast", "青瓷海岸"],
    ["forest-tea", "森系茶园"],
    ["midnight-neon", "午夜霓虹"],
    ["moon-ink", "月下墨境"],
    ["nebula-aurora", "星云极光"],
    ["obsidian-gold", "黑曜鎏金"],
    ["deep-sea-glow", "深海微光"],
  ]) {
    assert.match(source, new RegExp(id));
    assert.match(source, new RegExp(name));
  }
  assert.match(source, /六个旧 preset.*仅兼容/);
  assert.match(source, /默认.*重新生成/);
  assert.match(source, /直用.*单独授权/);

  const notices = await read("THIRD_PARTY_NOTICES.md");
  assert.match(notices, /assets\/presets\/\*\/\{hero\.png,texture\.png,preview\.webp\}/);
  assert.match(notices, /license\.json/);
  assert.match(notices, /CC0-1\.0/);
  assert.match(notices, /不能.*代码许可证/);
});
