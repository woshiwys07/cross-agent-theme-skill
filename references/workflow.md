# Unified workflow

这是兼容入口；请先阅读按阶段组织的 [autonomous-workflow.md](autonomous-workflow.md)，再按其中的 reference 路由继续。

## Registered target

1. Discover the exact target and Provider.
2. Normalize a preset, description, or image into a ThemeBrief.
3. Generate a Provider-native package.
4. Inspect without mutation.
5. Explain version and process risks.
6. Apply without restart when possible.
7. Verify technical state and visible pages.
8. Save the receipt and one-click entries.
9. Restore once and verify the original state.
10. Reapply only after restore succeeds.

## Unregistered target

Do not immediately say unsupported. Complete these steps first:

1. Check official theme APIs, plugin systems, configuration and import formats.
2. Search GitHub, official extension stores and current community evidence; inspect license and active-version support.
3. Compare feasible paths by success evidence, required permissions, version coupling, verification and rollback.

Prefer an existing mature Provider. If no Provider binding has passed a real apply/restore loop, report `research-required` or `experimental`; do not invent an adapter on the user's machine.

## Reference images

Keep the original local file. Record its source and redistribution rights. Local palette extraction supports PNG, JPEG, WebP and GIF. Use model vision only when the current host actually exposes image understanding; otherwise ask the user to describe typography, composition and mood.
