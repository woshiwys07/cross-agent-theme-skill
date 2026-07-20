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
