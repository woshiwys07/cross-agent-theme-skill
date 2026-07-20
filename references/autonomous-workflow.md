# 自主换肤工作流

## 最低能力

开始前确认 Agent 能读写当前任务目录、运行本地命令、访问已授权的网络与目标软件、截图，并能向用户请求授权。缺少关键能力时，只能在未修改目标的前提下记录 `blocked-before-mutation`，并输出缺少的能力和交接步骤。

## 状态机

按 `UNDERSTAND -> CAPABILITY_CHECK -> THEME_SOURCE -> TARGET_DISCOVERY -> PROVIDER_RESEARCH -> PAINT_STACK -> CONTRACT_BUILD -> PREPARE -> INSPECT -> APPROVAL -> QUALIFY_APPLY -> VERIFY -> RESTORE -> REPEATED_RESTORE -> FINAL_APPLY -> FINAL_VERIFY -> DELIVER_ACTIVE` 前进。失败轮次在 `RESTORE` 成功后插入一次 `repair-started`，再进入下一轮 `QUALIFY_APPLY`；最多三轮。

每个状态都必须满足下表的进入条件并留下输出。事件名来自 `src/protocol-trace.mjs`；表中没有的失败事件不得自行发明。

| 状态 | 进入条件 | 输出合同 | 失败转移 |
|---|---|---|---|
| `UNDERSTAND` | 收到目标软件、精确系统版本、软件版本和主题来源 | 明确目标、范围、成功标准和不可修改区域 | 信息不足时只提问，不进入修改阶段 |
| `CAPABILITY_CHECK` | 请求已明确 | 所需能力齐全时记录 `capability-check-passed` | 修改前缺能力时记录 `blocked-before-mutation` |
| `THEME_SOURCE` | 能读取主题来源 | 生成通过合同验证的 ThemeBrief，并记录 `theme-ready`；参考图再生成可另记 `reference-image-regenerated` | 来源不合法且无法无损补全时保持未修改并阻断 |
| `TARGET_DISCOVERY` | 软件、系统和版本精确 | 保存目标身份、渲染技术和版本证据 | 无法精确识别时保持 `research-required`，不得申请 apply |
| `PROVIDER_RESEARCH` | 目标身份已确认 | 依次记录官方入口、成熟项目、许可证、版本证据、成功可能性、风险和回滚；可靠路径确认后记录 `target-researched` | 无可靠 Provider 时保持 `research-required` 并在修改前阻断 |
| `PAINT_STACK` | Provider 候选可只读检查 | 映射根节点、底层画布、阅读层、composer/editor、overlay、stacking context、Shadow DOM、Canvas 与原生边界，记录 `paint-stack-mapped` | 封闭 Shadow DOM、Canvas 或原生表面无可靠入口时，只能在 `target-researched` 后、尚无 mutation 时记录 `closed-canvas-detected`，下一条必须是 `blocked-before-mutation` |
| `CONTRACT_BUILD` | paint stack 已证实 | 生成并验证 ThemeBrief、TargetResearch、TargetMap、CoverageContract，记录 `contracts-built` | 合同不完整时返回研究或映射，不得 prepare apply |
| `PREPARE` | 合同有效且 Provider 路径可靠 | 只生成目标专用项目、备份计划和 pending receipt，记录 `prepared` | 产物含远程资源、脚本或越界路径时删除产物并阻断 |
| `INSPECT` | prepare 成功 | 只读检查版本、绑定、目标路径、危险内容、备份与恢复命令，记录 `inspected` | inspect 不通过时修正准备产物或阻断，不得修改目标 |
| `APPROVAL` | 操作、影响、重启需求、三轮上限和回滚已声明 | 用户明确同意时记录 `approval-granted`；撤回时记录 `approval-revoked` | 撤权不可逆；未发生修改时只能接 `blocked-before-mutation` |
| `QUALIFY_APPLY` | 授权仍有效；无待验证、待恢复或待 repair；轮次为连续整数 1–3 | 每轮恰好一个 `{type:"qualification-applied",attempt:N}` | 未授权、轮次跳号、上一轮未验证/恢复/repair 或第 4 轮均为协议错误 |
| `VERIFY` | 当前轮 apply 已记录 | 每轮恰好一个、attempt 匹配且 `passed` 为 boolean 的 `qualification-verified` | `passed:false` 必须转 `RESTORE`；不得重复验证或跳过恢复 |
| `RESTORE` | 当前轮已明确验证，不论通过或失败 | Provider 恢复并证实原版后记录 `restore-passed`；失败轮由此取得 repair 资格 | 恢复异常或 `renderer.restored=false` 记录 `restore-failed` 后立即停止，之后不得再记录事件 |
| `REPEATED_RESTORE` | 当前轮资格通过且首次恢复成功 | 再次恢复并验证幂等后记录 `repeated-restore-passed` | 当前协议没有 `repeated-restore-failed` 事件；失败时不得伪造通过或构造 AcceptanceReport，只保留证据并停止 |
| `FINAL_APPLY` | 当前轮资格通过、两次恢复完成、授权仍有效 | 记录 `final-applied` | 当前协议没有最终 apply 失败事件；失败或部分修改时不得伪造终态，按 Provider 安全边界停止并交接 |
| `FINAL_VERIFY` | 已记录 `final-applied` | 完整矩阵全部通过后才记录 `final-verified` | 任一项失败时不得记录 `final-verified` 或 `delivered-active`；当前协议不表达最终阶段修复循环 |
| `DELIVER_ACTIVE` | 已记录 `final-verified` 且主题仍启用 | 记录唯一终态 `delivered-active`，AcceptanceReport 为 `passed-and-active` | 终态后任何事件或第二个终态均使 trace 无效 |

