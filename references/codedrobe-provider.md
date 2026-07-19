# CodeDrobe Provider

The MVP pins `@codedrobe/core@0.6.1` and uses only its exported APIs for discovery, DOM inspection, packaging, apply, screenshot verification and restore.

Target mapping:

- Software Registry id: `workbuddy`
- CodeDrobe app id: `workbuddy`
- Default CDP port reported by CodeDrobe: `9336`
- MVP validation target: Windows WorkBuddy 5.2.6

An installation-path miss with running WorkBuddy processes is a warning, not permission to invent a path. Prefer an already reachable CDP renderer. If CodeDrobe requires restarting the application, stop and request explicit approval.

Theme packages are declarative UTF-8 JSON. Keep separate CSS per target. Reject remote resources and JavaScript. Preserve CodeDrobe's raw probe, apply, verification and restore results in the operation receipt.

CodeDrobe support metadata is evidence, not proof for the current machine. Mark the target verified only after home, ordinary conversation, replacement, restore and repeated restore all pass.
