# 软件主题换肤 Skill 中文仓库首页实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为仓库增加易懂的中文首页、真实主题案例和隐私裁剪后的微信二维码，并同步整理 GitHub 仓库简介及 Draft PR 文案。

**Architecture:** 根目录 `README.md` 只承担用户入口和导航，不复制核心协议；六个案例直接复用 canonical theme pack 的真实 `preview.webp`。微信联系图由独立脚本检测二维码边界、无损裁剪并再次解码验证，原始联系人图片和本机路径永不进入仓库。GitHub 仓库简介和 PR 文案在本地内容、测试和隐私审计全部通过后再更新。

**Tech Stack:** Node.js `>=22.4`、ES modules、Node test runner、Sharp `0.35.3`、jsQR `1.4.0`、Git/GitHub CLI。

## Global Constraints

- 仓库 slug 和 URL 保持 `cross-agent-theme-skill` 不变。
- 首页标题精确使用“软件主题换肤 Skill”。
- README 以中文为主，仅保留必要的技术名词、命令、软件名和文件名。
- 首页展示六套精选案例，同时明确共有十套 canonical themes。
- 原始联系人图片不得复制、提交、记录路径或出现在命令输出中。
- 二维码只允许像素裁剪和 PNG 无损重编码，不使用生成式图像工具重绘。
- 二维码无法重新识别时不得提交公开二维码资产。
- 不修改 `src/providers`、`assets/templates`、`registry/software.json`、现有主题包或目标软件状态。
- GitHub PR 保持 Draft，不自动合并。
- 不执行目标软件 apply、restart、restore 或真实 Agent E2E。

---

### Task 1: 生成并验证隐私裁剪后的微信二维码

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `scripts/build-contact-qr.mjs`
- Create: `assets/contact/wechat-qr.png`
- Create: `test/repository-homepage.test.mjs`

**Interfaces:**
- Consumes: 执行协调器通过环境变量 `CONTACT_QR_SOURCE` 提供的用户授权原图路径；该值不得写入文件或输出。
- Produces: `buildContactQr(inputFilename, outputFilename)`；返回 `{width,height}`，不返回二维码 payload。
- Produces: 可公开的 `assets/contact/wechat-qr.png`，只包含二维码和静区。

- [ ] **Step 1: 安装固定的二维码解码开发依赖**

Run:

```powershell
npm.cmd install --save-dev jsqr@1.4.0
```

Expected: `package.json` 的 `devDependencies.jsqr` 精确为 `1.4.0`，lockfile 更新；不安装其他直接依赖。

- [ ] **Step 2: 写二维码资产失败测试**

创建 `test/repository-homepage.test.mjs`：

```js
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

import jsQR from "jsqr";
import sharp from "sharp";

const root = new URL("../", import.meta.url);
const read = (filename) => readFile(new URL(filename, root), "utf8");

async function decodeQr(filename) {
  const { data, info } = await sharp(fileURLToPath(new URL(filename, root)))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const decoded = jsQR(
    new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    info.width,
    info.height,
    { inversionAttempts: "attemptBoth" },
  );
  return { decoded, info };
}

test("ships a privacy-cropped scannable WeChat QR image", async () => {
  const filename = "assets/contact/wechat-qr.png";
  await access(new URL(filename, root));
  const { decoded, info } = await decodeQr(filename);
  assert.ok(decoded?.binaryData?.length > 0);
  assert.ok(info.width >= 320 && info.width <= 900);
  assert.ok(info.height >= 320 && info.height <= 900);
  assert.ok(Math.abs(info.width - info.height) <= 12);
});
```

- [ ] **Step 3: 运行测试并确认缺少公开资产**

Run:

```powershell
node --test test/repository-homepage.test.mjs
```

Expected: FAIL，错误为 `assets/contact/wechat-qr.png` 不存在。

- [ ] **Step 4: 实现检测、裁剪和二次验证脚本**

创建 `scripts/build-contact-qr.mjs`：

