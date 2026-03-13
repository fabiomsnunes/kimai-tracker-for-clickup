# AGENTS.md — Kimai Browser Plugin (kimai-bp)

Instructions for AI coding agents operating in this repository.

## Process Documentation

Document every decision, every iteration, every dead end in the file PROCESS.md.
This is mandatory for all work in this repository — no exceptions.

## GitLab Skill (Mandatory)

This repository is hosted on GitLab. **Always load the `gitlab-skill`** before performing any task that involves GitLab functionality. This includes but is not limited to:

- Viewing, creating, or editing **issues** and merge requests
- Configuring or debugging **CI/CD pipelines** (`.gitlab-ci.yml`)
- Working with **repository settings**, branches, or tags
- Running or inspecting **pipeline jobs** and their logs
- Writing **GitLab Flavored Markdown** (GLFM) for issues, MRs, or wiki pages
- Creating or modifying **releases**
- Any interaction with the GitLab API or `glab`/`gh` CLI for this repository

Load the skill first, then follow its instructions for the task at hand. No exceptions.

## Versioning & Releases (MANDATORY)

**NEVER bump the version in `package.json` unless the user explicitly requests a new release.** Bumping the version triggers the `auto-tag` CI job, which creates a git tag, which triggers the full release pipeline (build, sign, package, publish). This is irreversible and must only happen on explicit user request.

- Do NOT bump `package.json` version as part of bug fixes, features, or any other work.
- Do NOT create git tags manually.
- Do NOT modify `updates.json` when tagging a new release. The CI/CD pipeline generates and updates this file automatically as part of the release process.
- Only bump the version when the user says something like "release", "bump version", "create a new release", or "tag a new version".

## CI/CD Pipeline Trust

The CI/CD pipeline for this project is mature and reliable. After pushing to `main` or merging an MR:

- **Do not wait** for pipelines to complete before moving on. Trust the process.
- The `auto-tag` job will create a version tag if `package.json` was bumped.
- The tag pipeline handles building, signing, packaging, and releasing automatically.
- Only investigate pipeline status if the user explicitly asks or if a previous push failed.

## Project Overview

Cross-browser extension (Chrome + Firefox) for Kimai time-tracking. Built with WXT + vanilla web components + TypeScript.
Injects Shadow DOM widgets into web pages for starting/stopping timesheets via the Kimai REST API.

## Tech Stack

- **Extension framework:** WXT (Vite-based, Manifest V3)
- **UI components:** Vanilla web components (`HTMLElement` + Shadow DOM)
- **Language:** TypeScript (strict mode)
- **Package manager:** pnpm
- **Testing:** Vitest (unit/integration) + Playwright (E2E)
- **Linting:** ESLint + Prettier
- **State:** @wxt-dev/storage for cross-context persistence, reactive state via storage watchers for UI

## Remote npm Skill (Mandatory)

**Always load the `remote-npm` skill** before running any npm, npx, pnpm, or Node.js command. Never run these directly on the host. The skill handles syncing files to a remote Docker host and executing commands there.

This project has no `ui/` subdirectory — the project root is the working directory. Set the environment variable to tell the skill:

```bash
export LOCAL_UI_DIR=.
```

This must be set before invoking the `remote-npm.sh` wrapper script so it syncs the project root instead of looking for a `ui/` directory.

## Commands

All commands below must be executed via the `remote-npm` skill (see above). Never run npm/pnpm/npx directly on the host.

### Build & Dev Commands

```bash
pnpm install                # Install dependencies
pnpm dev                    # Dev mode with HMR (Chrome + Firefox in parallel)
pnpm dev:chrome             # Dev mode targeting Chrome only
pnpm dev:firefox            # Dev mode targeting Firefox only
pnpm build                  # Production build (Chrome + Firefox sequentially)
pnpm build:chrome           # Production build for Chrome only
pnpm build:firefox          # Production build for Firefox only
pnpm zip                    # Build + create distributable .zip (both browsers)
pnpm postinstall            # WXT setup (runs automatically after install)
```

### Test Commands

```bash
pnpm test                   # Run all tests
pnpm test:unit              # Unit tests only (Vitest)
pnpm test:e2e               # E2E tests only (Playwright)
pnpm vitest run tests/unit/api/client.test.ts   # Run a single test file
pnpm vitest run -t "should stop active timer"   # Run tests matching name pattern
pnpm vitest --watch         # Watch mode for unit tests
```

### Lint & Format

```bash
pnpm lint                   # ESLint check
pnpm lint:fix               # ESLint auto-fix
pnpm format                 # Prettier format
pnpm format:check           # Prettier check without writing
pnpm typecheck              # TypeScript type checking (tsc --noEmit)
```

## Project Structure

```
src/
├── entrypoints/            # WXT entrypoints (auto-discovered)
│   ├── background.ts       # Service worker — all Kimai API calls go through here
│   ├── content.ts          # Content script — injects widgets into pages
│   ├── popup/              # Extension popup (index.html + main.ts)
│   └── options/            # Settings page (index.html + main.ts)
├── components/             # Shared vanilla web components (Shadow DOM)
├── lib/
│   ├── api/                # Typed Kimai API client
│   ├── storage/            # WXT storage definitions (cross-context state)
│   └── context/            # Page context analysis for "smart" widgets
└── assets/                 # Icons, static assets
tests/
├── unit/                   # Vitest unit tests (mirror src/ structure)
├── integration/            # Vitest integration tests
└── e2e/                    # Playwright browser extension tests
```

