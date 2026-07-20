---
name: cross-agent-theme
description: Use when a user asks any AI Agent to create, apply, verify, replace, or restore a reversible software theme from a built-in preset, text description, reference image, or .codedrobe-theme package; requests one-click enable/restore; or needs target-software theme feasibility research. The executable MVP experimentally verifies Windows WorkBuddy 5.2.6 and TRAE SOLO CN 0.1.36 through CodeDrobe; every other target or version remains research-required until its Provider passes a real apply/restore loop.
---

# Cross-Agent Theme

把主题视觉跨软件复用，把 DOM 或控件映射按目标软件单独研究。你是协议执行者；CLI 和 Provider 是可选工具，不是完成定义。

## Minimum host capabilities

确认本地文件读写、Node 或系统命令、网络研究、截图、窗口交互和用户审批均可用。缺少阻塞能力时输出 `blocked-before-mutation`。

## Required state machine

`UNDERSTAND -> CAPABILITY_CHECK -> THEME_SOURCE -> TARGET_DISCOVERY -> PROVIDER_RESEARCH -> PAINT_STACK -> CONTRACT_BUILD -> PREPARE -> INSPECT -> APPROVAL -> QUALIFY_APPLY -> VERIFY -> RESTORE -> REPEATED_RESTORE -> FINAL_APPLY -> FINAL_VERIFY -> DELIVER_ACTIVE`

先读 `references/autonomous-workflow.md` 的状态进入条件、输出合同和失败转移。按来源再读 `references/theme-sources.md`；未知目标读 `references/target-research.md` 和 `references/paint-stack.md`；申请授权及处理证据前读 `references/safety.md`；资格与最终验收读 `references/verification.md`；任何失败或协议错误读 `references/troubleshooting.md`。具体表格和故障处置只保留在这些 reference 中。

## Hard gates

- 只读研究、主题准备和 inspect 可以先做；第一次修改、重启或结束进程前必须获得明确授权。
- 未验证目标获批后最多三轮，每轮失败必须先恢复并证明原版，再只修一个根因。
- 不得修改安装目录、`app.asar`、用户数据库、安全机制或创建试图绕过目标差异的通用注入机制。
- 不得使用 `nth-child`、构建哈希类、中文文本选择器或脆弱深层子链。
- 不得自动发送消息或触发外部操作；输入测试文字后必须清空。
- 恢复失败立即停止。封闭 Shadow DOM、Canvas 或原生界面没有可靠入口时保持 `research-required`。

## Completion

资格阶段必须完成 apply、全矩阵 verify、restore、原版验证和 repeated restore。之后才允许 final apply 和 final verify，并默认保持主题启用。

最终只允许 `passed-and-active`、`restored-after-failure`、`blocked-before-mutation`。输出符合 `contracts/acceptance-report.schema.json` 的 AcceptanceReport。

## Existing evidence

只在版本精确匹配时参考 `references/case-workbuddy.md`、`references/case-traework.md` 和 `references/case-trae-vsix-failed.md`。案例不是其他软件或版本的成功证明。
