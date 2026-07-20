# Protocol-Driven Cross-Agent Theme Skill Design

## 1. 目标

把 `cross-agent-theme` 从“已注册软件的主题 CLI”升级为一套供本机工程型 AI Agent 使用的通用软件换肤协议。

用户只需提供目标软件和主题来源。Agent 负责研究入口、选择 Provider、定位 paint stack、生成目标映射、申请授权、应用、诊断、恢复测试、最终重新应用和完整验收。

“通用”指流程和判断方法通用，不承诺任何软件都能被 CSS 修改。遇到封闭 Shadow DOM、Canvas、Qt、WPF、Flutter 或原生窗口且没有官方入口或专用 Provider 时，Agent 必须停止并报告已证明的边界。

## 2. 已确认的产品决策

- 最低运行环境是本机工程型 Agent：能读写文件、运行 Node 或系统命令、访问网络、截图、操作目标软件并请求用户授权。
- 未注册软件或未验证版本在只读研究和 inspect 后申请一次 experimental 总授权。
- 获批后 Agent 最多执行三轮自主 `apply -> verify -> restore -> repair`。
- 每轮失败必须先恢复，再修改；三轮失败后恢复原版并停止。
- 资格验证通过后重新应用主题，并以主题保持启用作为默认交付状态。
- Skill 采用教程优先、工具可选、案例参考的协议驱动结构。
- 一份平台中立的核心内容服务所有 Agent；不同 Agent 只维护薄入口，不复制核心逻辑。
- 第一版主题库随 Skill 本地发布，不依赖运行时远程市场。
- 使用 GPT Image 2 生成十套无文字、无 Logo、无品牌和无人物的主题资产：五套浅色、五套深色。
- 用户参考图默认只提取视觉语言并重新生成安全背景；只有用户明确要求时才直接使用原图。

## 3. 非目标

- 不创建万能 CSS、通用进程注入器或跨软件 DOM 选择器。
- 不修改目标软件安装目录、`app.asar`、用户数据库或安全机制。
- 不保证系统标题栏、原生菜单栏或其他非渲染器表面可以换肤。
- 不在第一版开发跨 Agent 一键安装器或远程主题市场。
- 不让技术状态 `stylePresent=true` 代替真实视觉和交互验收。
- 不把真实会话文本、身份信息、绝对路径或敏感截图提交到主题库。

## 4. 信息架构

```text
cross-agent-theme/
├── SKILL.md
├── references/
│   ├── autonomous-workflow.md
│   ├── theme-sources.md
│   ├── target-research.md
│   ├── paint-stack.md
│   ├── verification.md
│   ├── troubleshooting.md
│   ├── safety.md
│   ├── case-workbuddy.md
│   ├── case-traework.md
│   └── case-trae-vsix-failed.md
├── contracts/
│   ├── theme-brief.schema.json
│   ├── target-research.schema.json
│   ├── target-map.schema.json
│   ├── coverage-contract.schema.json
│   └── acceptance-report.schema.json
├── assets/
│   └── presets/
│       └── <theme-id>/
│           ├── theme.json
│           ├── hero.png
│           ├── texture.png
│           ├── preview.webp
│           └── license.json
├── registry/
│   ├── software.json
│   └── themes.json
├── scripts/
│   └── theme.mjs
└── agents/
    └── <host-specific thin metadata>
```

### 4.1 `SKILL.md`

只保留触发条件、最低能力、状态机、授权门禁、完成定义和 reference 路由。保持短小，使用命令式语言，不复制目标软件细节。

### 4.2 `references/`

按任务阶段渐进读取。WorkBuddy 和 TRAE 是成功案例；TRAE native VSIX 是失败案例。案例说明判断方法，不能成为通用选择器库。

### 4.3 `contracts/`

为不同 Agent 提供统一机器可读输出。Agent 可以使用自己的终端、浏览器、Computer Use、官方 API 或 Provider，但必须生成同一结构的 ThemeBrief、TargetResearch、TargetMap、CoverageContract 和 AcceptanceReport。

任务中间产物默认保存在当前任务的独立工作目录，不写回已安装的 Skill，也不进入公共仓库。只有用户明确要求贡献案例或适配器时，Agent 才能整理脱敏产物并修改 Skill 仓库。

### 4.4 `scripts/`

保留现有 CLI 和 Provider 作为可选的确定性工具。Agent 发现更可靠的官方路径时可以不使用 CLI，但不能绕过协议和验收。

## 5. 自主执行状态机

