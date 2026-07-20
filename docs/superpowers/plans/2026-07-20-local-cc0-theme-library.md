# Local CC0 Theme Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 发布十套完整、本地、可版本化的 Theme Pack，并用 GPT Image 2 为每套生成一张独立 hero。

**Architecture:** `registry/themes.json` 只保存主题索引和别名，每个规范主题目录内的 `theme.json` 是 ThemeBrief。`src/theme-library.mjs` 负责发现和加载规范主题；旧的六个扁平 JSON 继续作为隐藏兼容入口。GPT Image 2 只生成十张 hero，本地 `sharp` 脚本从 hero 确定性生成低干扰 texture、无文字 preview、CC0 许可证和 SHA-256 清单。

**Tech Stack:** Node.js `>=22.4`、ES modules、Node test runner、`sharp@0.35.3`、GPT Image 2 host-native image tool、CC0 1.0 Universal。

## Global Constraints

- 必须先完成 `2026-07-20-protocol-core-contracts.md`。
- 公开主题资产统一采用 SPDX `CC0-1.0`；不修改或推断根代码许可证。
- 十套主题固定为五套浅色、五套深色，禁止增加第十一套。
- hero、texture、preview 均不得包含文字、Logo、品牌、人物或真实用户内容。
- hero 背景主体避开中部和右下输入区，为正文与 composer 保留低干扰安全区。
- 普通正文与次要正文均达到 `4.5:1`；控件、图标和焦点达到 `3:1`。
- 保留 `sakura.json`、`aurora.json`、`cyber.json`、`galaxy.json`、`neon.json`、`summer.json` 的加载兼容性，但不把它们计入十套规范主题。
- 不修改 WorkBuddy、TRAE 模板、Provider 或软件 Registry。

---

### Task 1: 建立规范主题 Registry 和兼容加载器

**Files:**
- Create: `registry/themes.json`
- Create: `src/theme-library.mjs`
- Modify: `src/theme-brief.mjs`
- Create: `test/theme-library.test.mjs`
- Modify: `test/theme-brief.test.mjs`

**Interfaces:**
- Consumes: `assertContract("theme-brief", value)` 和现有扁平预设。
- Produces: `loadThemeRegistry()`、`listThemePacks()`、`loadThemePack(query)`；`listPresets()` 返回十个规范 id，`loadPreset("sakura")` 仍加载旧预设。

- [ ] **Step 1: 写 Registry 与兼容性失败测试**

创建 `test/theme-library.test.mjs`：

```js
import assert from "node:assert/strict";
import test from "node:test";

import { listThemePacks, loadThemePack } from "../src/theme-library.mjs";

const ids = [
  "amber-study", "celadon-coast", "cloud-paper", "deep-sea-glow", "forest-tea",
  "midnight-neon", "moon-ink", "nebula-aurora", "obsidian-gold", "sakura-glass",
];

test("lists exactly ten canonical theme packs", async () => {
  assert.deepEqual(await listThemePacks(), ids);
});

test("resolves Chinese names and validates ThemeBrief", async () => {
  const theme = await loadThemePack("樱花玻璃");
  assert.equal(theme.id, "sakura-glass");
  assert.equal(theme.license.spdx, "CC0-1.0");
  assert.equal(theme.assets.hero, "hero.png");
});

test("does not resolve hidden legacy ids as canonical packs", async () => {
  await assert.rejects(() => loadThemePack("sakura"), (error) => error.code === "THEME_PACK_NOT_FOUND");
});
```

在 `test/theme-brief.test.mjs` 把旧的六项列表断言改为上述十项，并增加：

```js
test("keeps legacy flat presets loadable by explicit id", async () => {
  const legacy = await loadPreset("sakura");
  assert.equal(legacy.id, "sakura");
  assert.equal(legacy.displayName, "樱花");
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/theme-library.test.mjs test/theme-brief.test.mjs`

Expected: FAIL，缺少 `src/theme-library.mjs`。

- [ ] **Step 3: 创建精确的主题索引**

创建 `registry/themes.json`：

