# 统一工作流入口

本文只提供兼容入口，不复制另一套简化状态机。协议状态、授权门禁、三轮限制与 reference 路由以 [自主工作流](autonomous-workflow.md#状态到-reference-文件) 为准；页面、交互、证据和恢复验收以 [验证规范](verification.md) 为准。

## 已注册目标

执行顺序不可缩减：发现精确目标与 Provider，建立 ThemeBrief 和目标合同，prepare 与只读 inspect，取得授权后执行资格（qualification）apply 与完整资格验证；随后 restore 并验证原版，再执行 repeated restore 证明幂等。两次恢复均通过后才允许 final apply，之后必须按完整矩阵执行 final verify，并确认主题保持启用。

流程只能收束为 `passed-and-active`、`restored-after-failure` 或 `blocked-before-mutation`。生成主题文件、单次截图、`stylePresent=true` 或只执行一次 restore 都不等于完成。

## 未注册目标

不要立即声称支持，也不要在用户机器上临时发明适配器。先核对官方 Theme API、插件系统、配置和导入格式，再调查官方扩展市场、GitHub 与当前社区证据，并逐项比较许可证、精确版本证据、权限、验证能力和回滚路径。

优先采用已有成熟 Provider；没有真实 apply、资格验证、restore、原版验证、repeated restore、final apply 与 final verify 闭环的目标必须保持 `research-required` 或 `experimental`。

## 参考图

`--image` 是参考源，不是最终资产。当前版本必须由宿主安全再生成新的 hero，并用 `--hero-image` 传入；原图直用不受支持，参考图与最终 hero 为同一文件时必须停止。详见 [主题来源](theme-sources.md) 与 [安全边界](safety.md)。
