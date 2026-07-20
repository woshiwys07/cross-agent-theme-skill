# 自主换肤工作流

## 最低能力

开始前确认 Agent 能读写当前任务目录、运行本地命令、访问已授权的网络与目标软件、截图，并能向用户请求授权。缺少关键能力时，输出 `blocked-before-mutation` 和交接步骤，不进行修改。

## 状态机

按 `UNDERSTAND -> CAPABILITY_CHECK -> THEME_SOURCE -> TARGET_DISCOVERY -> PROVIDER_RESEARCH -> PAINT_STACK -> CONTRACT_BUILD -> PREPARE -> INSPECT -> APPROVAL -> QUALIFY_APPLY -> VERIFY -> RESTORE -> REPEATED_RESTORE -> FINAL_APPLY -> FINAL_VERIFY -> DELIVER_ACTIVE` 前进；每个阶段只读取所需 reference。

## 状态到 reference 文件

- `THEME_SOURCE` -> [theme-sources.md](theme-sources.md)
- `TARGET_DISCOVERY`、`PROVIDER_RESEARCH` -> [target-research.md](target-research.md)
- `PAINT_STACK`、`CONTRACT_BUILD` -> [paint-stack.md](paint-stack.md)
- `APPROVAL` -> [safety.md](safety.md)
- `VERIFY`、`RESTORE`、`REPEATED_RESTORE`、`FINAL_VERIFY` -> [verification.md](verification.md)
- 失败诊断 -> [troubleshooting.md](troubleshooting.md)

## 授权门禁

研究、生成和 inspect 是只读阶段；首次真实 apply、重启或结束进程前必须取得明确授权。

## 三轮限制

获得未注册目标的一次实验性总授权后，最多执行三轮 `apply -> verify -> restore -> repair`；每轮失败先恢复原版，只修一个根因。第三轮失败必须恢复并停止。

## 资格阶段

资格阶段证明主题可见、交互正常且可恢复：apply、全矩阵 verify、restore、原版验证、repeated restore 和幂等验证。资格结束时目标必须处于原版状态。

## 交付阶段

资格通过后重新 apply，执行终态全矩阵 verify，并保持主题启用。

## 三种终态

只报告 `passed-and-active`、`restored-after-failure` 或 `blocked-before-mutation`；不要使用模糊成功结论。