```json
{
  "schemaVersion": 1,
  "themes": [
    {"id":"amber-study","displayName":"琥珀书房","aliases":["amber study","琥珀","书房"],"directory":"assets/presets/amber-study"},
    {"id":"celadon-coast","displayName":"青瓷海岸","aliases":["celadon coast","青瓷","海岸"],"directory":"assets/presets/celadon-coast"},
    {"id":"cloud-paper","displayName":"云岚纸境","aliases":["cloud paper","云岚","纸境"],"directory":"assets/presets/cloud-paper"},
    {"id":"deep-sea-glow","displayName":"深海微光","aliases":["deep sea glow","深海","微光"],"directory":"assets/presets/deep-sea-glow"},
    {"id":"forest-tea","displayName":"森系茶园","aliases":["forest tea","森系","茶园"],"directory":"assets/presets/forest-tea"},
    {"id":"midnight-neon","displayName":"午夜霓虹","aliases":["midnight neon","午夜","霓虹"],"directory":"assets/presets/midnight-neon"},
    {"id":"moon-ink","displayName":"月下墨境","aliases":["moon ink","月下","墨境"],"directory":"assets/presets/moon-ink"},
    {"id":"nebula-aurora","displayName":"星云极光","aliases":["nebula aurora","星云","极光"],"directory":"assets/presets/nebula-aurora"},
    {"id":"obsidian-gold","displayName":"黑曜鎏金","aliases":["obsidian gold","黑曜","鎏金"],"directory":"assets/presets/obsidian-gold"},
    {"id":"sakura-glass","displayName":"樱花玻璃","aliases":["sakura glass","樱花玻璃","玻璃樱花"],"directory":"assets/presets/sakura-glass"}
  ]
}
```

- [ ] **Step 4: 实现规范加载器**

创建 `src/theme-library.mjs`：

```js
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { assertContract } from "./contracts.mjs";
import { ThemeSkillError } from "./errors.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REGISTRY = new URL("../registry/themes.json", import.meta.url);

const normalize = (value) => String(value).trim().toLocaleLowerCase();

export async function loadThemeRegistry() {
  const value = JSON.parse(await readFile(REGISTRY, "utf8"));
  if (value?.schemaVersion !== 1 || !Array.isArray(value.themes) || value.themes.length !== 10) {
    throw new ThemeSkillError("THEME_REGISTRY_INVALID", "Theme Registry 必须包含十套 schemaVersion 1 主题。");
  }
  return value;
}

export async function listThemePacks() {
  const registry = await loadThemeRegistry();
  return registry.themes.map((theme) => theme.id).sort();
}

export async function loadThemePack(query) {
  const registry = await loadThemeRegistry();
  const wanted = normalize(query);
  const entry = registry.themes.find((theme) =>
    [theme.id, theme.displayName, ...theme.aliases].some((alias) => normalize(alias) === wanted),
  );
  if (!entry) {
    throw new ThemeSkillError("THEME_PACK_NOT_FOUND", `本地主题库没有“${query}”。`, {
      available: registry.themes.map((theme) => theme.id),
    });
  }
  const filename = resolve(ROOT, entry.directory, "theme.json");
  return assertContract("theme-brief", JSON.parse(await readFile(filename, "utf8")));
}
```

- [ ] **Step 5: 让 ThemeBrief 优先读取规范库并保留旧入口**

在 `src/theme-brief.mjs` 导入 `listThemePacks`、`loadThemePack`。`listPresets()` 直接返回 `listThemePacks()`；`loadPreset(id)` 先尝试规范库，只有 `THEME_PACK_NOT_FOUND` 时才按原路径读取同名扁平 JSON。描述匹配先遍历规范主题的名称和关键词，再遍历旧扁平预设；不要让旧预设出现在 `presets` 列表中。

最小兼容分支必须精确保留：

```js
try {
  return await loadThemePack(id);
} catch (error) {
  if (error.code !== "THEME_PACK_NOT_FOUND") throw error;
  return loadLegacyPreset(id);
}
```

- [ ] **Step 6: 先创建十个最小 `theme.json` 使加载测试可运行**

按 Task 2 的精确调色板创建十个目录和 `theme.json`；此时 asset 文件可以尚未存在，但路径必须固定为 `hero.png`、`texture.png`、`preview.webp`。

- [ ] **Step 7: 运行目标测试**

Run: `node --test test/theme-library.test.mjs test/theme-brief.test.mjs`

Expected: PASS，且 `loadPreset("sakura")` 仍返回旧 id `sakura`。

- [ ] **Step 8: 提交 Registry 和加载器**

