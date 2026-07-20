# Task 1 合同 Schema 与验证器报告

## 实现内容

- 新增五份 JSON Schema（Draft 2020-12），每份顶层均禁止未声明字段。
- 新增 `src/contracts.mjs`，导出 `CONTRACT_KINDS`、`validateContract`、`assertContract` 与 `readAndValidateContract`。
- 使用固定版本 `ajv@8.20.0` 编译并验证 Schema；未知合同类型抛出 `ThemeSkillError`，错误码为 `CONTRACT_KIND_UNKNOWN`。
- 新增最小完整合同夹具和四项合同验证测试。

## TDD 记录

### RED

命令：`node --test test/contracts.test.mjs`

关键输出：`Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../src/contracts.mjs'`。

这符合预期：测试在实现验证器前因目标模块不存在而失败。

### GREEN

命令：`node --test test/contracts.test.mjs`

关键输出：4 个测试通过，`pass 4`、`fail 0`。

## 完整测试

命令：`npm.cmd test`

结果：66 个测试通过，0 个失败；命令退出码 0。

## 文件列表

- `contracts/theme-brief.schema.json`
- `contracts/target-research.schema.json`
- `contracts/target-map.schema.json`
- `contracts/coverage-contract.schema.json`
- `contracts/acceptance-report.schema.json`
- `src/contracts.mjs`
- `test/contracts.test.mjs`
- `test/fixtures/contracts/valid-contracts.json`
- `package.json`
- `package-lock.json`

## 自检

- 所有五类合同均能通过夹具验证。
- `theme-brief` 缺失必填字段时产生稳定的 JSON 路径。
- `acceptance-report.finalStatus` 不在枚举中会被拒绝。
- 未知合同类型使用稳定错误码拒绝。
- 未改动 Provider、CSS 模板或软件 Registry。

## 顾虑

- 无。PowerShell 执行策略会阻止 `npm` 的 `.ps1` 包装器，因此完整测试使用等价的 `npm.cmd test` 成功运行。
