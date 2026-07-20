# Paint Stack 与 TargetMap

## 根节点

逐目标定位应用根节点、shell、sidebar、workspace、home 与 conversation。

## 底层画布

hero/texture 只归属底层画布，不能覆盖消息、代码或输入阅读面。

## 阅读层

messages、表格、代码、引用和输入框必须各有独立阅读面。

## composer-editor 分工

composer 外壳独占边框、阴影和焦点环；内部 editor 保持透明、无边框、无 outline。

## stacking context

记录每个 stacking context 和 overlay/settings 的可达性。

## Shadow DOM

记录 Shadow DOM 的可达性；封闭 Shadow DOM 若无官方入口或专用 Provider，必须停止并报告边界。

## Canvas

记录 Canvas 的可达性；Canvas、Qt、WPF、Flutter 或原生窗口若无官方入口或专用 Provider，必须停止并报告边界。

## 原生边界

系统标题栏、原生菜单栏和其他非渲染器表面不得宣传为已换肤。TargetMap 仅适用于被研究的单一软件和版本，禁止复制案例选择器或使用 `nth-child`、构建哈希类、文本选择器、深层脆弱链和页面补丁堆积。
