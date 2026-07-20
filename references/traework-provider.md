# CodeDrobe traework Provider

## Status and exact scope

`experimental` after one complete real-machine loop on 2026-07-20. This result is limited to:

- TRAE SOLO CN `0.1.36`, internal build `2.3.55112`
- Code-OSS `1.107.1`, commit `ce5758dc0e2ac57402cf51668d6aa665ef545b7f`
- Windows 11 25H2, build `26200.8655`
- CodeDrobe `0.6.1`, provider app id: `traework`, explicit CDP port `9338`

Treat every other TRAE product, version, operating system, port, or renderer layout as `research-required` until it passes its own loop.

## Entry, project maturity, and license

TRAE officially documents built-in themes, More Themes, marketplace extensions, and local VSIX installation:

- <https://docs.trae.cn/ide_ide-settings>
- <https://docs.trae.cn/ide_manage-extensions>

Those official entries do not expose the proprietary SOLO workspace paint stack needed for full visual reuse. The verified path therefore reuses CodeDrobe's existing `traework` adapter; it does not add a generic injector or modify TRAE installation files.

CodeDrobe Core and CodeDrobe Skills are mature reusable GitHub projects pinned here at Core `0.6.1`. Both are Apache-2.0; the required license and notice are preserved in `third_party/codedrobe/` and `THIRD_PARTY_NOTICES.md`:

- <https://github.com/CodeDrobe/core>
- <https://github.com/CodeDrobe/skills>

The separate native VSIX candidate remains failed and inactive. See [trae-vsix-provider.md](trae-vsix-provider.md); do not silently fall back to it.

## Paint stack and target mapping

Use one shared `ThemeBrief`, but generate TRAE-only selectors in `traework.css`:

- shell: `body.solo-lite`, `#root`, `#solo-lite-root`
- sidebar: `.task-list-base`, `.task-list-panel`
- workspace/home canvas: `.panel-content`
- conversation canvas: `.solo-lite-chat-panel-container`
- message scroller and reading layer: `.virtualized-message-list-view__scroller`, `.markdown-renderer`
- composer/editor: `.messageInputContainer`, `.chat-input-v2-input-box-editable[contenteditable='true']`
- code surface: `.markdown-table*`, `.code-block*`
- overlay/settings: `.monaco-menu-container`, `.solo-lite-settings-overlay`, `.solo-lite-settings-content`

The bottom canvas owns the hero and texture. Messages, tables, code blocks, and the composer use independent reading surfaces. The composer shell alone owns border, shadow, and focus ring; the inner contenteditable stays transparent and borderless.

The inspected renderer had no Shadow DOM or canvas blocking these required surfaces. `#root` and the main layout create isolation contexts; the sidebar creates a transformed stacking context; menus and settings render above the workspace.

## Coverage Contract and evidence

The final candidate passed real visual checks for Work, Code, and Design welcome pages; ordinary and long conversations; messages; composer input, focus, and clearing; table, fenced code, and inline code; menu overlay; settings; scrolling; and horizontal overflow. CodeDrobe reported `pass=true`, no missing requirements, no warnings, and `horizontalOverflow=false` on the applied renderer.

The contract keeps optional surfaces conditional. Table and fenced-code contexts are separate, so a page containing only one does not falsely require the other.

Final apply receipt:

`runtime/operations/2026-07-20T02-47-06-138Z-636844b7-87c0-4c13-a104-84eb9d92c87f/receipt.json`

Privacy-preserving DOM snapshots are under:

`runtime/research/traework-0.1.36-win32-2026-07-20/experimental/`

The final candidate's closed-loop sample is 1/1. Both restore checks are 2/2 and returned `renderer.restored=true`; their snapshots report `installed=false`. This is a version-bound experimental result, not a population success rate. Earlier development candidates exposed contrast and contract defects and were restored immediately; do not count them as verified releases.

## Risk and rollback

Risks are DOM/version coupling, incomplete future proprietary-surface coverage, an explicit CDP-port dependency, and renderer-only scope. Electron-rendered content is covered; the Windows system title bar and other native window chrome are not CSS surfaces and must not be advertised as themed.

Before apply, keep the generated receipt and `restore.cmd`. Restore with:

`node scripts/theme.mjs restore --receipt <absolute-receipt> --json`

Require `renderer.restored=true`, confirm the managed style is absent, inspect the native appearance, and run the same command again. A receipt stores CodeDrobe's provider app id, so registry resolution must map `traework` back to the `trae` software target.
