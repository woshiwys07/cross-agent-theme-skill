# Protocol-Driven Cross-Agent Theme Roadmap

本路线图把已确认的设计拆为三个可独立评审、按顺序执行的实施计划。

1. [协议核心与机器可读合同](2026-07-20-protocol-core-contracts.md)
   - 重写教程优先的 `SKILL.md`。
   - 增加 ThemeBrief、TargetResearch、TargetMap、CoverageContract、AcceptanceReport 五类合同及验证入口。
   - 把 WorkBuddy、TRAE CodeDrobe 和 TRAE VSIX 资料整理成案例。
   - 不改变现有 Provider、模板、Registry 绑定或 apply/restore 行为。

2. [十套本地 CC0 主题库](2026-07-20-local-cc0-theme-library.md)
   - 建立十套规范化 Theme Pack。
   - 使用 GPT Image 2 为每套生成一张 hero；纹理和预览由本地确定性脚本生成。
   - 保留六个旧预设作为隐藏兼容入口。
   - 为所有公开主题资产记录 `CC0-1.0`、生成来源、提示词摘要和校验和。

3. [自主验收、隐私证据与跨 Agent 入口](2026-07-20-autonomous-acceptance-agent-entries.md)
   - 固化最多三轮、先恢复后修复、资格与交付分离的协议检查器。
   - 增加隐私快照处理和 AcceptanceReport 生成。
   - 增加十个行为场景、TRAE 与 WorkBuddy 薄入口示例。
   - 验证最终状态只能是 `passed-and-active`、`restored-after-failure` 或 `blocked-before-mutation`。

## 执行顺序与门禁

- 必须按 `1 -> 2 -> 3` 执行；后一个计划只能依赖前一个计划已提交的公开接口。
- 每个任务先写失败测试，再做最小实现，再运行目标测试并单独提交。
- 每份计划结束时运行 `npm.cmd test` 和 `npm.cmd run check`。
- 在任何真实目标软件上执行 experimental 修改前，必须另行获得用户授权；实施这些计划本身不授权实机修改。
- WorkBuddy `5.2.6` 和 TRAE SOLO CN `0.1.36` 的现有 CodeDrobe 绑定、CSS 模板和恢复路径保持不变。
- 十套主题资产采用 `CC0-1.0`；根代码许可证保持现状，除非用户另行决定。

## 总完成条件

- 任一具备最低能力的本机工程型 Agent 能从一句话请求进入统一状态机。
- 五类合同均可被 CLI 验证，错误包含稳定错误码和字段路径。
- 主题库列出十套完整 Theme Pack，十张 hero 均由 GPT Image 2 生成，所有资产通过校验和、尺寸、隐私和对比度检查。
- 十个协议行为场景全部通过，且旧 Provider 单元测试无回归。

## 设计覆盖自检

| 设计要求 | 实施位置 |
|---|---|
| 教程优先、工具可选、单一核心 | 计划 1 Tasks 3-4 |
| 五类机器可读合同 | 计划 1 Tasks 1-2 |
| 官方入口、成熟项目、许可证、成功可能性、风险、回滚 | 计划 1 Task 3 `target-research.md` |
| CodeDrobe 四个 adapter 优先作为候选 | 计划 1 Task 3 |
| Paint stack、十一项 surface、稳定 landmarks | 计划 1 Tasks 1、3 |
| 三种主题来源与参考图安全再生成 | 计划 1 Task 3、计划 2 Task 6 |
| 五浅五深完整 Theme Pack | 计划 2 Tasks 1-5 |
| GPT Image 2 十张 hero 与 CC0 | 计划 2 Tasks 3-5 |
| 最多三轮、先恢复后修复 | 计划 3 Task 1 |
| 资格、两次恢复、最终重新应用 | 计划 3 Tasks 1、2、6 |
| 截图、交互、对比度与页面矩阵 | 计划 3 Task 6 |
| 隐私快照和瞬时截图删除 | 计划 3 Task 3 |
| 十个黑盒行为场景 | 计划 3 Task 4 |
| TRAE、WorkBuddy 薄入口 | 计划 3 Task 5 |
| WorkBuddy 与 TRAE 稳定路径零回归 | 三份计划的 Global Constraints 与收尾审计 |