```bash
git add registry/themes.json src/theme-library.mjs src/theme-brief.mjs assets/presets test/theme-library.test.mjs test/theme-brief.test.mjs
git commit -m "feat: add canonical local theme registry"
```

### Task 2: 创建十套精确 ThemeBrief

**Files:**
- Create/Modify: `assets/presets/amber-study/theme.json`
- Create/Modify: `assets/presets/celadon-coast/theme.json`
- Create/Modify: `assets/presets/cloud-paper/theme.json`
- Create/Modify: `assets/presets/deep-sea-glow/theme.json`
- Create/Modify: `assets/presets/forest-tea/theme.json`
- Create/Modify: `assets/presets/midnight-neon/theme.json`
- Create/Modify: `assets/presets/moon-ink/theme.json`
- Create/Modify: `assets/presets/nebula-aurora/theme.json`
- Create/Modify: `assets/presets/obsidian-gold/theme.json`
- Create/Modify: `assets/presets/sakura-glass/theme.json`
- Modify: `src/theme-brief.mjs`
- Modify: `test/theme-library.test.mjs`
- Modify: `test/theme-brief.test.mjs`

**Interfaces:**
- Consumes: ThemeBrief 合同。
- Produces: 十套颜色、材质和资产路径均完整的 ThemeBrief。

- [ ] **Step 1: 写主题数量、明暗和对比度失败测试**

在 `test/theme-library.test.mjs` 增加 WCAG 相对亮度函数，并测试：

```js
test("ships five light and five dark accessible theme briefs", async () => {
  const themes = await Promise.all((await listThemePacks()).map(loadThemePack));
  assert.equal(themes.filter((theme) => theme.mode === "light").length, 5);
  assert.equal(themes.filter((theme) => theme.mode === "dark").length, 5);
  for (const theme of themes) {
    assert.ok(contrastRatio(theme.colors.text, theme.colors.surface) >= 4.5, theme.id);
    assert.ok(contrastRatio(theme.colors.muted, theme.colors.surface) >= 4.5, theme.id);
    assert.ok(contrastRatio(theme.colors.accent, theme.colors.surface) >= 3, theme.id);
    assert.equal(theme.license.spdx, "CC0-1.0");
  }
});

```

在 `test/theme-brief.test.mjs` 从 `src/contracts.mjs` 导入 `validateContract`，并增加独立的三来源测试：

```js
test("normalizes preset description and image sources into complete ThemeBrief contracts", async () => {
  const image = join(tmpdir(), `complete-theme-${randomUUID()}.png`);
  try {
    await sharp({create:{width:8,height:8,channels:3,background:"#E56B9F"}}).png().toFile(image);
    const values = [
      await createThemeBrief({preset:"sakura-glass"}),
      await createThemeBrief({description:"我想要云岚纸境"}),
      await createThemeBrief({imagePath:image,description:"参考图主题"}),
    ];
    for (const value of values) assert.equal(validateContract("theme-brief",value).valid,true);
    assert.equal(values[2].source.regenerationRequired,true);
    assert.equal(values[2].license.redistribution,false);
  } finally {
    await rm(image,{force:true});
  }
});
```

- [ ] **Step 2: 运行测试并确认未完整通过**

Run: `node --test test/theme-library.test.mjs --test-name-pattern="accessible"`

Expected: FAIL，最小 ThemeBrief 尚未包含全部精确字段或对比度结果。

- [ ] **Step 3: 写入固定设计系统**

十个 `theme.json` 共用以下字段：

```json
{
  "schemaVersion": 1,
  "version": "1.0.0",
  "appearance": {"fontFamily":"system-ui","radius":16,"surfaceOpacity":0.86,"blur":18,"motion":"reduced-safe"},
  "assets": {"hero":"hero.png","texture":"texture.png","preview":"preview.webp"},
  "source": {"type":"preset","generator":"GPT Image 2"},
  "license": {"spdx":"CC0-1.0","redistribution":true}
}
```

每个 `theme.json` 还写入 `keywords`，其值严格为 `[id, displayName, ...registryEntry.aliases]`。例如 `sakura-glass` 为 `["sakura-glass","樱花玻璃","sakura glass","樱花玻璃","玻璃樱花"]`；保留重复项不会影响匹配，但实现时可以用 `Set` 去重。这样现有 `presetFromDescription()` 仍可使用 `preset.keywords`，不需要增加另一套描述解析器。

