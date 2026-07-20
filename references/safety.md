# 安全、授权与恢复

## 授权范围与撤销

- 只读研究、ThemeBrief、prepare 和 inspect 可以先完成；首次真实 apply、重启或结束进程前必须取得明确授权。
- 总授权只覆盖三轮内已声明的 Provider 操作，不覆盖安装目录修改、安全降级或外部发送。
- `approval-revoked` 不可逆：不得重新授权同一 trace，不得继续 repair、apply 或其他事件。修改前撤权只能收束为 `blocked-before-mutation`。
- 如果撤权时已经发生修改，立即停止并如实交接。当前 trace 合同没有“修改后撤权再恢复”的有效分支，不得伪造终态或擅自扩张授权。

## Provider 与目标边界

- 固定 Provider 版本，不使用运行时 `latest` 依赖；版本与已验证证据不匹配时停止。
- 每次修改前创建 pending receipt，保存 Provider 原始输出、错误细节、备份和声明的回滚方法。
- 不修改 `app.asar`、安装目录、用户数据库或安全机制；不执行主题 JavaScript、远程 CSS、`@import` 或未知网络资源。
- CodeDrobe CDP 连接只限 loopback；封闭 Shadow DOM、Canvas 或原生表面没有可靠入口时保持 `research-required`。

## 隐私证据与截图

- DOM/控件证据落盘前调用 `sanitizeEvidence()`；它只保留允许的结构字段，不得把原始文本、表单值、链接、媒体源、accessible name、绝对路径或身份信息提交到仓库。
- 截图只能写入本次 Agent 独占、受信任且不会被其他进程替换的临时目录。调用 `removeTransientScreenshots(files, { trustedRoot })` 时必须显式传入该临时目录作为 `trustedRoot`；函数只接收根目录内的明确图片文件列表，不接收根目录本身、外部路径、其他扩展名、glob、递归枚举、符号链接或 junction。所有目标完成两遍校验后才允许删除，避免部分删除。
- 截图默认删除：验收结束调用清理函数且不设置 `retainApproved:true`。只有用户明确批准保留时才可保留脱敏副本；不得把真实聊天截图、receipt、日志或 AcceptanceReport 提交到公共仓库。

## 参考资产 staging 边界

- 参考图工作流会先同时打开 reference 与全部最终 hero/texture 的 `FileHandle`，再从这些句柄取得身份和内容快照。每次读取前后都比较可用的 dev/ino/size/mtime/ctime，累计读取字节必须等于起始 size，并要求基线、快照和验证三遍读取的散列一致；每个最终资产从同一个已打开句柄边计算 SHA-256 边写固定安全文件名，所有短写都必须循环补齐，零字节写入立即失败。
- staging 使用新建的唯一普通目录以减少碰撞，但 Windows 上的 `chmod` 或默认 ACL 不是隔离保证，也不作为安全门禁。staged 文件关闭后必须重新计算实际 size/SHA-256；与流式结果不同、读取期间增长/截断/原地改写，或 reference 与最终资产同路径、同身份、同内容时，全部删除 staging 并稳定拒绝。
- generator 接收 `{path,name,mediaType,size,sha256}` snapshot metadata 和不含 `imagePath` 的 `generated-image` ThemeBrief。WorkBuddy/TraeWork 先把 staged source 写入项目资产目录内的唯一临时文件，对临时目标实际重算 size/SHA-256，精确匹配后才 rename 为最终 hero/texture，并再次复核最终文件；不匹配时删除临时文件且最终路径不得出现坏内容。
- 无论 generator 或 Provider prepare 成功还是失败，CLI 都必须在 `finally` 中清理 staging。清理只有在 `rm` 成功后才标记完成；瞬时失败必须允许重试，不能因一次失败永久跳过后续清理。

## 输入与外部动作禁令

- 输入探针只能“输入但不发送”，检查后必须全选并清空；不得按发送快捷键。
- 禁止自动发送消息、提交表单/代码/工单、支付/购买、删除远端内容、安装扩展、登录/登出、改密码/权限/账号/同步或触发任何对外副作用。
- 弹窗和设置验证只允许打开、读取、移动焦点和安全关闭；遇到确认、提交或付费入口立即返回。

## 恢复失败门禁

- 资格失败或部分 apply 后，只能执行已声明的 Provider restore；成功必须有原版视觉、根标记消失和核心导航/输入可用的证据。
- `renderer.restored=false`、恢复异常或恢复证据缺失都等同 `restore-failed`。记录后立即停止，禁止继续 repair、apply、final apply 或任何 delivery 事件。
- 恢复失败时保留唯一备份、pending receipt、Provider 原始输出和日志供人工处理；不得声称 `restored-after-failure`，也不得为了“完成报告”伪造三种终态。
- 首次恢复成功后还要执行 repeated restore 并证明幂等；只有两次恢复均通过才允许最终重新应用。
