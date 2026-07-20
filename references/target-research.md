# 目标研究与 Provider 路由

## 官方入口、成熟项目与许可证

先记录目标软件的官方主题 API、配置、插件或导入入口，再比较成熟项目。Provider 优先级是：官方 Theme API、官方插件/扩展、已有成熟 Provider、可验证开放 DOM/控件适配、专用平台 Provider、`research-required`。每条候选都必须记录其官方或项目 URL、维护状态、许可证、版本证据、权限、风险、回滚能力和估计依据。

## 版本证据与候选表

本仓库锁定 `@codedrobe/core@0.6.1`；本地包 `node_modules/@codedrobe/core/src/adapters/index.mjs` 公开 `codex`、`workbuddy`、`qoderwork`、`traework` 四个 adapter。它们是候选能力，不是目标版本成功证明，也不是目标操作系统、精确版本或闭环成功证明。

| 候选路径 | URL | 维护/许可证 | 版本证据 | 估计 | 依据、权限、风险与回滚 |
| --- | --- | --- | --- | --- | --- |
| CodeDrobe `codex` adapter | https://github.com/CodeDrobe/core | 本地锁定包；Apache-2.0 | Core `0.6.1` 的本地 adapter 索引 | unknown | 尚无本仓库 Registry 精确匹配和真实闭环；权限、风险与回滚需按目标研究。 |
| CodeDrobe `workbuddy` adapter | https://github.com/CodeDrobe/core | 本地锁定包；Apache-2.0 | Core `0.6.1`；Registry 记录 WorkBuddy `5.2.6` | medium | 候选需 CDP/渲染器访问；DOM 版本耦合、可能需重启；Provider restore 是回滚入口，详细证据见案例。 |
| CodeDrobe `qoderwork` adapter | https://github.com/CodeDrobe/core | 本地锁定包；Apache-2.0 | Core `0.6.1` 的本地 adapter 索引 | unknown | 尚无本仓库 Registry 精确匹配和真实闭环；不得据此修改目标。 |
| CodeDrobe `traework` adapter | https://github.com/CodeDrobe/core | 本地锁定包；Apache-2.0 | Core `0.6.1`；Registry 记录 TRAE SOLO CN `0.1.36` | medium | 需显式 CDP 端口；DOM/专有表面耦合且仅渲染器范围；Provider restore 是回滚入口，详细证据见案例。 |

## 成功可能性及依据

`high|medium|low|unknown` 仅是研究排序，不是支持等级。只有 Registry 精确匹配，且在真实目标上完成 `apply -> verify -> restore -> repeated restore`，才可提升为该版本的支持结论；否则保留 `research-required` 或 `experimental`。

## research-required

目标版本、操作系统、安装形态、权限或渲染边界未知时，生成 TargetResearch 后停止在只读研究或 inspect；不得把候选 adapter 当作通用注入器。