```js
#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import jsQR from "jsqr";
import sharp from "sharp";

const DEFAULT_OUTPUT = resolve("assets/contact/wechat-qr.png");

async function readQr(filename) {
  const { data, info } = await sharp(filename)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const decoded = jsQR(
    new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    info.width,
    info.height,
    { inversionAttempts: "attemptBoth" },
  );
  if (!decoded?.location || !decoded.binaryData?.length) {
    throw new Error("CONTACT_QR_NOT_DETECTED");
  }
  return { decoded, info };
}

function cropBox(location, width, height) {
  const points = [
    location.topLeftCorner,
    location.topRightCorner,
    location.bottomLeftCorner,
    location.bottomRightCorner,
  ];
  const minX = Math.floor(Math.min(...points.map((point) => point.x)));
  const minY = Math.floor(Math.min(...points.map((point) => point.y)));
  const maxX = Math.ceil(Math.max(...points.map((point) => point.x)));
  const maxY = Math.ceil(Math.max(...points.map((point) => point.y)));
  const side = Math.max(maxX - minX, maxY - minY);
  const quiet = Math.max(20, Math.ceil(side * 0.045));
  const left = Math.max(0, minX - quiet);
  const top = Math.max(0, minY - quiet);
  const right = Math.min(width, maxX + quiet);
  const bottom = Math.min(height, maxY + quiet);
  return { left, top, width: right - left, height: bottom - top };
}

export async function buildContactQr(inputFilename, outputFilename = DEFAULT_OUTPUT) {
  const source = resolve(inputFilename);
  const destination = resolve(outputFilename);
  const first = await readQr(source);
  const box = cropBox(first.decoded.location, first.info.width, first.info.height);
  const temporary = `${destination}.${randomUUID()}.tmp.png`;
  await mkdir(dirname(destination), { recursive: true });
  try {
    await sharp(source)
      .extract(box)
      .png({ compressionLevel: 9, palette: false })
      .toFile(temporary);
    const second = await readQr(temporary);
    assertSamePayload(first.decoded.binaryData, second.decoded.binaryData);
    if (Math.abs(second.info.width - second.info.height) > 12) {
      throw new Error("CONTACT_QR_CROP_NOT_SQUARE");
    }
    await rename(temporary, destination);
    return { width: second.info.width, height: second.info.height };
  } finally {
    await rm(temporary, { force: true });
  }
}

function assertSamePayload(first, second) {
  if (first.length !== second.length || first.some((value, index) => value !== second[index])) {
    throw new Error("CONTACT_QR_PAYLOAD_CHANGED");
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      output: { type: "string", default: DEFAULT_OUTPUT },
    },
  });
  if (!values.input) throw new Error("CONTACT_QR_INPUT_REQUIRED");
  const result = await buildContactQr(values.input, values.output);
  process.stdout.write(`${JSON.stringify({ ok: true, output: "assets/contact/wechat-qr.png", ...result })}\n`);
}
```

- [ ] **Step 5: 从环境私密输入生成公开资产**

执行协调器先在当前 PowerShell 进程中设置 `CONTACT_QR_SOURCE`，值来自会话中用户明确提供的原图；不得回显该变量。

Run:

```powershell
node scripts/build-contact-qr.mjs --input "$env:CONTACT_QR_SOURCE"
```

Expected: 输出只包含 `ok`、仓库相对输出路径和尺寸，不包含二维码 payload、原图路径、姓名或地区。

- [ ] **Step 6: 运行二维码测试**

Run:

```powershell
node --test test/repository-homepage.test.mjs
```

Expected: PASS，1 test，0 fail；图片可解码且尺寸近似正方形。

- [ ] **Step 7: 审计生成资产并提交**

Run:

```powershell
git diff --check
git status --short
git add package.json package-lock.json scripts/build-contact-qr.mjs assets/contact/wechat-qr.png test/repository-homepage.test.mjs
git commit -m "feat: add privacy-cropped contact QR"
```

Expected: 提交中不包含原始联系人图片、原图文件名或本机绝对路径。

### Task 2: 创建中文产品说明型 README

**Files:**
- Create: `README.md`
- Modify: `test/repository-homepage.test.mjs`

**Interfaces:**
- Consumes: 六个现有 canonical `preview.webp` 和 Task 1 的 `assets/contact/wechat-qr.png`。
- Produces: GitHub 根目录首页 `README.md`。