## Code Style

### TypeScript

- **Strict mode is mandatory.** Never use `any`; use `unknown` + type guards instead.
- Prefer `interface` for object shapes that may be extended; use `type` for unions, intersections, and computed types.
- All Kimai API responses must have corresponding type definitions in `src/lib/api/types.ts`.
- Use `as const` for literal objects and enums. Prefer string literal unions over TypeScript `enum`.

### Lit Components

- Every component extends `LitElement` and uses Shadow DOM (the default — never override `createRenderRoot()`).
- Use decorators: `@customElement`, `@property`, `@state`, `@query`.
- Define styles with `static styles = css\`...\``; never use inline `<style>` tags or external CSS files in components.
- Template markup uses `html\`...\`` tagged template literals.
- Component file exports exactly one component class.

```typescript
// Example component pattern
import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

@customElement('kimai-timer')
export class KimaiTimer extends LitElement {
  static styles = css`
    :host {
      display: block;
    }
  `;

  @property({ type: Number }) timesheetId?: number;
  @state() private _elapsed = 0;

  render() {
    return html`<span>${this._formatTime(this._elapsed)}</span>`;
  }

  private _formatTime(seconds: number): string {
    // ...
  }
}
```

> **Note:** The codebase was migrated from Lit to vanilla `HTMLElement`-based web components due to esbuild class field issues with Lit's `_$Ev` lifecycle. The Lit section above is retained for reference but all current components use vanilla `HTMLElement` with `attachShadow()`, `document.createElement()`, and inline `<style>` elements. No `innerHTML` is used anywhere — all DOM is built programmatically.

### Naming Conventions

| Entity             | Convention                              | Example                                    |
| ------------------ | --------------------------------------- | ------------------------------------------ |
| Custom elements    | `kimai-` prefix, kebab-case             | `kimai-timer`, `kimai-task-picker`         |
| Component classes  | PascalCase                              | `KimaiTimer`, `KimaiTaskPicker`            |
| Component files    | kebab-case matching element name        | `kimai-timer.ts`                           |
| Interfaces/Types   | PascalCase, no `I` prefix               | `TimesheetEntry`, `ProjectData`            |
| Private properties | Underscore prefix                       | `_elapsed`, `_handleClick`                 |
| Private methods    | Underscore prefix                       | `_formatTime()`, `_fetchData()`            |
| Constants          | UPPER_SNAKE_CASE                        | `MAX_RECENT_ENTRIES`, `API_TIMEOUT_MS`     |
| Storage keys       | camelCase                               | `kimaiBaseUrl`, `activeTimesheet`          |
| Message types      | PascalCase action verbs                 | `StartTimer`, `StopTimer`, `FetchProjects` |
| Test files         | `*.test.ts` alongside or mirroring src/ | `kimai-timer.test.ts`                      |

### Imports

- Group imports in this order, separated by blank lines:
  1. Node/browser built-ins
  2. Third-party packages (`lit`, `wxt`, `@wxt-dev/*`)
  3. Internal absolute paths (`~/lib/`, `~/components/`)
  4. Relative imports (`./`, `../`)
- Use WXT's `~/` path alias for all internal absolute imports.
- Prefer named exports. Default exports only for WXT entrypoint configs.

### Error Handling

- API calls: wrap in try/catch, return typed result objects `{ data, error }` — never throw across context boundaries (background <-> content script messaging).
- User-facing errors: display in the widget UI with actionable messages (e.g., "Connection failed. Check your Kimai URL in settings.").
- Log errors with `console.error` including context: `console.error('[kimai-bp:background] Failed to fetch projects:', error)`.
- Use a `[kimai-bp:<context>]` prefix for all log messages where context is `background`, `content`, `popup`, or `options`.

### Messaging (Background <-> Content/Popup)

- All cross-context communication uses typed message objects defined in `src/lib/messages.ts`.
- Background service worker is the single source of truth for API calls and timer state.
- Content scripts and popup never call the Kimai API directly.

### API Client

- All Kimai API interactions go through `src/lib/api/client.ts`.
- The client is only imported in `background.ts` — never in content scripts or popup.
- Every endpoint has a typed request/response pair.
- Auth token is read from `@wxt-dev/storage` — never hardcoded or passed in messages.

### Testing

- Unit tests go in `tests/unit/`, mirroring the `src/` directory structure.
- Test Lit components with `@open-wc/testing` utilities.
- Mock the Kimai API in tests using MSW (Mock Service Worker) or simple fetch mocks.
- E2E tests use Playwright with the extension loaded via `BrowserContext`.
- Test file naming: `<source-file>.test.ts` (e.g., `client.test.ts` for `client.ts`).
- Prefer `describe`/`it` blocks with clear, behavior-focused test names.

### Git

- Conventional commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.
- One logical change per commit.
- Branch naming: `feat/description`, `fix/description`, `refactor/description`.
- **Fork-based workflow (MANDATORY):** When working on issues, always create a fork and submit changes via a Merge Request. Never push directly to the main repository. Use the `gitlab` skill to create forks and MRs.
- **After finishing a feature or merging an MR**, always switch back to `main` and pull the latest from the remote (`git checkout main && git pull`). Never start new work from a stale feature branch.