各主题使用下表的精确差异字段；`contrast` 数值来自实际计算，不允许手工写成阈值：

| id | 名称 | mode | background | surface | surfaceStrong | sidebar | text | muted | accent | accentSoft | border | shadow |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sakura-glass | 樱花玻璃 | light | `#FFF8FA` | `#FFFDFE` | `#FFFFFF` | `#F9EAF0` | `#35272D` | `#745D67` | `#C14773` | `#F5D7E2` | `#E4B5C6` | `#4B263226` |
| cloud-paper | 云岚纸境 | light | `#F5F7F8` | `#FFFFFF` | `#FFFFFF` | `#E8EEF1` | `#23323A` | `#5E6E76` | `#337B8F` | `#D7EDF2` | `#83A8B2` | `#1E344024` |
| amber-study | 琥珀书房 | light | `#FBF5E9` | `#FFFDF8` | `#FFFFFF` | `#F1E3C8` | `#3A2A1C` | `#6E5A46` | `#9B5B20` | `#F4D9AE` | `#B88955` | `#452C1626` |
| celadon-coast | 青瓷海岸 | light | `#F1F8F6` | `#FFFFFF` | `#FFFFFF` | `#DCEEE9` | `#183A36` | `#526C68` | `#157567` | `#CDEBE4` | `#6F9E95` | `#183D3624` |
| forest-tea | 森系茶园 | light | `#F3F7F0` | `#FBFDF9` | `#FFFFFF` | `#E1EAD9` | `#263528` | `#5D6B5E` | `#4B762F` | `#D9E8C9` | `#819777` | `#24351F24` |
| midnight-neon | 午夜霓虹 | dark | `#090B16` | `#111529` | `#171B33` | `#0D1020` | `#F4F7FF` | `#9FA9C8` | `#35F2D0` | `#153F48` | `#7048E8` | `#00000066` |
| moon-ink | 月下墨境 | dark | `#0E1218` | `#171E26` | `#202A34` | `#111820` | `#EDF2F4` | `#A5B0B7` | `#70A7B8` | `#203A43` | `#587985` | `#00000070` |
| nebula-aurora | 星云极光 | dark | `#0B1020` | `#151C33` | `#1D2842` | `#10162A` | `#F0F4FF` | `#AAB4D2` | `#67D5B5` | `#214A48` | `#7668C7` | `#00000070` |
| obsidian-gold | 黑曜鎏金 | dark | `#0F0D0A` | `#1B1711` | `#272117` | `#15110D` | `#F5EBD7` | `#B9AA90` | `#D2A64C` | `#49391B` | `#8A713A` | `#00000073` |
| deep-sea-glow | 深海微光 | dark | `#06141B` | `#0D222B` | `#12313B` | `#081A22` | `#E9F8FA` | `#9DB8BD` | `#43C6C8` | `#17494D` | `#357D86` | `#00000070` |

每套 `contrast` 使用下表实测值，`control` 和 `focus` 都以 accent 对 surface 计算：

| id | text | muted | control | focus |
|---|---:|---:|---:|---:|
| sakura-glass | 14.01 | 5.92 | 4.69 | 4.69 |
| cloud-paper | 13.22 | 5.29 | 4.80 | 4.80 |
| amber-study | 13.52 | 6.43 | 5.28 | 5.28 |
| celadon-coast | 12.37 | 5.67 | 5.57 | 5.57 |
| forest-tea | 12.65 | 5.50 | 5.22 | 5.22 |
| midnight-neon | 16.85 | 7.72 | 12.69 | 12.69 |
| moon-ink | 14.88 | 7.59 | 6.33 | 6.33 |
| nebula-aurora | 15.32 | 8.16 | 9.44 | 9.44 |
| obsidian-gold | 15.07 | 7.83 | 7.90 | 7.90 |
| deep-sea-glow | 15.05 | 7.83 | 7.92 | 7.92 |

- [ ] **Step 4: 让三种来源输出完整 ThemeBrief**

在 `src/theme-brief.mjs` 增加并使用以下补全函数；现有图片调色板算法和旧预设文件不改：

