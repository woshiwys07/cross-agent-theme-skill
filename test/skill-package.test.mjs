import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (filename) => readFile(new URL(`../${filename}`, import.meta.url), "utf8");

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

test("documents the complete reversible workflow and continuation path", async () => {
  const skill = await read("SKILL.md");

  for (const command of ["discover", "prepare", "inspect", "apply", "verify", "restore"]) {
    assert.match(skill, new RegExp(`theme\\.mjs ${command}`));
  }
  assert.match(skill, /enable\.cmd/);
  assert.match(skill, /restore\.cmd/);
  assert.match(skill, /references\/continuation\.md/);
  assert.match(skill, /save unsent drafts/i);
});

test("provides copy-ready prompts for adding themes and target software", async () => {
  const continuation = await read("references/continuation.md");

  assert.match(continuation, /继续增加一个内置主题/);
  assert.match(continuation, /继续支持一个新的目标软件/);
  assert.match(continuation, /不要修改现有 WorkBuddy 稳定路径/);
  assert.match(continuation, /apply.*verify.*restore/is);
});

test("keeps public source separate from local runtime evidence", async () => {
  const ignore = await read(".gitignore");

  assert.match(ignore, /^node_modules\/$/m);
  assert.match(ignore, /^runtime\/$/m);
  assert.match(ignore, /^assets\/generated\/$/m);
  assert.match(ignore, /^\*_REPORT\.md$/m);
});

test("records the verified WorkBuddy version without promoting CDP beyond experimental", async () => {
  const registry = JSON.parse(await read("registry/software.json"));
  const workbuddy = registry.software.find((entry) => entry.softwareId === "workbuddy");

  assert.equal(workbuddy.supportTier, "experimental");
  assert.deepEqual(workbuddy.verifiedVersions, ["5.2.6"]);
});

test("documents the version-bound CodeDrobe traework closed loop", async () => {
  const skill = await read("SKILL.md");
  const reference = await read("references/traework-provider.md");

  assert.match(skill, /references\/traework-provider\.md/);
  assert.match(skill, /TRAE SOLO CN `0\.1\.36`/);
  assert.match(reference, /CodeDrobe `0\.6\.1`/);
  assert.match(reference, /provider app id: `traework`/i);
  assert.match(reference, /Windows 11 25H2, build `26200\.8655`/);
  assert.match(reference, /renderer\.restored=true/);
  assert.match(reference, /system title bar/i);
});

test("keeps Agent metadata platform-neutral", async () => {
  const metadata = await read("agents/openai.yaml");

  assert.match(metadata, /\$cross-agent-theme/);
  assert.doesNotMatch(metadata, /reversible WorkBuddy theme/i);
  assert.match(metadata, /target software/i);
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
