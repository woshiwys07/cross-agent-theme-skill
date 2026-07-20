# 在新对话中继续开发

在新对话中打开本仓库作为 workspace，重新附上参考图，并说明目标软件、操作系统和精确版本。不要依赖上一段对话历史。

## 扩展固定主题库

当前发布面是固定十套 canonical Theme Pack，不接受默认追加第十一套。若确有产品需求，必须先为第十一套提出显式版本升级与 Registry 策略，包括兼容边界、迁移方式和回滚方式；经评审确认后才能修改发布目录与测试。

这意味着不得继续使用旧式平铺 preset，也不得只复制一个主题文件就宣称完成。新的正式 Theme Pack 必须保留目录化资产、ThemeBrief、许可和可复现派生证据，并沿用 `prepare` 与合同校验流程。

## 继续支持一个新的目标软件

复制下面的提示词：

```text
继续开发 cross-agent-theme Skill，继续支持一个新的目标软件，但本轮只研究并验证这一个目标；不要修改现有 WorkBuddy 稳定路径，也不要创建万能注入器。

目标软件：<名称>
操作系统和版本：<精确版本>

先检查官方 Theme API、插件、配置或导入入口，再搜索官方扩展市场、GitHub 和当前社区证据，核对许可证和精确版本。比较成功证据、权限、版本耦合、备份、验证与回滚，优先绑定成熟 Provider；没有通过真实闭环的路径保持 research-required。

只有我明确批准 experimental 实机操作后，才允许增加最小 Provider binding。先写失败测试，完整执行资格（qualification）验证；通过后依次 restore、验证原版、repeated restore 验证幂等、final apply，最后按完整页面与交互矩阵执行 final verify。任何恢复失败都立即停止，且不得修改现有 WorkBuddy 稳定路径。

只允许产出 passed-and-active、restored-after-failure 或 blocked-before-mutation 三种合法终态。没有可核验的真实证据就不能宣称完成。
```

完整状态机、授权门禁和三轮限制见 [自主工作流](autonomous-workflow.md)；页面、交互、恢复和证据矩阵见 [验证规范](verification.md)。

## 参考图工作流

`--image` 只表示本地参考源。当前版本要求宿主通过 Image2 等安全图像生成能力，依据参考图重新生成可公开使用的最终 hero，再通过 `--hero-image` 显式传入；原始参考图不得直接进入 Provider 包、generator 或发布目录。CLI 先建立唯一 reference session，palette 只读取与 snapshot size/SHA-256 对应的一次性 verified bytes，原 `imagePath` 仅作 source 描述；复用比较仍绑定同一 snapshot SHA-256。全部资产限制为正 size、最大 64 MiB，每遍精确读取声明 size 并执行边界探针和稳定 fstat。bytes 不得进入 ThemeBrief 或 generator。受信任 output root 内提交前保存旧 final size/hash 并备份；只有确认恢复后的 final hash 等于旧资产才删除 backup，连续恢复失败时保留并报告 backup。session cleanup 最多自动尝试 3 次并在持续失败时报告根路径。保证范围止于 prepare 调用期间，不承诺返回路径抵抗之后的外部任意改写。

当前版本完全不支持原图直用。未来若要增加该能力，必须设计独立授权流程，并同时记录权利证明、隐私风险与再分发范围，不能复用“参考图再生成”的默认授权。

## 恢复被中断的实机流程

复制下面的提示词并附上最新 receipt：

```text
继续上一次 cross-agent-theme 实机验证。先读取 SKILL.md 和我提供的 receipt.json，只做只读 inspect，确认目标软件、版本、Provider、端口和当前主题状态。不要假设上次操作成功，也不要重新应用主题。先判断现在能安全执行 verify、restore，还是必须停止。
```

恢复中断流程不能跳过资格证据。恢复安全状态后仍需执行 restore、原版验证、repeated restore、final apply 和完整 final verify；只有与 [验证规范](verification.md) 一致时才能进入三种终态之一。
