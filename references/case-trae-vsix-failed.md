# TRAE 原生 VSIX 失败案例

这是目标软件案例，不是通用选择器、通用 Provider 或其他版本的成功证明。

## Experimental Failed

本案例仅引用 [trae-vsix-provider.md](trae-vsix-provider.md)。TRAE SOLO CN `0.1.36` 的隔离 VSIX 实验虽然通过生成和只读检查，但 `--install-extension` 返回退出码 `1`；随后扩展元数据存在、`--list-extensions --show-versions` 无输出、`settings.json` 未创建，因此未选中主题。

## 未完成闭环的原因

可见验证、正常 restore 和 repeated restore 均未到达，且收据未保留 native stdout/stderr，无法证明退出码的确切原因。该路径保持 `research-required`，不得重试、注册或可见启动，除非取得新的明确实验授权并先补足诊断证据。