```js
const DEFAULT_APPEARANCE = Object.freeze({
  fontFamily: "system-ui", radius: 16, surfaceOpacity: 0.86, blur: 18,
  motion: "reduced-safe",
});

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex.match(/[0-9a-f]{2}/gi)
      .map((value) => Number.parseInt(value, 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return Number(((Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)).toFixed(2));
}

function completeBrief(value) {
  const control = contrastRatio(value.colors.accent, value.colors.surface);
  return {
    schemaVersion: 1,
    id: value.id,
    displayName: value.displayName,
    description: value.description ?? "",
    version: value.version ?? "1.0.0",
    mode: value.mode,
    keywords: value.keywords ?? [],
    colors: { ...value.colors },
    appearance: value.appearance ?? { ...DEFAULT_APPEARANCE },
    assets: value.assets ?? { hero: null, texture: null, preview: null },
    contrast: value.contrast ?? {
      text: contrastRatio(value.colors.text, value.colors.surface),
      muted: contrastRatio(value.colors.muted, value.colors.surface),
      control,
      focus: control,
    },
    source: value.source,
    license: value.license ?? { spdx: "NOASSERTION", redistribution: false },
  };
}
```

预设和描述分支把选中的规范或旧预设传给 `completeBrief()`。图片分支继续使用本地 palette，但传入：

```js
source: { type: "image", imagePath, palette, regenerationRequired: true },
license: { spdx: "NOASSERTION", redistribution: false },
assets: { hero: null, texture: null, preview: null },
```

`regenerationRequired: true` 表示 Agent 必须按 `references/theme-sources.md` 重新生成安全 hero；它不是允许 CLI 直接发布用户原图。规范预设保留 `CC0-1.0`，旧预设保持 `NOASSERTION` 和 `redistribution: false`。

- [ ] **Step 5: 运行对比度与三来源合同测试**

Run: `node --test test/theme-library.test.mjs test/theme-brief.test.mjs`

Expected: PASS；三种来源均通过 ThemeBrief 合同；实测 text 最低 `12.37:1`、muted 最低 `5.29:1`、accent 最低 `4.69:1`。

- [ ] **Step 6: 提交 ThemeBrief**

```bash
git add assets/presets src/theme-brief.mjs test/theme-library.test.mjs test/theme-brief.test.mjs
git commit -m "feat: define ten accessible theme briefs"
```

### Task 3: 固化十个 GPT Image 2 生成提示词

**Files:**
- Create: `assets/prompts/amber-study-hero.md`
- Create: `assets/prompts/celadon-coast-hero.md`
- Create: `assets/prompts/cloud-paper-hero.md`
- Create: `assets/prompts/deep-sea-glow-hero.md`
- Create: `assets/prompts/forest-tea-hero.md`
- Create: `assets/prompts/midnight-neon-hero.md`
- Create: `assets/prompts/moon-ink-hero.md`
- Create: `assets/prompts/nebula-aurora-hero.md`
- Create: `assets/prompts/obsidian-gold-hero.md`
- Create: `assets/prompts/sakura-glass-hero.md`
- Create: `test/theme-prompts.test.mjs`

**Interfaces:**
- Consumes: 十套 ThemeBrief 调色板。
- Produces: 可复现、无品牌、为 UI 留安全区的十个 hero 提示词。

- [ ] **Step 1: 写提示词安全测试**

```js
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { listThemePacks } from "../src/theme-library.mjs";

test("provides one safe GPT Image 2 prompt per theme", async () => {
  for (const id of await listThemePacks()) {
    const prompt = await readFile(new URL(`../assets/prompts/${id}-hero.md`, import.meta.url), "utf8");
    assert.match(prompt, /16:9/);
    assert.match(prompt, /no text/i);
    assert.match(prompt, /no logo/i);
    assert.match(prompt, /no people/i);
    assert.match(prompt, /safe area/i);
  }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/theme-prompts.test.mjs`

Expected: FAIL，提示词文件不存在。

- [ ] **Step 3: 写入十个完整提示词**

每个文件只包含对应的一条英文生成指令：

