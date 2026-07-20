# 软件主题换肤 Skill

让 AI Agent 按安全流程，为 WorkBuddy、TRAE 等软件研究、生成、应用、验收和恢复主题。

> 中文教程 · 10 套 CC0 主题 · 支持参考图生成 · 完整恢复门禁

## 快速开始

把仓库放到你的 Agent 能发现 `SKILL.md` 的位置，然后直接发送：

```text
使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃，并完成验收。
```

也可以提供一张参考图。参考原图默认只用于取色和视觉方向，Skill 会要求生成独立的最终主题资产，不会把原图直接打进主题包。

不同 Agent 的 Skill 发现目录和能力不同，本仓库不声称存在统一安装路径。宿主至少需要文件读写、命令执行、网络研究、截图或窗口交互及审批能力。

## 精选主题案例

以下图片是主题视觉预览，不是目标软件的真实实机验收截图。

<table>
  <tr>
    <td align="center"><a href="assets/presets/sakura-glass"><img src="assets/presets/sakura-glass/preview.webp" width="300" alt="樱花玻璃主题预览"><br><strong>樱花玻璃</strong></a></td>
    <td align="center"><a href="assets/presets/cloud-paper"><img src="assets/presets/cloud-paper/preview.webp" width="300" alt="云岚纸境主题预览"><br><strong>云岚纸境</strong></a></td>
    <td align="center"><a href="assets/presets/amber-study"><img src="assets/presets/amber-study/preview.webp" width="300" alt="琥珀书房主题预览"><br><strong>琥珀书房</strong></a></td>
  </tr>
  <tr>
    <td align="center"><a href="assets/presets/midnight-neon"><img src="assets/presets/midnight-neon/preview.webp" width="300" alt="午夜霓虹主题预览"><br><strong>午夜霓虹</strong></a></td>
    <td align="center"><a href="assets/presets/nebula-aurora"><img src="assets/presets/nebula-aurora/preview.webp" width="300" alt="星云极光主题预览"><br><strong>星云极光</strong></a></td>
    <td align="center"><a href="assets/presets/obsidian-gold"><img src="assets/presets/obsidian-gold/preview.webp" width="300" alt="黑曜鎏金主题预览"><br><strong>黑曜鎏金</strong></a></td>
  </tr>
</table>

[查看全部 10 套主题](assets/presets) · [查看主题注册表](registry/themes.json)

## 它能做什么

- 从本地主题库选择一套完整 ThemeBrief。
- 根据参考图生成新的安全主题资产。
- 为每个软件单独研究 DOM、控件、paint stack 和稳定 Provider。
- 在用户授权后执行资格应用、页面验证、交互验证和对比度检查。
- 验证恢复和幂等恢复，最终只交付明确终态。

## 工作流程

1. 选择主题库预设，或提供文字描述、参考图。
2. 研究目标软件、精确版本、官方入口和成熟 Provider。
3. 映射 paint stack，建立 11 个结构表面和 9 个页面的 Coverage Contract。
4. 经用户授权后进行最多三轮资格应用；每轮失败必须先恢复。
5. 资格通过后恢复两次，再最终应用并完成完整验收。

最终结果只能是：`passed-and-active`、`restored-after-failure` 或 `blocked-before-mutation`。

## 支持范围与安全边界

- ThemeBrief 可以跨软件复用，DOM 和控件映射必须按软件单独适配。
- 优先复用成熟 Provider；没有可靠入口时保持 `research-required`。
- 不创建万能注入器，不修改封闭 Shadow DOM、Canvas 或原生界面的不可控部分。
- 内容区完整覆盖不等于 Windows 原生标题栏等系统区域全部换肤。
- `renderer.restored=false`、恢复异常或证据缺失都会立即停止，不能宣称成功。
- 本仓库的 trace fixtures 用于协议一致性测试，不代表其他 Agent 的真实端到端运行结果。

## 文档入口

- [Skill 入口](SKILL.md)
- [自主执行流程](references/autonomous-workflow.md)
- [主题来源与参考图](references/theme-sources.md)
- [paint stack 与 Coverage Contract](references/paint-stack.md)
- [完整验证矩阵](references/verification.md)
- [安全与授权](references/safety.md)
- [故障排查](references/troubleshooting.md)

主题视觉资产按各主题目录中的 `license.json` 以 CC0-1.0 提供；代码和第三方改编说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 联系与反馈

- GitHub：[woshiwys07](https://github.com/woshiwys07)
- 问题与建议：[GitHub Issues](https://github.com/woshiwys07/cross-agent-theme-skill/issues)
- 微信：扫描下方公开二维码

<p align="center">
  <img src="assets/contact/wechat-qr.png" width="280" alt="微信联系二维码">
</p>
