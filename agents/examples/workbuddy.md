# WorkBuddy 薄入口示例

这是宿主入口格式示例，不代表已完成 WorkBuddy 宿主集成或实机验证。入口应定位仓库根目录的 `SKILL.md`，并把请求原样交给 `cross-agent-theme`。

## 最低能力

宿主必须提供：文件读写、命令执行、网络研究、截图/窗口交互和审批能力。任一能力缺失时，由 Skill 输出 `blocked-before-mutation`，不得修改目标软件。

## 用户请求

使用 cross-agent-theme，把目标软件换成主题库里的樱花玻璃；按 SKILL.md 自主研究、申请必要授权、完整验收和恢复测试，成功后保持主题启用。