```text
sakura-glass: Create a 16:9 premium abstract desktop AI workspace background in pale sakura pink, translucent glass petals, soft pearlescent light, airy spring haze, restrained detail along the far left and upper corners, calm low-contrast center and lower-right safe area for messages and a composer, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
cloud-paper: Create a 16:9 calm abstract desktop AI workspace background inspired by layered white handmade paper, distant blue-gray cloud ridges and subtle fibers, quiet editorial atmosphere, detail concentrated at the outer edges, broad low-contrast center and lower-right safe area for reading and typing, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
amber-study: Create a 16:9 warm abstract desktop AI workspace background with amber lamplight, walnut-brown geometry and soft parchment translucency, elegant study-room mood without depicting furniture, restrained edge detail, broad low-contrast center and lower-right safe area for messages and a composer, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
celadon-coast: Create a 16:9 serene abstract desktop AI workspace background inspired by celadon glaze, sea mist and gentle jade-blue shoreline curves, fine ceramic crackle only near edges, spacious low-contrast center and lower-right safe area for readable content, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
forest-tea: Create a 16:9 tranquil abstract desktop AI workspace background with muted tea green, soft botanical shadows and layered rice-paper translucency, no literal plants in the center, restrained natural detail near corners, broad low-contrast center and lower-right safe area, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
midnight-neon: Create a 16:9 dark premium abstract desktop AI workspace background with midnight navy, restrained cyan and violet neon ribbons, subtle glass reflections and deep negative space, luminous detail only at outer edges, broad low-contrast center and lower-right safe area, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
moon-ink: Create a 16:9 dark contemplative abstract desktop AI workspace background inspired by moonlit ink wash, charcoal blue gradients, mist and restrained silver-blue brush diffusion, edge-weighted composition with a calm low-contrast center and lower-right safe area, no calligraphy, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
nebula-aurora: Create a 16:9 dark abstract desktop AI workspace background with deep indigo space, emerald aurora haze and restrained violet nebula dust, cinematic but low-density, visual energy at upper and side edges, broad low-contrast center and lower-right safe area, no stars shaped as symbols, no text, no logo, no brand, no UI screenshot, no people, no watermark.
obsidian-gold: Create a 16:9 dark luxury abstract desktop AI workspace background with matte obsidian planes, sparse brushed-gold veins and soft warm reflections, minimal and architectural, detail confined to outer edges, broad low-contrast center and lower-right safe area, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
deep-sea-glow: Create a 16:9 dark tranquil abstract desktop AI workspace background with deep teal water, subtle bioluminescent cyan currents and diffuse underwater light, no creatures, calm sparse center, detail concentrated at left and upper edges, broad low-contrast center and lower-right safe area, no text, no logo, no brand, no UI screenshot, no people, no faces, no watermark.
```

- [ ] **Step 4: 运行提示词测试**

Run: `node --test test/theme-prompts.test.mjs`

Expected: PASS，1 test，0 fail。

- [ ] **Step 5: 提交提示词**

```bash
git add assets/prompts test/theme-prompts.test.mjs
git commit -m "assets: define ten safe theme generation prompts"
```

### Task 4: 用 GPT Image 2 生成十张 hero

**Files:**
- Create: `assets/presets/amber-study/hero.png`
- Create: `assets/presets/celadon-coast/hero.png`
- Create: `assets/presets/cloud-paper/hero.png`
- Create: `assets/presets/deep-sea-glow/hero.png`
- Create: `assets/presets/forest-tea/hero.png`
- Create: `assets/presets/midnight-neon/hero.png`
- Create: `assets/presets/moon-ink/hero.png`
- Create: `assets/presets/nebula-aurora/hero.png`
- Create: `assets/presets/obsidian-gold/hero.png`
- Create: `assets/presets/sakura-glass/hero.png`

**Interfaces:**
- Consumes: Task 3 的十个完整提示词和 `gpt-image-2` Skill。
- Produces: 十张横向 hero 原图。

- [ ] **Step 1: 检测生成模式**

先将当前环境中 `gpt-image-2` Skill 的根目录写入 `GPT_IMAGE_2_SKILL_ROOT`，再运行：

`node (Join-Path $env:GPT_IMAGE_2_SKILL_ROOT "scripts\check-mode.js") --json`

Expected in the current environment: `Mode B-or-C`；使用宿主原生图像生成工具。若环境变化，严格按 `gpt-image-2/SKILL.md` 选择 Mode A、B 或 C，不混用。

- [ ] **Step 2: 逐一调用 GPT Image 2**

按 `listThemePacks()` 的稳定顺序逐一读取对应 prompt 文件并生成一张 16:9 图片。每次只传该文件的完整文本，不引用其他主题图片，不加入品牌或 UI 截图。把返回原图保存到当前主题目录的 `hero.png`。

- [ ] **Step 3: 逐张视觉检查**

