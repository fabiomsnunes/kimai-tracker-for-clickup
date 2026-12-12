# AGENTS.md

Chrome/Brave extension (WXT, TypeScript, no UI framework) that tracks Kimai time from
ClickUp. Hosted on GitHub (`fabiomsnunes/kimai-tracker-for-clickup`).

- **Only the background calls Kimai.** Pages send messages (`src/lib/messages.ts`); the
  `Api` message is limited to the paths in `ALLOWED_PATHS` (`src/lib/api.ts`).
- **Storage keys are kept across versions** (`src/lib/storage.ts`): renaming one loses the
  user's URL, token or remembered lists on update.
- **ClickUp selectors** live in `src/lib/clickup.ts` only.
- **Look:** our own (the icon's green, rounded cards, round start/stop buttons), never a
  copy of another tracker. Light and dark follow `prefers-color-scheme` through the
  `--kt-*` variables in `src/ui/theme.ts`; no hard-coded colours in pages. Shared styles and
  pickers in `src/ui/`.
- **Checks before a PR:** `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test:unit
  && pnpm build:chrome` (the same as CI). For UI changes, load `.output/chrome-mv3` in a
  browser against a real Kimai and look at it.
- **Releases:** a `v*` tag builds the zip (`.github/workflows/release.yml`). Bump
  `package.json` and tag only when asked.
