# 故障诊断与停止条件

## 十个故障码

按 `PROVIDER_UNAVAILABLE`、`VERSION_MISMATCH`、`DOM_INCOMPATIBLE`、`PAINT_STACK_WRONG`、`CONTRAST_FAILED`、`INTERACTION_FAILED`、`OVERLAY_FAILED`、`OVERFLOW_FAILED`、`RESTORE_FAILED`、`UNSUPPORTED_SURFACE` 分类记录证据。

## 每轮只修一个根因

每轮失败保存收据、脱敏 DOM 快照和诊断；先恢复原版并确认，再只修一个根因。可调整稳定选择器、paint stack、阅读面、对比度、条件上下文、composer 或 overlay，不得叠加页面补丁。

## 先恢复后修复

不得改安装文件、关闭安全机制、使用脆弱选择器，或在恢复失败后继续 apply。恢复失败时保留备份、日志和收据，报告阻塞。

## 第三轮停止条件

三轮均未通过时，恢复原版并停止；输出已证实阻塞、尝试记录和下一种可行 Provider，而非宣称部分成功。