使用本地图像查看工具检查十张 hero。每张必须同时满足：横向、无文字、无 Logo、无人物、中心与右下低干扰、没有明显品牌造型。任何一项失败只重生成该主题，不改其他九张。

- [ ] **Step 4: 检查文件数量和尺寸**

Run: `Get-ChildItem assets\presets -Recurse -Filter hero.png | Measure-Object`

Expected: `Count : 10`。

Run: `node -e "const sharp=require('sharp');const fs=require('fs');const path=require('path');(async()=>{for(const d of fs.readdirSync('assets/presets',{withFileTypes:true}).filter(x=>x.isDirectory())){const f=path.join('assets/presets',d.name,'hero.png');if(fs.existsSync(f)){const m=await sharp(f).metadata();if(m.width/m.height<1.6||m.width/m.height>2)throw Error(f)}}})()"`

Expected: exit `0`。

- [ ] **Step 5: 提交十张 hero**

```bash
git add assets/presets/*/hero.png
git commit -m "assets: generate ten GPT Image 2 theme heroes"
```

### Task 5: 生成纹理、预览、CC0 清单并验证完整性

**Files:**
- Create: `scripts/build-theme-assets.mjs`
- Create: `assets/presets/*/texture.png`
- Create: `assets/presets/*/preview.webp`
- Create: `assets/presets/*/license.json`
- Create: `test/theme-assets.test.mjs`

**Interfaces:**
- Consumes: `listThemePacks()`、hero、prompt、ThemeBrief、`sharp`。
- Produces: `node scripts/build-theme-assets.mjs --generated-at (Get-Date -Format yyyy-MM-dd)` 和十套完整 CC0 Theme Pack。

- [ ] **Step 1: 写资产完整性失败测试**

```js
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { listThemePacks } from "../src/theme-library.mjs";

test("ships complete CC0 assets for every canonical theme", async () => {
  for (const id of await listThemePacks()) {
    const root = new URL(`../assets/presets/${id}/`, import.meta.url);
    const license = JSON.parse(await readFile(new URL("license.json", root), "utf8"));
    assert.equal(license.spdx, "CC0-1.0");
    assert.equal(license.attributionRequired, false);
    assert.match(license.promptSha256, /^[0-9a-f]{64}$/);
    for (const filename of ["hero.png", "texture.png", "preview.webp"]) {
      assert.match(license.assets[filename].sha256, /^[0-9a-f]{64}$/);
      const metadata = await sharp(new URL(filename, root)).metadata();
      assert.ok(metadata.width > 0 && metadata.height > 0);
    }
  }
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/theme-assets.test.mjs`

Expected: FAIL，缺少 `license.json`、`texture.png` 或 `preview.webp`。

- [ ] **Step 3: 实现确定性资产构建脚本**

创建 `scripts/build-theme-assets.mjs`，写入以下完整实现：

```js
#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { listThemePacks } from "../src/theme-library.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const [flag, generatedAt] = process.argv.slice(2);
if (flag !== "--generated-at" || !/^\d{4}-\d{2}-\d{2}$/.test(generatedAt ?? "")) {
  throw new Error("Usage: node scripts/build-theme-assets.mjs --generated-at YYYY-MM-DD");
}

async function sha256(filename) {
  return createHash("sha256").update(await readFile(filename)).digest("hex");
}

const panelOverlay = Buffer.from(`
<svg width="1600" height="1000" xmlns="http://www.w3.org/2000/svg">
  <rect x="42" y="42" width="300" height="916" rx="28" fill="rgba(255,255,255,0.38)" stroke="rgba(255,255,255,0.45)"/>
  <rect x="382" y="90" width="1138" height="730" rx="32" fill="rgba(255,255,255,0.30)" stroke="rgba(255,255,255,0.40)"/>
  <rect x="482" y="850" width="938" height="92" rx="30" fill="rgba(255,255,255,0.46)" stroke="rgba(255,255,255,0.55)"/>
