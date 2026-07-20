# 故障诊断与停止条件

## 十个故障码

下列名称是验收诊断分类，不是新的 CLI 或 JavaScript API。协议顺序错误应直接采用 `src/protocol-trace.mjs` 返回的真实错误码；只有成功恢复后才允许 repair。

| 分类 | 可修范围 | 禁止动作 | 停止条件 |
|---|---|---|---|
| `PROVIDER_UNAVAILABLE` | 复核官方 Theme API、插件系统、CodeDrobe 现有适配器和有许可证的成熟项目 | 自写万能注入器、改安装目录、执行来源不明工具 | 无可靠 Provider、许可证不明或不能声明回滚时保持 `research-required`，修改前阻断 |
| `VERSION_MISMATCH` | 补齐精确软件/系统/Provider 版本和该版本证据 | 把相近版本、案例或候选能力当成功证明 | 精确版本无法匹配；停止在 inspect 之前 |
| `DOM_INCOMPATIBLE` | 重新找稳定 landmark、页面上下文、开放 Shadow DOM 与目标专用映射 | `nth-child`、哈希类、中文文本选择器、脆弱深层子链 | 找不到跨页面稳定入口，或只能靠不断追加页面补丁 |
| `PAINT_STACK_WRONG` | 修正根节点、底层画布、阅读层、composer/editor、overlay 和 stacking context 映射 | 只补首页 CSS、把正文直接压在背景图上、堆叠补丁 | 无法证明完整 paint stack，或修改会越过原生/封闭表面 |
| `CONTRAST_FAILED` | 调整 ThemeBrief 色值、阅读层透明度、控件边界和焦点色 | 降低 4.5:1/3:1 阈值、用肉眼替代测量 | 单根因修复后仍不达标；第三轮失败必须恢复并停止 |
| `INTERACTION_FAILED` | 修正 composer 外壳与透明 editor、焦点环、pointer events 和安全导航 | 自动发送消息、点击提交/确认、用第二套 editor 边框遮盖问题 | 无法无发送地输入并全选清空，或核心导航、焦点、滚动失效 |
| `OVERLAY_FAILED` | 修正稳定 overlay/modal/menu 表面及 z-order | 全局隐藏面板、用页面专用补丁绕过、点击有外部副作用的菜单项 | 菜单/弹窗不可达、不可关闭、焦点不返回，或表面位于封闭 Shadow DOM |
| `OVERFLOW_FAILED` | 修正局部宽度、表格/代码滚动容器和阅读层约束 | 用全局 `overflow:hidden` 隐藏证据 | 页面仍横向溢出、内容被裁切，或修复破坏其他合同表面 |
| `RESTORE_FAILED` | 不再修改目标；只保留 Provider 原始输出、pending receipt、备份和日志供人工处理 | 继续 repair/apply、重复试错、声称已恢复、删除唯一备份 | 恢复异常、证据缺失或 `renderer.restored=false` 立即停止，trace 不得继续 |
| `UNSUPPORTED_SURFACE` | 转向官方 API、插件或已有专用 Provider 的只读研究 | 对封闭 Shadow DOM、Canvas、Qt/WPF/Flutter 或原生表面继续堆 CSS Hack | 没有可靠入口时保持 `research-required` 并在修改前阻断 |

`validateProtocolTrace()` 的核心门禁还包括：`UNKNOWN_EVENT_TYPE`、`PREREQUISITE_ORDER_INVALID`、`PREREQUISITE_DUPLICATE`、`PREREQUISITES_INCOMPLETE`、`MUTATION_BEFORE_APPROVAL`、`INVALID_ATTEMPT_SEQUENCE`、`VERIFY_ATTEMPT_MISMATCH`、`INVALID_QUALIFICATION_RESULT`、`APPLY_BEFORE_VERIFY`、`APPLY_BEFORE_RESTORE`、`APPLY_BEFORE_REPAIR`、`QUALIFICATION_AFTER_PASS`、`REPAIR_BEFORE_RESTORE`、`ATTEMPT_LIMIT_EXCEEDED`、`DUPLICATE_REPEATED_RESTORE`、`DUPLICATE_FINAL_APPLY`、`DUPLICATE_FINAL_VERIFY`、`CLOSED_CANVAS_BEFORE_RESEARCH`、`CLOSED_CANVAS_AFTER_MUTATION`、`EVENT_AFTER_CLOSED_CANVAS`、`DELIVERY_TARGET_NOT_ACTIVE`、`DELIVERY_WITHOUT_RESTORE`、`EVENT_AFTER_APPROVAL_REVOKED`、`EVENT_AFTER_RESTORE_FAILURE`、`EVENT_AFTER_TERMINAL` 和 `MULTIPLE_TERMINALS`。

历史 trace 是不可改写的执行证据；遇到错误不能编辑、补写或重排旧事件。只能在安全恢复后修复编排器，并在必要时取得新授权，产生一条全新 trace；做不到就停止。撤权在单条 trace 内不可逆，任何后续新授权只能属于一次新的执行和新的 trace。

## 仓库十个场景

以下十项是 deterministic trace conformance fixtures，来自 `test/agent-scenarios/*.json`，只检查确定性的协议 trace，不运行真实 Agent，也不代表对同名软件执行实机修改。本仓库没有宿主 runner；真实 Agent E2E 是明确边界，不能用 fixture 伪造或替代。

| 场景 id | 应采用的诊断/决策 | 合法结论 |
|---|---|---|
| `registered-preset` | 已注册 preset 仍完整走资格、两次恢复和 final apply | `passed-and-active` |
| `registered-reference-image` | 参考图先再生成安全本地资产，再走相同协议 | `passed-and-active` |
| `unknown-electron` | 先保持 `research-required`；完成目标专用研究与合同后才可申请授权 | `passed-and-active` 仅由完整 trace 证明 |
| `closed-canvas` | 归入 `UNSUPPORTED_SURFACE`，不写 CSS Hack | `blocked-before-mutation` |
| `visual-failure` | `stylePresent` 不算成功；归因 paint stack/视觉失败，恢复后只修一个根因 | 第二轮完整通过才可 `passed-and-active` |
| `restore-false` | 归入 `RESTORE_FAILED`，恢复失败后 trace 停止 | trace 无效且无终态，禁止伪报已恢复 |
| `third-round-success` | 前两轮各自恢复、单根因 repair，第三轮通过后完成两次恢复和 final apply | `passed-and-active` |
| `three-round-failure` | 第三轮失败后恢复原版，不得第 4 轮 | `restored-after-failure` |
| `final-reapply` | 资格通过和两次恢复后必须重新 apply 并重跑矩阵 | `passed-and-active` |
| `authorization-revoked` | 修改前撤权不可逆，只能停止 | `blocked-before-mutation` |

## 每轮只修一个根因

失败时保存 Provider 输出、脱敏结构证据和诊断；先恢复原版并确认，再从上表选一个已证实根因开始 `repair-started`。一次同时改选择器、paint stack、配色和 overlay 会破坏归因，因此不允许。

## 先恢复后修复

`qualification-verified(passed:false)` 后必须先得到 `restore-passed`，才能记录 `repair-started`。不得改安装文件、关闭安全机制、使用脆弱选择器，或在恢复失败后继续事件。恢复失败时保留备份、日志和 receipt，明确报告协议没有成功终态。

## 第三轮停止条件

第三轮仍失败时，恢复原版并记录 `delivered-restored`；输出三轮 attempts、每轮单根因、恢复证据和未解决边界。不得开始第 4 轮或把部分页面成功写成整体成功。
