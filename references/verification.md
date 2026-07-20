# 验证矩阵与恢复

## 页面矩阵

`stylePresent=true` 只证明样式存在，不证明视觉成功。资格验证和最终验证都要在目标软件真实页面逐项截图并实际交互；系统原生标题栏等边界单独记入 `knownBoundaries`。

| 页面/表面 | 背景与绘制层 | 正文与控件 | 输入/交互 | 必留结论 |
|---|---|---|---|---|
| 欢迎页 | shell、sidebar、workspace、home 均有主题且无错误遮挡 | 标题、入口卡片与图标清晰 | 导航、悬停和焦点正常 | 视觉变化真实可见，不只检查首页容器 |
| 普通对话 | workspace 底图与 conversation 阅读层分离 | 双方消息、链接、引用可读 | composer、editor、发送控件布局正常 | 聊天页覆盖完整，无裸露原底色 |
| 长对话 | 固定背景不随内容断裂 | 长消息不被裁切 | 纵向滚动稳定、滚动位置可恢复 | 无抖动、遮挡或横向溢出 |
| 表格 | table 位于独立高可读表面 | 表头、单元格和边界清晰 | 横向滚动只限表格容器 | 页面本身无横向溢出 |
| 代码块 | code-surface 与背景图隔离 | 代码、行内代码和复制按钮可读 | 代码横向滚动、选择和复制入口正常 | 不因透明度丢失语法层次 |
| 引用 | 引用阅读层和边界可辨 | 引用文字、链接达到阈值 | 选择文字与焦点不丢失 | 不直接把文字压在大图上 |
| 菜单 | overlay 高于 workspace 且无透底干扰 | 菜单项、禁用态和选中态清晰 | 打开、键盘移动、关闭、焦点返回正常 | 无截断、错位或不可点击区域 |
| 弹窗 | modal、遮罩和 stacking context 正确 | 标题、正文、按钮与输入清晰 | 打开、焦点约束、取消/关闭正常 | 不点击确认、提交等外部动作 |
| 设置页 | settings 主表面完整覆盖 | 分组、标签、开关与说明可读 | 切换安全的本地页签并返回 | 不改账号、同步、支付或远程设置 |
| 恢复后 | 原主题背景、sidebar、workspace 全部恢复 | 原版正文和控件恢复 | 核心导航、输入与 overlay 正常 | Provider 根标记消失且 `renderer.restored=true` |
| 最终重新应用 | 再次出现完整主题 paint stack | 所有阅读层和控件仍达标 | 重跑本表全部适用交互 | 记录 `final-verified` 后主题仍启用 |

## 技术检查

技术结果同时覆盖 `compatible`、`installed`、`themeId`、`stylePresent`、`missing`、`warnings`、`horizontalOverflow` 与 `restored`。`missing` 非空、关键 warning、视觉无变化或 `renderer.restored=false` 均为失败；不得用截图或 `stylePresent=true` 覆盖技术失败。

## AcceptanceReport 固定键

资格与最终阶段使用同一组 canonical page：`welcome`、`conversation`、`long-conversation`、`table`、`code`、`quote`、`menu`、`modal`、`settings`，分别对应上表九个页面/表面。每个阶段、每个 page 都必须有独立且通过的 visual screenshot 项，不能用重复 welcome 项填满数组。

每阶段固定交互项为 `input-not-sent`、`input-cleared`、`focus-ring`、`vertical-scroll`、`horizontal-overflow`、`menu`、`modal`、`settings-navigation`。每个阶段、每个 canonical page 都必须分别记录 `body-text`（4.5:1）、`large-text`（3:1）和 `non-text`（3:1），所以两个阶段合计 54 个唯一对比度结果。技术项、恢复项和收据结构以 `contracts/acceptance-report.schema.json` 为准；任何 `passed:false` 都不能进入 `passed-and-active`。

证据不是裸路径：visual screenshot 使用 `{path, sha256, mediaType}`，其他证据与 receipt 使用 `{path, sha256}`。所有 path 必须是严格可移植的 canonical 相对路径：仅允许 `/` 分隔的小写 ASCII 安全片段，每段以字母或数字开头和结尾，中间只允许 `[a-z0-9._-]`；拒绝绝对路径、drive/UNC、反斜杠、空片段、`.`、`..`、大小写别名和尾斜杠。合同不做隐式 normalize，schema 与共享语义校验使用同一规则，去重索引只接收通过该规则的 canonical 值。