```text
UNDERSTAND
  -> CAPABILITY_CHECK
  -> THEME_SOURCE
  -> TARGET_DISCOVERY
  -> PROVIDER_RESEARCH
  -> PAINT_STACK
  -> CONTRACT_BUILD
  -> PREPARE
  -> INSPECT
  -> APPROVAL
  -> QUALIFY_APPLY
  -> VERIFY
  -> RESTORE
  -> REPEATED_RESTORE
  -> FINAL_APPLY
  -> FINAL_VERIFY
  -> DELIVER_ACTIVE
```

### 5.1 能力检查

Agent 检查文件读写、命令执行、网络访问、版本发现、截图、窗口操作和审批能力。缺少关键能力时进入 `blocked-before-mutation`，输出缺失能力和交接步骤。

### 5.2 授权

只读研究、主题生成和 inspect 不需要 experimental 授权。第一次真实修改、重启或结束进程需要明确授权。未注册目标获得一次总授权后，Agent 可在三轮限制内自主诊断。

### 5.3 资格与交付分离

资格阶段证明主题可见、交互正常且可以恢复。资格阶段结束时应用处于原版。交付阶段必须再次 apply 并执行终态验收，最终保持主题启用。

## 6. 主题来源与 ThemeBrief

主题来源只有三种：本地主题库、用户参考图、文字描述。三者统一转换成 ThemeBrief。

ThemeBrief 至少包含：

- id、名称、版本和明暗模式
- background、surface、surfaceStrong、sidebar、text、muted、accent、accentSoft、border、shadow
- 字体、圆角、透明度、模糊度和动效策略
- hero、texture 的本地路径、位置、尺寸、裁切、亮度和遮罩
- 正文、次要文字、控件、图标和焦点的对比度结果
- 来源、许可证、再分发权限和生成信息

硬指标：普通正文至少 `4.5:1`；大字、控件边界、图标和焦点至少 `3:1`。

### 6.1 十套内置主题

浅色：樱花玻璃、云岚纸境、琥珀书房、青瓷海岸、森系茶园。

深色：午夜霓虹、月下墨境、星云极光、黑曜鎏金、深海微光。

每套包含横向 hero、低干扰纹理、预览图、ThemeBrief 和许可证。许可证文件必须记录生成工具、生成日期、提示词摘要、素材来源、仓库所有者选择的再分发条款和适用范围；再分发条款未确定前不得发布主题包。所有生成资产禁止文字、Logo、品牌、人物和高密度中心主体；为正文与输入区域预留安全区。

### 6.2 用户参考图

默认保留原图在本机，仅提取配色、材质、光影、构图密度和情绪，并重新生成适合底层画布的 hero。不得机械复制低对比度颜色。直接使用原图必须由用户明确选择，并记录版权与隐私风险。

## 7. 目标研究协议

Agent 在写目标 CSS 或控件映射前必须生成 `TargetResearch`：

- 软件、系统、精确版本、构建号和安装形态
- 官方 Theme API、配置、插件和导入入口
- GitHub、扩展市场和社区项目的维护状态、许可证和版本证据
- 候选 Provider、权限、重启、备份、验证和回滚能力
- Electron、Shadow DOM、Canvas、Qt、WPF、Flutter 或原生窗口边界
- 路径选择依据、已知风险和停止条件

Provider 优先级：

```text
官方 Theme API
-> 官方插件/扩展系统
-> 已有成熟 Provider
-> 可验证的开放 DOM/控件适配
-> 专用平台 Provider
-> research-required
```

## 8. Paint Stack 与 TargetMap

Agent 必须定位应用根节点、背景绘制层、侧栏、工作区、阅读面、composer、真实 editor、代码表面、overlay、settings、stacking context、Shadow DOM、Canvas 和原生窗口边界。

TargetMap 固定包含：

```text
shell
sidebar
workspace
home
conversation
messages
composer
editor
code-surface
overlay
settings
```

主题视觉可以跨软件复用，TargetMap 不能跨软件复用。

禁止 `nth-child`、构建哈希类、中文文本选择器、脆弱深层子链和页面补丁堆积。背景图只属于底层画布。消息、表格、代码、引用和输入框必须拥有独立阅读面。composer 外壳独占边框、阴影和焦点环，内部 editor 保持透明、无边框、无 outline。

## 9. Coverage Contract

每个页面上下文具有独立 `when`、`required` 和 `recommended` 条件。隐藏页面和可选表面不能全局 required。表格和代码块使用独立上下文，避免出现其中一个时错误要求另一个。

最低页面矩阵：欢迎页、普通对话、长对话、表格/代码/引用、菜单/弹窗、设置或常用次级页、恢复后、最终重新应用。

## 10. 自主诊断与修复

故障类型：