</svg>`);

for (const id of await listThemePacks()) {
  const themeDirectory = join(root, "assets", "presets", id);
  const heroPath = join(themeDirectory, "hero.png");
  const promptPath = join(root, "assets", "prompts", `${id}-hero.md`);
  const metadata = await sharp(heroPath).metadata();
  const ratio = metadata.width / metadata.height;
  if (!metadata.width || !metadata.height || ratio < 1.6 || ratio > 2) {
    throw new Error(`${id} hero must be a 16:9-class landscape image.`);
  }
  await sharp(heroPath)
    .resize(512, 512, { fit: "cover" })
    .blur(24)
    .modulate({ saturation: 0.35, brightness: 0.9 })
    .png()
    .toFile(join(themeDirectory, "texture.png"));
  await sharp(heroPath)
    .resize(1600, 1000, { fit: "cover" })
    .composite([{ input: panelOverlay, blend: "over" }])
    .webp({ quality: 88 })
    .toFile(join(themeDirectory, "preview.webp"));
  const license = {
    schemaVersion: 1,
    spdx: "CC0-1.0",
    name: "CC0 1.0 Universal",
    scope: ["hero.png", "texture.png", "preview.webp"],
    generatedWith: "GPT Image 2",
    generatedAt,
    sourceType: "ai-generated",
    sourceImages: [],
    redistribution: "permitted",
    attributionRequired: false,
    promptFile: `../../prompts/${id}-hero.md`,
    promptSha256: await sha256(promptPath),
    assets: Object.fromEntries(await Promise.all(
      ["hero.png", "texture.png", "preview.webp"].map(async (filename) => [
        filename, { sha256: await sha256(join(themeDirectory, filename)) },
      ]),
    )),
  };
  await writeFile(
    join(themeDirectory, "license.json"),
    `${JSON.stringify(license, null, 2)}\n`,
    "utf8",
  );
  process.stdout.write(`built ${id}\n`);
}
```

脚本不得覆盖 hero。

- [ ] **Step 4: 生成派生资产和许可证**

Run: `node scripts/build-theme-assets.mjs --generated-at (Get-Date -Format yyyy-MM-dd)`

Expected: 输出 `built amber-study` 到 `built sakura-glass` 共十行，exit `0`。

- [ ] **Step 5: 运行资产与完整测试**

Run: `node --test test/theme-assets.test.mjs test/theme-library.test.mjs test/theme-brief.test.mjs`

Expected: 全部 PASS，0 fail。

Run: `npm.cmd run check`

Expected: exit `0`。

- [ ] **Step 6: 提交完整主题包**

```bash
git add scripts/build-theme-assets.mjs assets/presets test/theme-assets.test.mjs
git commit -m "feat: complete ten local CC0 theme packs"
```

### Task 6: 记录主题来源与发布边界

**Files:**
- Modify: `references/theme-sources.md`
- Modify: `THIRD_PARTY_NOTICES.md`
- Modify: `test/skill-package.test.mjs`

**Interfaces:**
- Consumes: 十套完整 Theme Pack 和 CC0 元数据。
- Produces: 用户与 Agent 可查的主题列表、参考图政策和资产许可说明。

- [ ] **Step 1: 写发布文档失败测试**

```js
test("documents all canonical themes and CC0 asset scope", async () => {
  const source = await read("references/theme-sources.md");
  for (const name of ["樱花玻璃","云岚纸境","琥珀书房","青瓷海岸","森系茶园","午夜霓虹","月下墨境","星云极光","黑曜鎏金","深海微光"]) {
    assert.match(source, new RegExp(name));
  }
  assert.match(source, /CC0-1\.0/);
  assert.match(source, /默认.*重新生成/);
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `node --test test/skill-package.test.mjs --test-name-pattern="canonical themes"`

Expected: FAIL，主题来源文档尚未列全十套。

- [ ] **Step 3: 更新主题来源和 notices**

`references/theme-sources.md` 列出十套主题的 id、中文名、明暗模式、preview 路径和一条气质说明；明确旧六预设只为兼容；参考图默认提取视觉语言后重新生成，原图直用需单独授权。`THIRD_PARTY_NOTICES.md` 增加独立章节，说明 `assets/presets/*/{hero.png,texture.png,preview.webp}` 受各自 `license.json` 的 `CC0-1.0` 约束，不把 CC0 错写成代码许可证。

- [ ] **Step 4: 运行完整验证**

Run: `npm.cmd test`

Expected: 全部 PASS，0 fail。

Run: `git diff HEAD~6 --name-only -- src/providers assets/templates registry/software.json`

Expected: 无输出。

- [ ] **Step 5: 提交发布说明**

```bash
git add references/theme-sources.md THIRD_PARTY_NOTICES.md test/skill-package.test.mjs
git commit -m "docs: publish local CC0 theme catalog"
```