整份 AcceptanceReport 共享一个全局 canonical path/hash 索引，technical、visual、interaction、contrast 和 receipts 之间也不得重复；坚持一证据一 artifact，不能用同一文件、同一内容副本或不同声明重复填满矩阵。本版本不建立采集关联抽象；确需表达关联时应先升级合同，而不是复用 artifact。

直接使用 raw JSON Schema/Ajv 只验证结构，不是完整语义入口；仓库内必须调用 `validateContract("acceptance-report", value)` 或 CLI，使语义键唯一性、跨阶段矩阵、attempt 成对顺序和终态一致性同时生效。`buildAcceptanceReport()` 复用同一语义校验，不能另写一套较宽松规则。

合同校验仍不鉴真截图像素、文件存在性、声明的 sha256 是否匹配文件内容、receipt 内容或外部 Provider 操作。散列字段提供结构化完整性声明，不是文件认证。Agent 必须实际执行并如实记录，不能把 contract pass 当成外部事实完成。

## 截图

每个适用页面都要用真实截图核对视觉变化、文字、输入、滚动、焦点、菜单和溢出。截图只能短暂进入 Agent 独占、受信任的临时目录；落盘前清理 DOM 证据，验收后默认删除，具体门禁见 [safety.md](safety.md)。

参考图生成的最终 hero/texture 也使用 staging，但边界与截图不同：稳定、有界的 reference session snapshot 必须同时产生一次性 verified bytes，且 bytes 的 size/hash 与公开 snapshot metadata 精确一致。palette 只从 bytes 提取，原 `imagePath` 只作 source 描述；替换或删除 staging 路径不得改变 palette 输入。后续复用判断必须仍使用这个相同 snapshot 的 hash/identity，不能再次从原 reference 路径读取。每个文件必须大于 0 且不超过 64 MiB；读取前后 fstat、精确声明 size、边界 1 字节探针、基线/快照/验证三遍 hash 和 staged 关闭后重算必须全部一致。bytes 不能出现在 ThemeBrief、generator 输入或序列化结果；snapshot metadata 至少包含固定 `name`、`mediaType`、`size` 与 `sha256`，不能只传路径。

不要把 staging 目录的 `chmod` 或 Windows ACL 当成内容隔离证明。受信任 output root 内存在旧 final 时，WorkBuddy/TraeWork 必须先保存旧资产 expected size/SHA-256 并同目录备份，再 promotion 已验证的临时文件并复核 final。恢复成功必须以 final 实际 hash 等于旧资产为准，确认后才删除 backup；若 promotion 与三次恢复持续失败，错误中的 `backupPath` 必须仍存在、可读取且 hash 等于旧资产。正常成功、正常回滚和瞬时恢复路径必须无 `.tmp`/`.backup` 残留，持续恢复失败则有意保留唯一旧 backup。cleanup 首次瞬时失败应在同次调用内自动重试，连续 3 次失败必须报告 staging root。该验证只证明 prepare 期间一致性，不证明返回路径能抵抗之后的任意外部写入。

## 输入但不发送

在真正的 editor 中输入不含个人信息的测试文字，但绝不发送。检查文字、光标、占位状态、composer 单一边框系统和焦点环；随后全选并清空，确认编辑区恢复为空。不得按发送快捷键或触发外部动作。

## 滚动

滚动长对话、表格和代码块，分别检查纵向定位、局部横向滚动及页面级横向溢出。不能用全局 `overflow:hidden` 掩盖裁切；页面 `scrollWidth > clientWidth` 或表面不可达即失败。

## overlay

依次打开并关闭菜单和弹窗，检查遮罩、z-order、点击/键盘可达性、焦点进入和返回。不得点击会发送、提交、删除、购买或改变账号状态的项目。

## settings

打开设置页并只浏览安全的本地页签，检查背景、正文、控件、焦点和返回路径。账号、同步、扩展安装、支付与云端设置不得修改。

## 对比度

按 WCAG 2.2 阈值验收：普通正文至少 `4.5:1`，大字至少 `3:1`；控件边界、图标和焦点状态至少 `3:1`。4.01:1 不能判定普通正文合格。背景图与文字之间必须有独立阅读层，不能只凭肉眼或单张截图放行。

## 两次恢复

资格通过后先执行 restore 并验证原版，再执行 repeated restore 验证幂等。任一次 Provider 恢复异常、证据缺失或 `renderer.restored=false` 都立即失败，禁止继续 repair、apply 或交付，也不能声称 `restored-after-failure`。

两次恢复都通过后才执行最终重新应用。随后重跑完整页面矩阵、输入但不发送→全选并清空、焦点、滚动/溢出、overlay 和对比度检查；全部通过才记录 `final-verified`、`delivered-active`，终态必须保持主题启用。
