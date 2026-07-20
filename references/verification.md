# 验证矩阵与恢复

## 页面矩阵

检查欢迎页、普通会话、长会话、表格、代码/引用、菜单、弹窗、设置、恢复后和最终重应用。

## 技术检查

技术结果同时覆盖 compatible、installed、themeId、stylePresent、missing、warnings、horizontalOverflow 与 restored。

## 截图

截图只用于瞬时检查；含真实会话内容的截图验收后删除，除非用户同意保留脱敏版本。

## 输入但不发送

输入测试文字但不发送，检查文字、光标和焦点环，再全选清空；不得触发外部操作。

## 滚动

滚动长会话和代码表面，检查横向溢出。

## overlay

打开并关闭菜单和 overlay。

## settings

打开并关闭 settings。

## 对比度

检查按钮、链接、下拉和正文/控件/焦点对比度。

## 两次恢复

资格闭环必须 restore 后验证原版，再执行 repeated restore 验证幂等性。最终交付前重新 apply、重跑矩阵，并将主题保持启用。