## 状态到 reference 文件

- `THEME_SOURCE` -> [theme-sources.md](theme-sources.md)
- `TARGET_DISCOVERY`、`PROVIDER_RESEARCH` -> [target-research.md](target-research.md)
- `PAINT_STACK`、`CONTRACT_BUILD` -> [paint-stack.md](paint-stack.md)
- `APPROVAL` -> [safety.md](safety.md)
- `VERIFY`、`RESTORE`、`REPEATED_RESTORE`、`FINAL_VERIFY` -> [verification.md](verification.md)
- 失败诊断 -> [troubleshooting.md](troubleshooting.md)

## 授权门禁

研究、生成、prepare 和 inspect 是只读阶段；首次真实 apply、重启或结束进程前必须取得明确授权。授权只覆盖已声明 Provider、目标、操作和最多三轮实验，不覆盖安装目录修改、安全降级或外部操作。`approval-revoked` 不得被后续 `approval-granted`、repair 或 apply 撤销。

当前 trace 合同只为“修改前撤权”提供有效收束：`approval-revoked -> blocked-before-mutation`。如果撤权时已经发生修改，立即停止；不要伪造 `blocked-before-mutation` 或其他终态，也不要在没有新授权模型支持时擅自追加恢复事件。

## 三轮限制

每轮严格为 `qualification-applied(attempt:N) -> qualification-verified(attempt:N,passed:boolean)`。失败后先 `restore-passed`，再 `repair-started`，且只修一个已证实根因。attempt 必须从 1 连续到 3；第三轮失败后恢复原版并以 `delivered-restored` 收束，不得开始第 4 轮。

## 资格阶段

资格通过不等于交付成功。通过轮仍须执行首次 restore、验证原版、repeated restore 和幂等验证；资格结束时目标必须是原版。AcceptanceReport 的 qualification 取最后一次 `qualification-verified`，不能由调用方覆盖。

## 交付阶段

两次恢复都通过后才允许 final apply。final verify 必须重跑 [verification.md](verification.md) 的完整视觉、交互、对比度和技术矩阵，并确认主题仍启用。只有有效且具有唯一终态的 trace 才能交给 `buildAcceptanceReport()`；证据落盘前先按 [safety.md](safety.md) 清理隐私。

## 三种终态

- `passed-and-active`：资格通过、两次恢复、最终应用和终态矩阵全部通过，主题保持启用。
- `restored-after-failure`：至少一次资格失败且随后成功恢复原版，没有声称主题生效。
- `blocked-before-mutation`：未发生任何修改即因能力、研究、表面或授权门禁阻断。

恢复失败、撤权发生在修改后、重复恢复失败或最终阶段失败都不能伪装成上述终态；当前协议下应保留证据、停止并明确报告没有可构造的 AcceptanceReport。
