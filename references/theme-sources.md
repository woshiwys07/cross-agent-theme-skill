# 主题来源与 ThemeBrief

## 本地主题库

优先使用随 Skill 发布的本地主题包；主题资产、ThemeBrief 和许可证信息必须一起保留，运行时不依赖远程市场。

### 已发布的十套 Theme Pack

下表是发布规格固定的十套规范主题；`preview` 均为相对仓库根目录的预览路径。

| id | 中文名 | mode | preview | 气质 |
| --- | --- | --- | --- | --- |
| `sakura-glass` | 樱花玻璃 | `light` | `assets/presets/sakura-glass/preview.webp` | 柔粉、通透、春日轻盈。 |
| `cloud-paper` | 云岚纸境 | `light` | `assets/presets/cloud-paper/preview.webp` | 冷灰纸感、安静、克制。 |
| `amber-study` | 琥珀书房 | `light` | `assets/presets/amber-study/preview.webp` | 温暖琥珀、沉静、适合阅读。 |
| `celadon-coast` | 青瓷海岸 | `light` | `assets/presets/celadon-coast/preview.webp` | 青绿海风、清爽、舒展。 |
| `forest-tea` | 森系茶园 | `light` | `assets/presets/forest-tea/preview.webp` | 植物低饱和、自然、放松。 |
| `midnight-neon` | 午夜霓虹 | `dark` | `assets/presets/midnight-neon/preview.webp` | 深夜高对比、青紫霓虹、醒目。 |
| `moon-ink` | 月下墨境 | `dark` | `assets/presets/moon-ink/preview.webp` | 墨蓝、内敛、专注。 |
| `nebula-aurora` | 星云极光 | `dark` | `assets/presets/nebula-aurora/preview.webp` | 深空极光、梦幻、层次丰富。 |
| `obsidian-gold` | 黑曜鎏金 | `dark` | `assets/presets/obsidian-gold/preview.webp` | 黑金、稳重、精致。 |
| `deep-sea-glow` | 深海微光 | `dark` | `assets/presets/deep-sea-glow/preview.webp` | 深海青光、沉浸、清冽。 |

`assets/presets/{aurora,cyber,galaxy,neon,sakura,summer}.json` 的六个旧 preset 仅兼容既有调用；它们不是上述十套 Theme Pack 的发布目录，也不应作为新增主题的来源。

## 文字描述

将用户的色彩、材质、光影、密度与情绪描述归一为 ThemeBrief。ThemeBrief 至少记录颜色 token、字体、圆角、透明度、模糊、动效、hero/texture 的本地路径及来源和再分发信息。

## 参考图再生成

`--image` 仅登记参考源。默认仅提取视觉语言，由宿主通过 Image2 等安全生成能力重新生成适合底层画布的 hero，再用 `--hero-image` 传入；texture 也属于最终资产。CLI 会同时打开参考图与全部最终资产，从已打开的 reference 句柄取得 realpath、可用时的 dev/ino 身份和流式 SHA-256；再从同一个已打开的最终资产句柄边散列边写入进程独占 staging 快照。最终资产若是参考图的同路径、symlink、hardlink 或逐字节相同副本，均删除 staging 并以 `REFERENCE_ASSET_REUSE_FORBIDDEN` 拒绝。

generator 只接收完成写入的 staged hero/texture，以及合同有效的 `source.type="generated-image"` ThemeBrief；该对象保留 palette 和生成器声明，但不含参考图 `imagePath`。CLI 在 generator/prepare 结束后以 `finally` 清理 staging，因此不会出现“校验原路径后再从已被替换的原路径复制”的窗口。

## 原图直用门禁

当前版本完全不支持原图直用。未来若增加原图直用能力，必须使用单独授权流程，并要求权利证明，同时记录版权、隐私与再分发风险；不能把参考图再生成的授权当作原图直用授权。

## ThemeBrief

ThemeBrief 还必须含明暗模式、背景/阅读面/侧栏/文字/强调色/边框/阴影，以及正文至少 4.5:1、控件边界与焦点至少 3:1 的对比度结果。原始参考来源使用 `source.type="image"` 并记录 `imagePath`；完成安全再生成后，renderer/generator 使用独立且同样通过 ThemeBrief 合同的 `source.type="generated-image"`，不得通过删除必填字段伪装原 ThemeBrief。