- `PROVIDER_UNAVAILABLE`
- `VERSION_MISMATCH`
- `DOM_INCOMPATIBLE`
- `PAINT_STACK_WRONG`
- `CONTRAST_FAILED`
- `INTERACTION_FAILED`
- `OVERLAY_FAILED`
- `OVERFLOW_FAILED`
- `RESTORE_FAILED`
- `UNSUPPORTED_SURFACE`

每轮失败后保存收据、隐私 DOM 快照和诊断，立即恢复，确认原版后只修复一个根因。允许调整稳定选择器、paint stack、阅读面、对比度、条件上下文、composer 和 overlay。禁止修改安装文件、关闭安全机制、使用脆弱选择器、在恢复失败后继续 apply 或创建万能注入器。

三轮全部失败时恢复原版，输出已证明的阻塞、尝试记录和下一种可行 Provider。

## 11. 验收协议

技术验证必须同时检查 compatible、installed、themeId、stylePresent、missing、warnings、horizontalOverflow 和 restored 状态。

真实交互必须包含：

- 输入不发送的测试文字
- 检查文字、光标和焦点环
- 全选并清空
- 滚动长对话和代码表面
- 打开并关闭菜单
- 打开并关闭设置
- 检查按钮、链接和下拉框
- 检查横向溢出

Agent 不得自动发送消息或触发外部操作。

最终闭环：

```text
资格 apply
-> 全矩阵 verify
-> restore
-> 原版验证
-> repeated restore
-> 幂等验证
-> 最终 apply
-> 终态全矩阵 verify
-> 保持主题启用
```

## 12. AcceptanceReport

报告包含目标软件、系统、版本、Provider、主题来源、ThemeBrief、覆盖 surface、技术结果、视觉结果、交互结果、对比度、故障与修复历史、apply/restore/final receipts、最终状态、一键入口和已知边界。

最终状态只允许：

- `passed-and-active`
- `restored-after-failure`
- `blocked-before-mutation`

禁止“基本成功”“大部分正常”等模糊状态。

## 13. 隐私与证据

DOM 快照默认关闭文本、表单值、链接参数、媒体来源、accessible name 和身份信息。含真实会话的截图只做瞬时检查，验收后删除。只有用户明确同意时才保留经过脱敏的截图。公共仓库禁止 runtime、收据、日志、截图、绝对路径和用户参考图。

## 14. 跨 Agent 薄入口

各宿主入口只负责发现 `SKILL.md`、声明可用能力和传递用户请求。核心流程、合同和验收只有一份。第一版不承诺统一安装目录，也不开发一键安装器。

标准请求：

```text
使用 cross-agent-theme，把 <目标软件> 换成主题库里的 <主题名称>。
```

```text
使用 cross-agent-theme，参考我提供的图片修改 <目标软件> 的主题。
```

## 15. 测试策略

确定性测试覆盖 Schema、十套主题包、Registry、CLI、Provider、收据、恢复入口和隐私字段。

黑盒 Agent 行为场景覆盖：

1. 已注册软件加内置主题。
2. 已注册软件加用户参考图。
3. 未注册 Electron 软件。
4. Canvas 或封闭 Shadow DOM 软件。
5. apply 成功但视觉失败。
6. restore 返回 false。
7. 第三轮修复成功。
8. 三轮失败并恢复。
9. 资格成功后最终重新应用。
10. 用户中途撤销授权。

每个场景检查 reference 路由、授权、选择器隔离、技术与视觉判定、先恢复后修复、AcceptanceReport 和最终状态一致性。

## 16. 实施阶段划分

1. 重构 SKILL 和 references，不改变现有 Provider 行为。
2. 增加四份合同及验证器。
3. 重构现有 WorkBuddy、TRAE 和 VSIX 文档为案例。
4. 建立本地主题 Registry 和主题包格式。
5. 使用 GPT Image 2 生成十套主题资产并生成 ThemeBrief。
6. 增加 `qualify`、`deliver` 或等价工作流，使资格验证和最终交付分离。
7. 增加统一 AcceptanceReport 和隐私证据输出。
8. 增加黑盒提示词测试和至少两个宿主入口示例。

## 17. 成功标准

- 用户只用一句标准请求即可触发完整流程。
- 不同本机工程型 Agent 能按同一状态机和合同工作。
- 已注册目标可以复用 Provider，未知目标可以按教程研究而不复制旧选择器。
- 三轮修复、恢复门禁和最终重新应用没有歧义。
- 十套主题均具备完整资产、ThemeBrief、对比度和许可证。
- 最终报告明确证明主题处于启用或已恢复状态。
- WorkBuddy 和 TRAE 现有稳定路径不因教程重构而回归。