- [ ] **Step 1: 写 README 内容合同失败测试**

在 `test/repository-homepage.test.mjs` 追加：

```js
test("publishes a concise Chinese product-first repository homepage", async () => {
  const readme = await read("README.md");
  assert.match(readme, /^# 软件主题换肤 Skill$/m);
  for (const heading of [
    "快速开始", "精选主题案例", "它能做什么", "工作流程", "支持范围与安全边界",
    "文档入口", "联系与反馈",
  ]) assert.match(readme, new RegExp(`^## ${heading}$`, "m"));

  const themes = [
    ["sakura-glass", "樱花玻璃"],
    ["cloud-paper", "云岚纸境"],
    ["amber-study", "琥珀书房"],
    ["midnight-neon", "午夜霓虹"],
    ["nebula-aurora", "星云极光"],
    ["obsidian-gold", "黑曜鎏金"],
  ];
  for (const [id, name] of themes) {
    assert.match(readme, new RegExp(name));
    assert.match(readme, new RegExp(`assets/presets/${id}/preview\\.webp`));
    await access(new URL(`assets/presets/${id}/preview.webp`, root));
  }

  assert.match(readme, /10 套/);
  assert.match(readme, /使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃，并完成验收。/);
  assert.match(readme, /https:\/\/github\.com\/woshiwys07/);
  assert.match(readme, /https:\/\/github\.com\/woshiwys07\/cross-agent-theme-skill\/issues/);
  assert.match(readme, /assets\/contact\/wechat-qr\.png/);
  assert.doesNotMatch(readme, /[A-Z]:[\\/]|(?:file|vscode):\/\//i);
});
```

- [ ] **Step 2: 运行测试并确认缺少 README**

Run:

```powershell
node --test test/repository-homepage.test.mjs --test-name-pattern="Chinese product-first"
```

Expected: FAIL，错误为 `README.md` 不存在。

- [ ] **Step 3: 创建完整中文 README**

创建 `README.md`，正文精确采用以下结构和主要文案；允许只调整 Markdown 空行，不改变标题、主题名称、链接或安全含义：

````markdown
# 软件主题换肤 Skill

让 AI Agent 按安全流程，为 WorkBuddy、TRAE 等软件研究、生成、应用、验收和恢复主题。

> 中文教程 · 10 套 CC0 主题 · 支持参考图生成 · 完整恢复门禁

## 快速开始

把仓库放到你的 Agent 能发现 `SKILL.md` 的位置，然后直接发送：

```text
使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃，并完成验收。
```

也可以提供一张参考图。参考原图默认只用于取色和视觉方向，Skill 会要求生成独立的最终主题资产，不会把原图直接打进主题包。

不同 Agent 的 Skill 发现目录和能力不同，本仓库不声称存在统一安装路径。宿主至少需要文件读写、命令执行、网络研究、截图或窗口交互及审批能力。

## 精选主题案例

以下图片是主题视觉预览，不是目标软件的真实实机验收截图。

<table>
  <tr>
    <td align="center"><a href="assets/presets/sakura-glass"><img src="assets/presets/sakura-glass/preview.webp" width="300" alt="樱花玻璃主题预览"><br><strong>樱花玻璃</strong></a></td>
    <td align="center"><a href="assets/presets/cloud-paper"><img src="assets/presets/cloud-paper/preview.webp" width="300" alt="云岚纸境主题预览"><br><strong>云岚纸境</strong></a></td>
    <td align="center"><a href="assets/presets/amber-study"><img src="assets/presets/amber-study/preview.webp" width="300" alt="琥珀书房主题预览"><br><strong>琥珀书房</strong></a></td>
  </tr>
  <tr>
    <td align="center"><a href="assets/presets/midnight-neon"><img src="assets/presets/midnight-neon/preview.webp" width="300" alt="午夜霓虹主题预览"><br><strong>午夜霓虹</strong></a></td>
    <td align="center"><a href="assets/presets/nebula-aurora"><img src="assets/presets/nebula-aurora/preview.webp" width="300" alt="星云极光主题预览"><br><strong>星云极光</strong></a></td>
    <td align="center"><a href="assets/presets/obsidian-gold"><img src="assets/presets/obsidian-gold/preview.webp" width="300" alt="黑曜鎏金主题预览"><br><strong>黑曜鎏金</strong></a></td>
  </tr>
</table>

[查看全部 10 套主题](assets/presets) · [查看主题注册表](registry/themes.json)

## 它能做什么

- 从本地主题库选择一套完整 ThemeBrief。
- 根据参考图生成新的安全主题资产。
- 为每个软件单独研究 DOM、控件、paint stack 和稳定 Provider。
- 在用户授权后执行资格应用、页面验证、交互验证和对比度检查。
- 验证恢复和幂等恢复，最终只交付明确终态。

## 工作流程

1. 选择主题库预设，或提供文字描述、参考图。
2. 研究目标软件、精确版本、官方入口和成熟 Provider。
3. 映射 paint stack，建立 11 个结构表面和 9 个页面的 Coverage Contract。
4. 经用户授权后进行最多三轮资格应用；每轮失败必须先恢复。
5. 资格通过后恢复两次，再最终应用并完成完整验收。

最终结果只能是：`passed-and-active`、`restored-after-failure` 或 `blocked-before-mutation`。

## 支持范围与安全边界

- ThemeBrief 可以跨软件复用，DOM 和控件映射必须按软件单独适配。
- 优先复用成熟 Provider；没有可靠入口时保持 `research-required`。
- 不创建万能注入器，不修改封闭 Shadow DOM、Canvas 或原生界面的不可控部分。
- 内容区完整覆盖不等于 Windows 原生标题栏等系统区域全部换肤。
- `renderer.restored=false`、恢复异常或证据缺失都会立即停止，不能宣称成功。
- 本仓库的 trace fixtures 用于协议一致性测试，不代表其他 Agent 的真实端到端运行结果。

## 文档入口

- [Skill 入口](SKILL.md)
- [自主执行流程](references/autonomous-workflow.md)
- [主题来源与参考图](references/theme-sources.md)
- [paint stack 与 Coverage Contract](references/paint-stack.md)
- [完整验证矩阵](references/verification.md)
- [安全与授权](references/safety.md)
- [故障排查](references/troubleshooting.md)

主题视觉资产按各主题目录中的 `license.json` 以 CC0-1.0 提供；代码和第三方改编说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 联系与反馈

- GitHub：[woshiwys07](https://github.com/woshiwys07)
- 问题与建议：[GitHub Issues](https://github.com/woshiwys07/cross-agent-theme-skill/issues)
- 微信：扫描下方公开二维码

<p align="center">
  <img src="assets/contact/wechat-qr.png" width="280" alt="微信联系二维码">
</p>
````

- [ ] **Step 4: 运行 README 和二维码测试**

Run:

```powershell
node --test test/repository-homepage.test.mjs
```

Expected: PASS，2 tests，0 fail。

- [ ] **Step 5: 运行首页路径和隐私审计**

Run:

```powershell
node -e "const fs=require('fs'); const s=fs.readFileSync('README.md','utf8'); if(/[A-Z]:[\\\\/]|(?:file|vscode):\\/\\//i.test(s)) process.exit(1)"
git ls-files | rg -i "contact.*source|screenshot|runtime/"
```

Expected: 第一条 exit `0`；第二条零命中，`rg` 的 exit `1` 代表通过。

- [ ] **Step 6: 提交中文首页**

Run:

```powershell
git add README.md test/repository-homepage.test.mjs
git diff --cached --check
git commit -m "docs: add Chinese repository homepage"
```

Expected: 只提交 README 和首页合同测试的本任务修改。

### Task 3: 完整验证并更新 GitHub 展示

**Files:**
- No tracked file changes expected
- Local ignored temporary file: `.superpowers/sdd/chinese-pr-body.md`

**Interfaces:**
- Consumes: Task 1 和 Task 2 的已提交内容。
- Produces: 更新后的远端分支、中文仓库简介、中文 Draft PR 标题和正文。

- [ ] **Step 1: 执行全量自动化验证**

Run:

```powershell
npm.cmd run check
```

Expected: exit `0`，0 fail；只允许现有两个 Windows symlink 权限相关 skip。

- [ ] **Step 2: 验证主题、合同和保护路径**

Run:

```powershell
node scripts/theme.mjs presets --json
node scripts/theme.mjs validate-contract --contract acceptance-report --input test/fixtures/contracts/valid-contracts.json --json
git diff --name-only 0296c18..HEAD -- src/providers assets/templates registry/software.json
git diff --check
git status -sb
```

Expected: presets 恰好 10 套；合同 `valid:true`；保护路径无输出；工作区干净且仅领先远端预期提交。

- [ ] **Step 3: 验证公开首页和二维码最终形态**

Run:

```powershell
node --test test/repository-homepage.test.mjs
git ls-files | rg -i "contact.*source|runtime/|screenshot"
```

Expected: 首页测试 2/2；隐私扫描零命中，`rg` exit `1` 代表通过。

- [ ] **Step 4: 推送当前分支**

Run:

```powershell
git push origin agent/protocol-driven-theme-skill-implementation
```

Expected: 远端分支更新到本地 HEAD；Draft PR #2 自动包含 README、二维码和测试提交。

- [ ] **Step 5: 更新仓库简介**

Run:

```powershell
gh repo edit woshiwys07/cross-agent-theme-skill --description "让 AI Agent 安全地为 WorkBuddy、TRAE 等软件生成、应用、验收和恢复主题。"
gh repo view woshiwys07/cross-agent-theme-skill --json description
```

Expected: description 精确等于确认后的中文文案。

- [ ] **Step 6: 写入中文 Draft PR 正文临时文件**

使用 `apply_patch` 创建已被忽略的 `.superpowers/sdd/chinese-pr-body.md`：

````markdown
## 这次更新了什么

- 把 cross-agent-theme 整理成其他 AI Agent 可以按步骤执行的软件主题换肤 Skill。
- 增加五类合同、协议 Trace、完整验收报告、隐私证据清理和十个一致性场景。
- 增加十套可本地使用的 CC0 主题，每套包含 hero、texture 和 preview。
- 增加 TRAE、WorkBuddy 的薄入口示例，并保留每个软件独立适配 DOM、控件和 paint stack 的原则。
- 增加中文仓库首页、六个真实主题案例和公开联系入口。

## 为什么要更新

原来的仓库更像工程资料集合，普通用户难以快速理解如何使用。现在首页先说明“它是什么、怎么开始、有哪些主题”，复杂协议放在正式文档中，避免用户一打开页面就面对大量内部术语。

## 普通用户怎么使用

把仓库放到 Agent 能发现 `SKILL.md` 的位置，然后直接发送：

```text
使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃，并完成验收。
```

也可以提供参考图。参考原图默认不会直接打包，必须生成独立的最终主题资产。

## 验证结果

- 全量 Node.js 测试通过，0 fail；仅保留当前 Windows 环境不支持文件 symlink 的既有 skip。
- 五类合同、十套主题、十个 deterministic trace conformance fixtures 通过。
- 三十个主题图像资产的 SHA-256 和确定性派生通过。
- README 主题图片、链接、中文栏目和二维码识别通过。
- Provider、模板和软件 Registry 的稳定路径未被本次首页整理修改。

## 已知边界

- 本次没有执行目标软件 apply、restart、restore 或真实 Agent E2E。
- 主题预览图是视觉案例，不冒充真实软件验收截图。
- 内容区换肤不等于 Windows 原生标题栏等系统区域全部换肤。
- PR 保持 Draft，确认后再合并。
````

- [ ] **Step 7: 更新 Draft PR 标题和正文**

Run:

```powershell
gh pr edit 2 --title "软件主题换肤 Skill：跨 Agent 主题协议与 10 套主题" --body-file ".superpowers/sdd/chinese-pr-body.md"
gh pr view 2 --json title,body,isDraft,state,url
```

Expected: 标题精确匹配；正文为中文五段结构；`isDraft:true`、`state:OPEN`。

- [ ] **Step 8: 输出交付摘要**

摘要必须包含：README 链接、六个精选案例、全部十套主题入口、微信二维码已做隐私裁剪且可识别、仓库简介、Draft PR URL、测试结果、两个环境 skip，以及未执行真实软件修改。
