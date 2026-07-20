---
name: cross-agent-theme
description: Use when a user asks any AI Agent to create, apply, verify, replace, or restore a reversible software theme from a built-in preset, text description, reference image, or .codedrobe-theme package; requests one-click enable/restore; or needs target-software theme feasibility research. The executable MVP experimentally verifies Windows WorkBuddy 5.2.6 and TRAE SOLO CN 0.1.36 through CodeDrobe; every other target or version remains research-required until its Provider passes a real apply/restore loop.
---

# Cross-Agent Theme

Run the same `scripts/theme.mjs` CLI from Codex, Trae, Claude Code, WorkBuddy, OpenClaw, or another Agent that can read files and execute Node.js. Keep host-specific instructions outside the theme runtime.

## Complete workflow

1. Confirm target software, operating system, exact version, and theme source.
2. Check that the Agent can read local files, run Node.js, request approval, and inspect screenshots or ask the user to inspect them.
3. Discover before mutation:

   `node scripts/theme.mjs discover --software <name> --json`

4. Prepare exactly one source path:

```text
node scripts/theme.mjs prepare --software workbuddy --preset sakura --output <absolute-dir> --json
node scripts/theme.mjs prepare --software workbuddy --description "柔和的樱花主题" --output <absolute-dir> --json
node scripts/theme.mjs prepare --software workbuddy --image <absolute-image> --description "可选补充" --output <absolute-dir> --json
```

5. Inspect without changing the application:

   `node scripts/theme.mjs inspect --software workbuddy --theme <absolute-theme> --json`

6. Explain permissions, version coupling, restart risk, backup, and rollback. Read [safety.md](references/safety.md).
7. Apply and verify:

```text
node scripts/theme.mjs apply --software workbuddy --theme <absolute-theme> --json
node scripts/theme.mjs verify --software workbuddy --theme <absolute-theme> --json
```

8. Return the receipt plus generated `enable.cmd` and `restore.cmd`. Verify the welcome page, ordinary conversation page, sidebar, composer, input focus, text contrast, and horizontal overflow.
9. Restore and verify the original state:

   `node scripts/theme.mjs restore --receipt <absolute-receipt> --json`

10. Run the same restore command again. A repeated restore must be harmless before calling the loop complete.

## Safety gates

- Create the pending receipt and recovery entry before mutation.
- Never add `--restart-existing` without explicit approval. Tell the user to save unsent drafts before approving a restart, then also pass `--approve-restart`.
- Treat `renderer.restored=false`, missing style removal, broken input/navigation, or unreadable text as failure even if the command exits normally.
- Do not modify `app.asar`, installation directories, user databases, or remote resources.
- Stop adding page-specific selector patches. Mark an unstable route `Experimental Failed`.

Read [codedrobe-provider.md](references/codedrobe-provider.md) for the verified WorkBuddy path. For an unregistered target, complete the official-interface, mature-project, and feasibility/rollback research in [workflow.md](references/workflow.md); do not invent support.

TRAE SOLO CN `0.1.36` on the verified Windows build has a version-bound `experimental` CodeDrobe path; read [traework-provider.md](references/traework-provider.md) before using it. The separate isolated native VSIX experiment did not complete its loop and remains inactive; read [trae-vsix-provider.md](references/trae-vsix-provider.md) only when researching that legacy path.

## Continue in a new conversation

Read [continuation.md](references/continuation.md) for copy-ready prompts that add a built-in theme or research a new target without changing the verified WorkBuddy path.

## Compatibility verdicts

Keep these separate:

- Skill discovery: the host read `SKILL.md`.
- Execution compatibility: the host ran the shared CLI.
- Closed-loop compatibility: visible application, interaction checks, restore, and repeated restore all passed.
