# Continue development in a new conversation

Open the repository as the workspace, attach any reference image again, and state the exact target software, operating system, and version. Do not rely on the previous chat history.

## Add one built-in theme

Copy this prompt:

```text
继续开发 cross-agent-theme Skill，继续增加一个内置主题；不新增软件适配器，也不要修改现有 WorkBuddy 稳定路径。

新主题名称：<名称>
风格描述：<颜色、字体、材质、氛围>
参考图：<重新上传或填写绝对路径>

先读取 SKILL.md、references/safety.md、现有 assets/presets 和测试。新增主题必须沿用当前 ThemeBrief 和 prepare 流程；先写失败测试，再增加 preset。生成后检查正文、次要文字、代码块、输入框、按钮和侧栏的可读性，并运行 node --test 与 Skill 校验。不要应用到软件，除非我明确批准实机验证。
```

主题只需要增加或修改：

- `assets/presets/<theme>.json`
- 与该主题直接相关的测试
- 用户明确授权公开的本地图片资产

不要把 `runtime/`、回执、日志、截图或绝对路径提交到 Git。

## Support one more target software

Copy this prompt:

```text
继续开发 cross-agent-theme Skill，继续支持一个新的目标软件，但本轮只研究并验证这一个目标；不要修改现有 WorkBuddy 稳定路径，也不要创建万能注入器。

目标软件：<名称>
操作系统和版本：<精确版本>

默认流程：第一步检查官方 Theme API、插件、配置或导入入口；第二步搜索 GitHub、官方扩展市场和社区中的成熟项目并核对许可证与当前版本；第三步比较成功证据、权限、版本耦合、备份、验证和回滚。优先绑定成熟 Provider；没有成熟路径则保持 research-required。

只有在我批准 experimental 实机操作后，才允许新增该软件的最小 Provider binding。必须先写失败测试，并完成 discover、prepare、inspect、apply、verify、restore、重复 restore 闭环；任何一步失败都记录原因并停止扩展。
```

## Resume an interrupted real-machine run

Copy this prompt and attach the latest receipt:

```text
继续上一次 cross-agent-theme 实机验证。先读取 SKILL.md 和我提供的 receipt.json，只做只读 inspect，确认目标软件、版本、Provider、端口和当前主题状态。不要假设上一次操作成功，不要重新应用主题。先告诉我现在可以安全执行 verify、restore，还是必须停止。
```

The acceptance order remains `discover -> prepare -> inspect -> apply -> verify -> restore -> repeated restore`. A generated theme file without the visible and reversible loop is not a completed target.
