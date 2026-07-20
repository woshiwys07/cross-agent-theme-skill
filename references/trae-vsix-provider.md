# Trae native VSIX research

## Status

`research-required` — Experimental Failed on 2026-07-19. There is no active
Software Registry binding for Trae.

This result applies only to:

- TRAE SOLO CN `0.1.36`
- internal build `2.3.55112`
- VS Code base `1.107.1`
- Windows 11 25H2, build `26200.8655`

Do not generalize it to other Trae products, versions, or operating systems.

## Official entry

Trae documents built-in Dark, Deep Blue, and Light themes and exposes More
Themes in IDE settings. It also documents installation from the Trae
marketplace, VS Code marketplace, and local VSIX files:

- <https://docs.trae.cn/ide_ide-settings>
- <https://docs.trae.cn/ide_manage-extensions>

The documented VS Code/Cursor settings import is not this Provider's path:
Trae warns that import replaces current settings and is not recoverable. This
research instead used an isolated user-data directory and an isolated extension
directory.

## Provider candidate and license

The candidate is a native, declarative VSIX color-theme Provider. It generates
one VS Code-compatible theme contribution with no activation entry, JavaScript,
native binary, or remote resource. Packaging uses pinned `@vscode/vsce@3.9.2`,
whose upstream license is MIT:

- <https://github.com/microsoft/vscode-vsce>
- <https://github.com/microsoft/vscode-extension-samples/tree/main/theme-sample>

No third-party Trae theme repository was copied. The generated theme package is
marked `UNLICENSED`; the Skill does not imply redistribution rights for user
supplied images or palettes.

## Experimental evidence

The candidate passed local generation and read-only inspection. The inspected
VSIX contained four files, one theme contribution, and no executable entry or
remote resource.

The isolated real apply loop did not pass:

1. Trae's native `--install-extension` process returned exit code `1`.
2. The extension directory and `extensions.json` nevertheless contained
   `cross-agent-theme.cross-agent-theme-sakura@1.0.0`.
3. A subsequent read-only native `--list-extensions --show-versions` returned
   exit code `0` but no extension output.
4. The isolated `settings.json` had not been created, so the theme was never
   selected.
5. Visible verification, normal restore, and repeated restore were therefore
   not reached.

The current receipt stores only the top-level error message; it dropped the
native stdout/stderr details. The exact reason for native exit code `1` is not
proven. Do not claim a numeric success rate from this single failed loop.

Evidence receipt:

`runtime/operations/2026-07-19T14-34-54-501Z-26aaf89d-7856-48bc-b8f1-60316ee08c0f/receipt.json`

## Risk and rollback

Known risks are VS Code-version coupling, incomplete coverage of proprietary
Trae surfaces, ambiguous native CLI state, and incomplete error diagnostics.

The main Trae profile was not modified: its color theme remained `Dark`, its
main extension directory did not contain the experimental extension, and no
Trae process was started. The exact isolated residue was moved out of the temp
runtime into the operation evidence directory at `isolated-residue`; it is no
longer active but remains recoverable for diagnosis.

Do not retry, register, or visibly launch this Provider without a new explicit
experimental approval. A future investigation must first retain native
stdout/stderr and explain the difference between the install exit code,
filesystem metadata, and empty extension listing.
