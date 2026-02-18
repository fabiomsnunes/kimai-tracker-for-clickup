# Process Log — Kimai Browser Plugin (kimai-bp)

This document records every decision, iteration, and dead end encountered during development.

---

## 2026-02-15 — Tech Stack Selection

### Project Goal

Build a cross-browser extension (Chrome + Firefox) that:

- Connects to a Kimai instance via its REST API
- Injects widgets into the current browser tab's page
- Lets the user start/stop time-tracking tasks
- Widgets are "smart" — auto-populating descriptions, tags, customer/project assignments based on page context

### Decision 1: Extension Framework — WXT

**Chosen: [WXT](https://wxt.dev/) (v0.20.x)**

#### Candidates Evaluated

| Framework                             | MV3     | Firefox | TS          | Content Script UI               | Bundler | Maintained       |
| ------------------------------------- | ------- | ------- | ----------- | ------------------------------- | ------- | ---------------- |
| **WXT**                               | Full    | Full    | First-class | Shadow Root, Integrated, IFrame | Vite    | **Actively**     |
| Plasmo                                | Full    | Full    | First-class | CSUI (Shadow DOM)               | Parcel  | Maintenance mode |
| Manual (webextension-polyfill + Vite) | Full    | Full    | Via @types  | Manual                          | BYO     | Stable           |
| CRXJS                                 | Partial | Partial | First-class | None                            | Vite    | **Unmaintained** |

#### Why WXT

1. **Actively maintained** — regular releases, Discord community, growing ecosystem with modules (`@wxt-dev/storage`, `@wxt-dev/i18n`).
2. **Built-in `createShadowRootUi()`** — purpose-built for injecting style-isolated widgets into arbitrary pages. CSS doesn't leak in either direction.
3. **True cross-browser** — single codebase generates per-browser builds (Chrome, Firefox, Edge, Safari). Manifest is auto-generated from file-based entrypoints.
4. **Vite-based** — HMR for all frameworks, fast dev reload, access to entire Vite plugin ecosystem, bundle analysis.
5. **Framework-agnostic** — works with Lit, React, Vue, Svelte, Solid, or vanilla.
6. **SPA-aware** — `wxt:locationchange` events handle single-page app navigation, critical for modern websites.
7. **Dev experience** — auto-opens browser with extension installed, `autoMount()` for dynamic DOM elements.

#### Why Not Plasmo

Plasmo's CSUI "export a component" pattern is elegant and has lower learning curve. However:

- **Maintenance risk** — appears to be in maintenance mode as of 2025. Little active development or maintainer activity. For a long-lived project, this is disqualifying.
- **Parcel bundler** — not Vite; limits ecosystem compatibility and plugin options.
- **HMR is React-only** — no hot reload for Lit/Svelte/Solid/Vue.

If Plasmo were actively maintained, it would be a close second.

#### Why Not Manual Setup (webextension-polyfill + Vite)

- **Highest complexity** — must build project structure, manifest generation, build pipeline, content script UI mounting, and cross-browser manifest variants from scratch.
- **No content script UI helpers** — Shadow DOM isolation, lifecycle management, and SPA-awareness must all be hand-rolled.
- WXT wraps this approach with sensible defaults and eliminates the boilerplate. No reason to go manual for a greenfield project.

#### Why Not CRXJS

- **Unmaintained** — maintainer stepped back, v2 never reached stable release.
- **Firefox support incomplete** — only partial in v2 beta.
- Not viable for new projects in 2025-2026.

---

### Decision 2: UI Framework — Lit

**Chosen: [Lit](https://lit.dev/) (~5 KB min+gzip)**

#### Candidates Evaluated

| Framework  | Bundle | Shadow DOM               | Reactivity              | DX               |
| ---------- | ------ | ------------------------ | ----------------------- | ---------------- |
| **Lit**    | ~5 KB  | **Native/default**       | Property-based          | Tagged templates |
| SolidJS    | ~7 KB  | Manual (~20 LOC wrapper) | Fine-grained signals    | JSX              |
| Preact     | ~5 KB  | Manual                   | VDOM + optional signals | JSX (React-like) |
| Svelte 5   | ~20 KB | Compiler option          | Runes                   | SFCs             |
| Vanilla WC | 0 KB   | Native                   | Manual                  | Verbose          |

#### Why Lit

1. **Shadow DOM is the default** — every LitElement automatically gets a shadow root. Style isolation is not bolted on; it's the fundamental architecture. For widgets injected into arbitrary pages, this is essential.
2. **Smallest meaningful framework** — ~5 KB. Content scripts load on every page visit; size matters.
3. **Built by Google's web components team** — battle-tested in Chrome extensions and Google products (YouTube, Chrome DevTools, etc.).
4. **`static styles = css\`...\``** uses `adoptedStyleSheets`, the most performant way to inject styles into shadow DOM. Stylesheets are shared across instances.
5. **Standard web components output** — zero framework lock-in. Each widget is a standard custom element usable anywhere.
6. **No JSX compiler needed** — simpler build pipeline for an extension. Tagged template literals (`html\`...\``) work directly.
7. **WXT has first-class Lit support** — well-documented integration path.

#### Why Not SolidJS

SolidJS was the strongest runner-up:

- Fine-grained signals (`createSignal`, `createEffect`) are ideal for a ticking timer — only the text node updates, not the whole component tree.
- JSX is more ergonomic than tagged templates for complex form UIs (dropdowns, autocomplete with filtering).
- ~7 KB is still very small.

However:

- Shadow DOM is not a first-class concept. You must manually create a shadow root, call `render()` into it, and inject `<style>` tags. The `solid-element` package exists but is less mature.
- The manual wiring adds ~20 lines of boilerplate per widget and ongoing maintenance burden for something Lit handles automatically.
- For a focused widget set (timer + dropdowns + inputs), the DX tradeoff of tagged templates vs JSX is acceptable.

**If in the future the widget complexity grows significantly and JSX becomes strongly preferred, SolidJS remains a viable migration target.**

#### Why Not Preact

- Comparable size to Lit (~5 KB), familiar React-like API.
- Same Shadow DOM weakness as Solid — manual wiring required.
- The promise of "React ecosystem access" is largely illusory inside Shadow DOM: React libraries assume normal DOM context, portals break, styles leak. The ecosystem advantage evaporates for this specific use case.
- `@preact/signals` adds fine-grained reactivity but at the cost of an additional dependency.

#### Why Not Svelte 5

- **Bundle size is 3-5x larger** (~20 KB) than Lit/Preact/Solid. For a content script loaded on every page visit, this is a significant penalty.
- Styles are "inlined into the component as a JavaScript string" when compiled as custom element, further increasing bundle size.
- Custom element mode has documented limitations: deferred rendering (next tick after `connectedCallback`), `setContext`/`getContext` doesn't work across custom elements, no `let:` directive, properties starting with `on` are interpreted as event listeners.
- DX is excellent (`.svelte` SFCs, Runes), but not enough to overcome the runtime cost for this use case.

#### Why Not Vanilla Web Components

- Viable for the timer widget alone, but building filterable dropdown/autocomplete from scratch is prohibitively time-consuming.
- No reactivity system means manual DOM manipulation for every state change.
- Only appropriate if the widget surface remains truly trivial.

---

### Decision 3: Same Framework Everywhere

**Chosen: Lit for content scripts, popup, and options pages.**

Using one framework across the entire extension simplifies:

- Build configuration (one set of Vite/WXT plugins)
- Developer onboarding (one API to learn)
- Component reuse (shared design system components)
- Testing patterns (one set of testing utilities)

Since popup/options pages don't have the same bundle-size constraints as content scripts, we could have chosen a heavier framework there. But the consistency benefit outweighs any DX gain from mixing frameworks.

---

### Decision 4: Testing — Vitest + Playwright

**Chosen: [Vitest](https://vitest.dev/) for unit/integration, [Playwright](https://playwright.dev/) for E2E**

- **Vitest** pairs naturally with WXT's Vite-based build. Same config, same transform pipeline, same module resolution. No configuration drift.
- **Playwright** has first-class support for testing browser extensions via `BrowserContext` with extension loading. It can test Chrome and Firefox in the same test suite.
- Alternative considered: Jest + Puppeteer. More established but less ergonomic with Vite (requires separate transform config) and Puppeteer's extension testing support is less mature than Playwright's.

---

### Decision 5: State Management — WXT Storage + Lightweight Stores

**Chosen: `@wxt-dev/storage` + simple reactive stores**

- **`@wxt-dev/storage`** provides cross-context persistence — data syncs automatically between background service worker, content scripts, and popup. Built on `browser.storage` API with a typed, reactive wrapper.
- **Simple stores** (Lit's `@state` decorator + shared reactive controllers) for in-memory UI state.
- No need for Redux/Zustand/MobX — the extension's state is straightforward:
  - Cached Kimai data (customers, projects, activities, tags)
  - Active timer state
  - User settings (Kimai URL, API token, preferences)
  - Page context signals (for "smart" widget behavior)

---

### Decision 6: Language — TypeScript (Strict)

**Chosen: TypeScript with strict mode**

Non-negotiable for a project of this complexity:

- Kimai API responses are complex nested objects — types prevent runtime errors.
- Browser extension APIs have nuanced type signatures (message passing, storage).
- Lit has excellent TypeScript support with typed decorators.
- WXT generates types for entrypoints and configuration.

---

## Architecture Overview (Initial)

```
kimai-bp/
├── src/
│   ├── entrypoints/
│   │   ├── background.ts          # Service worker — API calls, timer management
│   │   ├── popup/                 # Extension popup — quick actions, timer display
│   │   │   ├── index.html
│   │   │   └── main.ts
│   │   ├── options/               # Settings page — Kimai URL, API token
│   │   │   ├── index.html
│   │   │   └── main.ts
│   │   └── content.ts             # Content script — injects widgets into pages
│   ├── components/                # Shared Lit web components
│   │   ├── kimai-timer.ts         # Timer display + start/stop
│   │   ├── kimai-task-picker.ts   # Project/Activity/Customer selector
│   │   └── kimai-tag-input.ts     # Tag autocomplete input
│   ├── lib/
│   │   ├── api/                   # Kimai API client (typed)
│   │   ├── storage/               # WXT storage definitions
│   │   └── context/               # Page context analysis ("smart" widget logic)
│   └── assets/                    # Icons, styles
├── tests/
│   ├── unit/                      # Vitest unit tests
│   ├── integration/               # Vitest integration tests
│   └── e2e/                       # Playwright E2E tests
├── wxt.config.ts                  # WXT configuration
├── tsconfig.json
├── package.json
├── AGENTS.md
└── PROCESS.md
```

### Key Architectural Decisions

1. **Background service worker owns all API calls** — Content scripts and popup send messages to the background script, which makes API calls. This avoids CORS issues (service workers aren't subject to page-level CORS) and centralizes auth token management.

2. **Shadow DOM for all injected widgets** — Every widget injected into a page uses WXT's `createShadowRootUi()` with Lit components inside the shadow root. Complete style isolation guaranteed.

3. **Cached data with incremental sync** — Customer/project/activity lists are cached in `browser.storage.local` and refreshed using Kimai's `modified_after` parameter for efficient incremental sync.

4. **Message-based communication** — Background <-> content script <-> popup communication uses `browser.runtime.sendMessage` / `browser.runtime.onMessage` with typed message schemas.

---

## Kimai API Reference (Key Endpoints)

For the extension, these are the critical API interactions:

| Action            | Method  | Endpoint                       | Notes                             |
| ----------------- | ------- | ------------------------------ | --------------------------------- |
| Health check      | `GET`   | `/api/ping`                    | Returns `{"message": "pong"}`     |
| Version info      | `GET`   | `/api/version`                 | Validate compatibility            |
| List customers    | `GET`   | `/api/customers`               | `?visible=1&term=search`          |
| List projects     | `GET`   | `/api/projects`                | `?customer={id}&visible=1`        |
| List activities   | `GET`   | `/api/activities`              | `?project={id}&visible=1`         |
| List tags         | `GET`   | `/api/tags/find`               | `?name=prefix` for autocomplete   |
| Active timesheets | `GET`   | `/api/timesheets/active`       | Currently running timers          |
| Recent activities | `GET`   | `/api/timesheets/recent`       | Quick-restart candidates          |
| Start timer       | `POST`  | `/api/timesheets`              | Omit `end` field to start running |
| Stop timer        | `PATCH` | `/api/timesheets/{id}/stop`    | Stops the running timer           |
| Restart timer     | `PATCH` | `/api/timesheets/{id}/restart` | `?copy=all` to copy metadata      |

**Auth:** `Authorization: Bearer <api-token>` header on all requests. HTTPS required.
**DateTime format (input):** `YYYY-MM-DDThh:mm:ss` (no timezone — Kimai uses user's configured timezone).
**Pagination:** `?page=N&size=M` (max 500). Response headers: `X-Total-Count`, `X-Total-Pages`.

---

## 2026-02-15 — Initial Implementation

### What Was Built

Implemented the complete foundational browser extension structure:

#### Core Library Layer (`src/lib/`)

- **`api/types.ts`** — Full type definitions for all Kimai API entities (Customer, Project, Activity, TimesheetEntry, Tag) plus request/response wrappers (`ApiResult<T>`), query parameter types, and pagination metadata.
- **`api/client.ts`** — Typed API client with functions for all key endpoints (ping, getCustomers, getProjects, getActivities, findTags, getActiveTimesheets, getRecentTimesheets, startTimesheet, stopTimesheet, restartTimesheet). Reads credentials from WXT storage. Includes timeout handling (15s), error wrapping, and `[kimai-bp:api]` log prefixes.
- **`messages.ts`** — Typed message protocol for background <-> content/popup communication. Defines discriminated union `BackgroundMessage` with all message types, response type map `MessageResponseMap`, and a `sendMessage()` helper with full type inference.
- **`storage/index.ts`** — WXT storage definitions using `@wxt-dev/storage` for: user settings (sync: kimaiBaseUrl, kimaiApiToken), cached data (local: customers, projects, activities, activeTimesheet), and UI preferences (sync: widgetVisible).
- **`context/index.ts`** — Placeholder for page context analysis (extracting keywords, suggested descriptions from page meta tags).

#### Lit Web Components (`src/components/`)

- **`kimai-timer.ts`** — Timer display with live-ticking elapsed time, start/stop buttons, storage-watched active timesheet state, and error display.
- **`kimai-task-picker.ts`** — Cascading customer > project > activity dropdown selectors. Fetches data via messages to background. Dispatches `task-selected` custom events.
- **`kimai-tag-input.ts`** — Tag autocomplete input with debounced search, keyboard navigation (Enter to add, Backspace to remove, Escape to close), and `tags-changed` custom events.
- **`kimai-widget.ts`** — Main floating overlay combining timer, task picker, description textarea, and tag input. Collapsible panel with dark header bar.
- **`kimai-popup.ts`** — Extension popup UI with connection status indicator, same timer/picker/tag controls, and link to settings.
- **`kimai-options.ts`** — Settings page with Kimai URL and API token inputs, save button, and test connection button.

#### WXT Entrypoints (`src/entrypoints/`)

- **`background.ts`** — Service worker handling all message types via exhaustive switch, managing active timesheet state, and polling for timer updates via `browser.alarms` (every 60s).
- **`content.ts`** — Content script using `createShadowRootUi()` to inject `<kimai-widget>` into all pages with full style isolation.
- **`popup/`** — Extension popup HTML + entry point loading `<kimai-popup>`.
- **`options/`** — Options page HTML + entry point loading `<kimai-options>`.

#### Testing

- **22 unit tests** across 2 test files:
  - `tests/unit/api/client.test.ts` — 15 tests covering all API client methods, error handling, configuration validation, query parameter construction.
  - `tests/unit/storage/storage.test.ts` — 7 tests verifying storage item definitions and defaults.

### Implementation Decisions

1. **`BackgroundMessage` as discriminated union** — The `type` field acts as the discriminator, enabling exhaustive switch matching in the background handler. TypeScript enforces that every message type is handled.

2. **Storage-watched timer state** — `activeTimesheet` storage item is watched by UI components via `activeTimesheet.watch()`, so timer state propagates automatically across all contexts (background, content, popup) without explicit message passing for state sync.

3. **Message sender type cast** — WXT's `browser.runtime.onMessage.addListener` uses `any` for the message parameter. We cast to `BackgroundMessage` inside the handler rather than fighting the WXT/webextension-polyfill type signature. This is a pragmatic choice — the alternative would require module augmentation of the WXT browser types.

4. **SVG icons** — Used simple SVG icons (dark background with green "K" letter) instead of PNGs. WXT serves these directly in the build output.

5. **`alarms` permission** — Added for the periodic active timer check in the background service worker. This avoids `setInterval` which is unreliable in MV3 service workers that may be suspended.

6. **ESLint v9 pinned** — ESLint 10 has unmet peer dependency issues with `@typescript-eslint` packages (which only support `^8.57.0 || ^9.0.0`). Pinned to v9 for compatibility.

### Verification

All checks pass:

- `pnpm typecheck` — 0 errors (TypeScript strict mode)
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 22/22 tests pass
- `pnpm build` — Chrome MV3 build succeeds (128 KB total)
- `pnpm build:firefox` — Firefox MV3 build succeeds (128 KB total)

---

## 2026-02-15 — Firefox Testing & Compatibility Fixes

### Problem: Snap Firefox Cannot Read Extension Files Outside ~/

**Symptom:** `Unable to load script: moz-extension://…/content-scripts/content.js`

Firefox on this system is installed as a **Snap package** (`/snap/firefox/…`). Snap sandboxing restricts filesystem access to the user's home directory. The project lives at `/var/dev/Tools/kimai-bp/`, so the build output at `.output/firefox-mv3/` is invisible to Snap Firefox.

**Fix:** The `build:firefox` script now copies the build output to `~/kimai-bp-ext/` after building. The extension is loaded from there via `about:debugging`.

```
"build:firefox": "wxt build --browser firefox --mv3 && rm -rf ~/kimai-bp-ext && cp -r .output/firefox-mv3 ~/kimai-bp-ext"
```

**Dead end:** `pnpm dev:firefox` also fails because WXT's `web-ext` cannot launch Snap Firefox with a custom profile (Snap's confinement prevents it). Manual loading via `about:debugging` is the required workflow.

### Problem: Vite `crossorigin` Attribute Breaks Firefox Extension Pages

**Symptom:** Popup and options pages render as blank white boxes — no JS executes.

Vite adds `crossorigin` to `<script type="module">` and `<link rel="modulepreload">` tags by default. In Firefox extension pages (`moz-extension://` protocol), the `crossorigin` attribute causes the browser to treat the request as a CORS fetch, which fails because extension-local resources don't serve CORS headers.

**Fix:** Added a custom Vite plugin `stripCrossorigin` that removes ` crossorigin` from all HTML output via `transformIndexHtml`. Also disabled the module preload polyfill (`modulePreload: { polyfill: false }`) since it's unnecessary in extension contexts.

### Problem: Firefox MV2 Does Not Reliably Support ES Modules in Extension Pages

**Context:** WXT defaults to MV2 for Firefox. While Firefox 147 does support `<script type="module">` in extension pages, MV3 is the modern standard and avoids ambiguity.

**Fix:** Changed `build:firefox` to use `--mv3` flag. Firefox 128+ supports MV3 fully.

### Problem: Firefox Storage API Requires Explicit Addon ID for Temporary Extensions

**Symptom:** `Connection failed: The storage API will not work with a temporary addon ID.`

Firefox requires a stable addon ID for `browser.storage` to persist data. Temporary add-ons loaded via `about:debugging` get a random ID each time unless the manifest specifies one.

**Fix:** Added `browser_specific_settings.gecko.id` to the manifest:

```json
"browser_specific_settings": {
  "gecko": {
    "id": "kimai-bp@example.com",
    "strict_min_version": "128.0"
  }
}
```

### Firefox Testing Workflow (Final)

```bash
pnpm build:firefox          # Builds to .output/firefox-mv3/, copies to ~/kimai-bp-ext/
```

1. Open `about:debugging#/runtime/this-firefox`
2. Load Temporary Add-on from `~/kimai-bp-ext/manifest.json`
3. After code changes: `pnpm build:firefox` then click "Reload" in about:debugging

---

## 2026-02-15 — Fix: Tags Dropdown Shows `[object]` Instead of Names (#1)

### Problem

The tags autocomplete dropdown in the popup (and content script widget) displayed `[object]` instead of tag names when suggestions were returned from the Kimai API.

### Root Cause

The Kimai REST API has two tag endpoints:

1. **`GET /api/tags`** (deprecated) — returns tags as a **plain string array** (`["frontend", "feature"]`)
2. **`GET /api/tags/find`** — returns tags as **Tag entity objects** (`[{id: 1, name: "frontend", visible: true, color: null}, ...]`)

The extension was calling `/api/tags/find` (the correct, non-deprecated endpoint), but the `Tag` type was defined as a simple string alias (`type Tag = string`). The code treated the API response as `string[]`, but the actual response was an array of objects. When these objects were rendered in Lit templates via `${s}`, JavaScript coerced them to `[object Object]`, displayed as `[object]` in the UI.

### Investigation

Confirmed by reading the Kimai source code:

- `TagController.php` — `findTags()` method calls `findAllTags()` (returns entity objects), not `findAllTagNames()` (returns strings)
- `Tag.php` entity — serialized fields: `id` (integer), `name` (string), `visible` (boolean), `color` (string, via ColorTrait)
- `Timesheet.php` entity — uses `getTagsAsArray()` virtual property which maps tags to `array<string>` via `$tag->getName()`, so timesheet entries correctly return tags as plain strings

### Fix (3 files changed)

1. **`src/lib/api/types.ts`** — Changed `Tag` from `type Tag = string` to a proper interface matching the API response:

   ```typescript
   export interface Tag {
     id: number;
     name: string;
     visible: boolean;
     color: string | null;
   }
   ```

   Also updated `TimesheetEntry.tags` from `Tag[]` to `string[]` since timesheet responses serialize tags as plain strings (via Kimai's `getTagsAsArray()` virtual property).

2. **`src/components/kimai-tag-input.ts`** — Updated `_fetchSuggestions()` to extract `.name` from Tag objects:

   ```typescript
   this._suggestions = result.data.map((t) => t.name).filter((name) => !this._tags.includes(name));
   ```

3. **`tests/unit/api/client.test.ts`** — Updated the `findTags` test to mock Tag objects instead of plain strings, matching the actual API response shape.

### Decision: Use `/api/tags/find` (objects) vs `/api/tags` (strings)

Kept using `/api/tags/find` despite the simpler string response from `/api/tags` because:

- `/api/tags` is explicitly marked as **deprecated** in the Kimai source (`@deprecated` annotation, `x-internal` OpenAPI flag)
- Tag objects provide useful additional data (`id`, `color`, `visible`) that can be leveraged in the future (e.g., color-coded tag chips)
- The fix is trivial — just extract `.name` where needed

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 22/22 tests pass

---

## 2026-02-15 — Platform Profiles for Task/Issue Management (#2)

### Problem

The browser plugin should support any type of task, issue, project, or other to-do management platform. When a user navigates to such a platform, the plugin should recognize it and inject tracking widgets next to detected items. This needs to be dynamic and user-configurable, not hard-coded.

### Design Decisions

#### Decision 1: Profile Storage Format — YAML Files in Repository

**Chosen: YAML files in a `profiles/` directory at the repository root.**

- YAML is human-readable and easy to write/review for contributors.
- Each profile is a separate file (e.g., `gitlab.yaml`, `github.yaml`, `jira.yaml`).
- A `registry.yaml` index file lists all available profiles for discovery.
- The extension fetches profiles from the repository's raw file URLs.
- Users download profiles they want; they're stored in `browser.storage.local`.

**Why not JSON?** YAML supports comments, multi-line strings, and is more readable for CSS selector definitions which can be complex.

**Why not in-extension bundling?** The issue explicitly requests dynamic download from the repository, so profiles are not hard-coded or bundled at build time. This allows adding new platform support without releasing a new extension version.

#### Decision 2: Profile Schema

Each profile contains:

| Field                          | Purpose                                                         |
| ------------------------------ | --------------------------------------------------------------- |
| `id`                           | Unique identifier (slug)                                        |
| `name`                         | Human-readable platform name                                    |
| `platform` / `platformVersion` | Platform name and minimum supported version                     |
| `profileVersion`               | Version string for update detection                             |
| `description`                  | Brief description for the UI                                    |
| `domains`                      | Known hostnames where this platform is deployed                 |
| `selectors.isSupported`        | CSS selector: gate check — if present, page has trackable items |
| `selectors.issueId`            | CSS selector: extracts issue/task identifier                    |
| `selectors.issueTitle`         | CSS selector: extracts issue/task title                         |
| `selectors.itemContainer`      | CSS selector (optional): wraps a single trackable item          |
| `selectors.widgetAnchor`       | CSS selector (optional): where to inject the tracking widget    |

The `isSupported` selector is the "gate" — if it doesn't match any element on the page, the profile is skipped entirely. This avoids expensive DOM scanning on non-matching pages.

#### Decision 3: Domain Matching Strategy

Domain matching uses two strategies combined:

1. **Exact match** — hostname equals the profile domain exactly
2. **Subdomain match** — hostname ends with `.{domain}` (e.g., `my-company.gitlab.com` matches `gitlab.com`)

This handles both SaaS platforms (gitlab.com, github.com) and self-hosted instances (gitlab.mycompany.com). Users can add custom domains for private deployments that don't follow the subdomain pattern.

**Partial hostname overlap prevention:** `gitlab.com` does NOT match a profile with domain `lab.com` — the check requires either exact match or a dot-prefixed suffix.

#### Decision 4: Content Script Behavior — Profile-Based vs Global Widget

**Chosen: Two modes based on profile availability.**

- **Profile matched:** The content script uses CSS selectors to detect trackable items on the page and injects a compact inline tracking button (`<kimai-track-button>`) next to each item. Uses a MutationObserver and WXT's `wxt:locationchange` event to handle dynamically loaded content and SPA navigation.

- **No profile matched:** Falls back to the existing global floating `<kimai-widget>` overlay (the original behavior). This ensures the extension is still usable on unrecognized platforms.

**Why not Shadow DOM for inline buttons?** The inline tracking buttons are injected directly into the page DOM (without Shadow DOM wrapping). This is a deliberate tradeoff: Shadow DOM would provide style isolation but would break the visual integration with the host page. The buttons use minimal, defensive CSS that is unlikely to conflict. The global widget retains Shadow DOM because it's a complex floating panel.

#### Decision 5: Auto-Update Mechanism

Profiles check for updates every 6 hours via a `browser.alarms` alarm in the background service worker. The update process:

1. Fetches the latest `registry.yaml` from the repository
2. Compares `profileVersion` of each installed profile against the registry
3. Downloads and replaces definitions where versions differ
4. Preserves user customizations (enabled/disabled state, custom domains)

This ensures users get CSS selector fixes and new platform support without manual intervention.

#### Decision 6: YAML Parser — js-yaml

**Chosen: `js-yaml` (4.x, ~27 KB)**

- The most established YAML parser for JavaScript/TypeScript.
- Pure JS, no native dependencies — works in all browser extension contexts.
- Only used in the background service worker (not bundled into content scripts).
- Alternative considered: writing a minimal YAML subset parser. Not worth the effort — js-yaml is battle-tested and handles edge cases (multi-line strings, anchors, comments) that a custom parser would miss.

### What Was Built

#### New Files

| File                                      | Purpose                                              |
| ----------------------------------------- | ---------------------------------------------------- |
| `profiles/registry.yaml`                  | Index of all available profiles                      |
| `profiles/gitlab.yaml`                    | GitLab issue tracker profile                         |
| `profiles/github.yaml`                    | GitHub issue tracker profile                         |
| `profiles/jira.yaml`                      | Jira Cloud issue tracker profile                     |
| `src/lib/profiles/types.ts`               | TypeScript types for profiles, selectors, matches    |
| `src/lib/profiles/parser.ts`              | YAML parsing and validation                          |
| `src/lib/profiles/manager.ts`             | Profile lifecycle (download, install, update, match) |
| `src/lib/profiles/matcher.ts`             | Page DOM scanning using CSS selectors                |
| `src/lib/profiles/index.ts`               | Barrel exports                                       |
| `src/components/kimai-profile-manager.ts` | Profile management UI component                      |
| `src/components/kimai-track-button.ts`    | Inline tracking button component                     |
| `tests/unit/profiles/parser.test.ts`      | 14 tests for YAML parsing                            |
| `tests/unit/profiles/manager.test.ts`     | 23 tests for profile management                      |

#### Modified Files

| File                                 | Changes                                                            |
| ------------------------------------ | ------------------------------------------------------------------ |
| `src/lib/storage/index.ts`           | Added `installedProfiles` and `profileRepositoryUrl` storage items |
| `src/lib/messages.ts`                | Added 9 new message types for profile operations                   |
| `src/entrypoints/background.ts`      | Added profile message handlers + periodic update alarm             |
| `src/entrypoints/content.ts`         | Refactored to use profile-based detection with fallback            |
| `src/entrypoints/options/index.html` | Added `<kimai-profile-manager>` component                          |
| `src/entrypoints/options/main.ts`    | Import profile manager component                                   |
| `tests/unit/storage/storage.test.ts` | Added tests for new storage items                                  |
| `package.json`                       | Added `js-yaml` dependency and `@types/js-yaml`                    |

#### New Message Types

9 new message types added to the background message protocol:

| Message                | Purpose                                  |
| ---------------------- | ---------------------------------------- |
| `FetchProfileRegistry` | Download the registry.yaml index         |
| `DownloadProfile`      | Download and install a single profile    |
| `RemoveProfile`        | Uninstall a profile                      |
| `ToggleProfile`        | Enable/disable a profile                 |
| `AddCustomDomain`      | Add a user custom domain to a profile    |
| `RemoveCustomDomain`   | Remove a user custom domain              |
| `GetInstalledProfiles` | List all installed profiles              |
| `CheckProfileUpdates`  | Check for and apply profile updates      |
| `GetProfileForDomain`  | Find the matching profile for a hostname |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 61/61 tests pass (22 existing + 39 new)

---

## 2026-02-15 — Debug Mode & Local Debug Profile

### Problem

Profile authors need a way to develop and test CSS selectors for new platform profiles without publishing them to the repository first. They need to see which elements their selectors match on a live page, iterate quickly, and verify the extraction works correctly before committing the YAML file.

### Design Decisions

#### Decision 1: Debug Mode as a Global Toggle

**Chosen: A single `sync:debugMode` boolean storage item, toggled from the settings page.**

- When off (default), the extension behaves exactly as before — no performance cost, no extra UI, no debug overlays.
- When on, the debug profile editor appears in settings, the debug profile is checked first during page matching, and matched elements are visually highlighted on the page.
- Stored in `sync` storage so the preference follows the user across devices.

#### Decision 2: Debug Profile as Raw YAML in Storage

**Chosen: Store the debug profile as a raw YAML string (`local:debugProfileYaml`) that the user edits freely.**

- The user writes/edits YAML directly in a textarea with monospace font and live validation feedback.
- No structured form for the debug profile — the whole point is to let the user write YAML exactly as it would appear in a published profile file, so they can copy-paste it to a file when done.
- Parsed on demand using the same `parseProfileYaml()` function used for repository profiles, so validation is identical.
- A separate `local:debugMatchDomain` field overrides the profile's domains with a custom hostname, making it easy to test the same profile YAML against different sites.

**Why not a structured editor?** A structured editor (separate fields for each selector) would prevent the user from learning the YAML format and wouldn't match the publishing workflow. The textarea-based approach means the user can paste a profile file directly.

#### Decision 3: Debug Profile Priority

**Chosen: Debug profile takes priority over all installed profiles when debug mode is active.**

- When `debugMode` is true and the debug profile matches the current domain, it is used instead of any installed profile — even if an installed profile also matches.
- This ensures the user's in-development profile is what they see, not an older installed version.
- A new `findProfileForDomainWithDebug()` function wraps the existing `findProfileForDomain()` with the priority logic.
- The content script uses `GetProfileForDomainWithDebug` message (new) which returns both the profile and an `isDebug` flag.

#### Decision 4: Visual Debug Overlays

**Chosen: Color-coded CSS outlines and labels injected into the page DOM when using a debug profile.**

Each selector type gets a distinct color:

- **isSupported** — green outline — the gate check
- **issueId** — blue outline — the extracted ID
- **issueTitle** — purple outline — the extracted title
- **itemContainer** — amber outline — the item wrapper
- **widgetAnchor** — red outline — the widget insertion point

Each matched element gets:

- A colored 2px outline
- A subtle background tint
- A floating label showing which selector matched it

The overlays are applied via inline styles and cleaned up when the content script is invalidated. A summary line is logged to the console showing match counts for each selector.

This gives profile authors immediate visual feedback without needing browser DevTools.

#### Decision 5: Template and Editor UX

The debug profile editor provides:

- **Domain field** — type the hostname to test against
- **YAML textarea** — with Tab-to-indent support, spellcheck off, monospace font
- **Live validation** — parses the YAML on every keystroke, shows green/red border and error messages
- **Selector preview** — when valid, shows the parsed selectors in a styled definition list
- **Template button** — loads a commented YAML template with all fields documented
- **Clear button** — resets everything

The editor uses an amber/brown color scheme (distinct from the blue primary UI) to visually distinguish it as a debug/development tool.

### What Was Built

#### New Files

| File                                           | Purpose                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `src/components/kimai-debug-profile-editor.ts` | YAML editor with live validation, domain input, selector preview |

#### Modified Files

| File                                  | Changes                                                                                                                                                                                                  |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/storage/index.ts`            | Added `debugMode`, `debugProfileYaml`, `debugMatchDomain` storage items                                                                                                                                  |
| `src/lib/profiles/manager.ts`         | Added 8 debug functions: `isDebugMode`, `setDebugMode`, `saveDebugProfileYaml`, `getDebugProfileYaml`, `saveDebugMatchDomain`, `getDebugMatchDomain`, `getDebugProfile`, `findProfileForDomainWithDebug` |
| `src/lib/profiles/index.ts`           | Added barrel exports for all debug functions                                                                                                                                                             |
| `src/lib/messages.ts`                 | Added 7 new message types for debug operations                                                                                                                                                           |
| `src/entrypoints/background.ts`       | Added 7 debug message handlers                                                                                                                                                                           |
| `src/entrypoints/content.ts`          | Refactored to use debug-aware profile lookup; added visual debug overlay system (color-coded outlines, labels, console summary)                                                                          |
| `src/components/kimai-options.ts`     | Added debug mode toggle switch with amber styling                                                                                                                                                        |
| `src/entrypoints/options/index.html`  | Added conditionally visible `<kimai-debug-profile-editor>` element                                                                                                                                       |
| `src/entrypoints/options/main.ts`     | Added debug editor visibility toggle based on debug mode storage                                                                                                                                         |
| `tests/unit/profiles/manager.test.ts` | Added 18 new tests for debug functions                                                                                                                                                                   |
| `tests/unit/storage/storage.test.ts`  | Added 3 new tests for debug storage items                                                                                                                                                                |

#### New Message Types

7 new message types added:

| Message                        | Purpose                                                         |
| ------------------------------ | --------------------------------------------------------------- |
| `GetDebugMode`                 | Read the debug mode state                                       |
| `SetDebugMode`                 | Toggle debug mode on/off                                        |
| `GetDebugProfile`              | Get the debug profile YAML string                               |
| `SaveDebugProfile`             | Save the debug profile YAML string                              |
| `GetDebugMatchDomain`          | Get the debug match domain                                      |
| `SaveDebugMatchDomain`         | Save the debug match domain                                     |
| `GetProfileForDomainWithDebug` | Find profile for hostname (debug-aware, returns `isDebug` flag) |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 82/82 tests pass (61 existing + 21 new)

---

## Bug Fix: Debug Mode Infinite Loop

### Problem

When debug mode is active and a profile matches the current page, the browser console
floods with repeating log lines:

```
[kimai-bp:matcher] Page matched profile "debug" — scanning for items
[kimai-bp:matcher] Found 1 trackable item(s) on this page
[kimai-bp:content] [DEBUG] Overlay applied — isSupported: 1, issueId: 0, issueTitle: 1, items matched: 1
```

This repeats endlessly, pegging the CPU.

### Root Cause

A feedback loop between the `MutationObserver` and the debug overlay logic in
`content.ts`:

1. `MutationObserver` fires on any DOM change → calls `scanAndInject()`
2. `scanAndInject()` → `applyDebugOverlays()` → `removeDebugOverlays()` (removes labels,
   resets styles) → `highlightSelector()` (adds outlines, creates `<span>` label elements)
3. All those DOM mutations trigger the `MutationObserver` again → step 1

### Fix (content.ts)

Two changes:

1. **Guard flag `isApplyingOverlays`**: Set to `true` before `scanAndInject()` runs in
   debug mode, checked at the top of the observer callback. While the flag is set, any
   mutations triggered by our own overlay DOM changes are ignored.

2. **Debounce (300ms)**: The observer callback is debounced so rapid DOM changes (e.g.,
   page load, SPA transitions) don't trigger redundant scans. This also benefits
   non-debug mode by reducing unnecessary re-scans.

### First attempt: Guard flag (failed)

Used an `isApplyingOverlays` boolean flag checked at the top of the observer callback.
This did NOT work because `MutationObserver` callbacks are microtasks — they fire after
the synchronous `scanAndInject()` completes and the `finally` block resets the flag. By
the time the observer callback runs, `isApplyingOverlays` is already `false` again.

### Second attempt: observer.disconnect() + reconnect (failed)

Disconnect the `MutationObserver` before running `scanAndInject()` and reconnect in a
`finally` block. Also added early return after debug overlays to skip track button
injection.

This still looped because of a deeper root cause: the debug overlay `<span>` labels were
appended as **children of matched elements**. On the next scan (even without an observer),
the labels themselves matched the profile's CSS selectors, changing match counts and
producing different overlay DOM each time. The disconnect/reconnect only helped with the
observer path but the initial scan + overlay → overlay matches selectors → different
results feedback loop persisted.

Also, the user was running `pnpm build:firefox` (manual build), not `pnpm dev`, so earlier
source changes weren't being picked up without a rebuild.

### Third attempt: three-pronged fix (working)

**Root cause analysis:**

1. `MutationObserver` triggers re-scans on any DOM change
2. Debug overlay labels appended as children of matched elements get picked up by profile
   CSS selectors on next scan (e.g., first scan: `issueId: 0`, after overlays added:
   `issueId: 2`)
3. Track button Lit components injected into raw page DOM during debug mode cause Lit
   lifecycle errors (`_$Ev` is a minified Lit internal)

**Three fixes applied:**

1. **No MutationObserver in debug mode** — debug mode is a one-shot diagnostic tool.
   The observer is only set up for non-debug profiles. Removed
   `observer.disconnect()`/reconnect pattern entirely; non-debug mode uses a simple
   debounced observer.

2. **Isolated overlay container** — debug labels are no longer appended as children of
   matched elements. Instead, a single `<div id="kimai-debug-overlays">` container at the
   end of `<body>` holds all labels, positioned absolutely using `getBoundingClientRect()`.
   Matched elements only receive a `data-kimai-debug` attribute (no child nodes). Styling
   is applied via a dynamic `<style>` tag with attribute selectors, not inline styles.
   This ensures overlay DOM can never match profile CSS selectors.

3. **No track buttons in debug mode** — `scanAndInject()` returns early after applying
   overlays when `isDebug` is true.

### Decision: `_$Ev` Lit error

`_$Ev` is a minified Lit internal lifecycle method. The `kimai-track-button` is a Lit
component being inserted directly into the page DOM (not inside a Shadow Root). When the
infinite loop repeatedly created/destroyed these components, Lit's internal state got
corrupted. Fixing the loop (no observer in debug mode) and skipping track button injection
in debug mode resolves this entirely.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 82/82 tests pass
- `pnpm build:firefox` — successful

---

## Enhancement: Attribute Value Extraction in Selectors

### Problem

When a profile selector is a data attribute (e.g. `[data-work-item-iid]` in the GitLab
profile), the matcher extracted `textContent` from the matched element. The actual value
we need is the attribute value (e.g. `"42"`), not the element's visible text which could
be anything or empty.

### Fix (matcher.ts)

Renamed `extractText` → `extractValue` with smart extraction logic:

1. **Bare attribute selectors** (`[data-work-item-iid]`): extracts the attribute value
   via `getAttribute()`. Detected with regex `/^\[([a-zA-Z][\w-]*)\]$/`.
2. **All other selectors** (`.class`, `#id`, `div[data-foo="bar"]`, `.class[data-attr]`):
   extracts `textContent` as before.

The regex only matches selectors that are purely an attribute name in brackets — no value
constraints, no compound selectors. This is intentional: `[data-type="issue"]` uses the
attribute to _filter_, not to _extract_, so text content is the right fallback.

### Additional fix: scope.matches() before querySelector()

Added `findElement()` helper that checks `scope.matches(selector)` before
`scope.querySelector(selector)`. This handles the common case where the data attribute is
on the `itemContainer` element itself (e.g. `<div class="item" data-work-item-iid="42">`).
`querySelector()` only searches descendants, missing the container element.

### Changes

| File                                  | Change                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/lib/profiles/matcher.ts`         | `extractText` → `extractValue`, `findElement` helper, `BARE_ATTR_SELECTOR_RE`                   |
| `src/lib/profiles/types.ts`           | Updated JSDoc on `issueId` and `issueTitle` to document attribute extraction                    |
| `tests/unit/profiles/matcher.test.ts` | **New file** — 17 tests covering text extraction, attribute extraction, multi/single-item modes |
| `package.json`                        | Added `jsdom` dev dependency for DOM-based matcher tests                                        |

### Test coverage (matcher.test.ts — 17 tests)

- isSupported gate: 2 tests
- Text content extraction: 2 tests
- Attribute value extraction: 7 tests (bare attr, both fields, trim, empty, value constraint, compound)
- Multi-item mode: 5 tests (containers, attr values, skip empty, ancestor attrs, widgetAnchor)
- Single-item mode: 2 tests

### Fix: ancestor element search with closest()

The `[data-work-item-iid]` element in GitLab's DOM is an **ancestor** of the
`itemContainer` (`[data-testid="detail-wrapper"]`), not a descendant:

```html
<div data-work-item-iid="42">
  <!-- issueId is HERE -->
  <div data-testid="detail-wrapper">
    <!-- itemContainer -->
    <h1 data-testid="work-item-title">Fix the bug</h1>
  </div>
</div>
```

`container.querySelector('[data-work-item-iid]')` only searches descendants, missing the
parent. `container.matches()` only checks the container itself.

**Fix:** `findElement()` now searches in three directions:

1. `scope.matches(selector)` — the scope element itself
2. `scope.querySelector(selector)` — descendants
3. `scope.closest(selector)` — ancestors (new)

This matches real-world DOM structures where data attributes live on wrapper elements
above the logical container.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 100/100 tests pass (82 existing + 18 new)
- `pnpm build:firefox` — successful

### Regression: closest() in findElement broke title/overlay matching

Adding `closest()` as a fallback in the general `findElement()` function broke selectors
like `[data-testid="work-item-title"]`. The `closest()` call traversed ancestors
indiscriminately, potentially returning wrong elements for non-attribute selectors. Debug
overlay counts dropped from `issueTitle: 1` to `issueTitle: 0`.

**Fix:** Reverted `findElement()` to only check self + descendants. Moved the `closest()`
fallback into `extractValue()` where it's gated: only used for **bare attribute selectors**
(`[data-work-item-iid]`) when the element wasn't found within the scope. This is safe
because bare attribute selectors target specific data attributes that are meaningful
regardless of where they sit in the DOM hierarchy.

`findAnchor()` was never changed — it correctly uses `findElement()` (self + descendants
only) since the anchor must be within/on the container.

### Fix: debug mode timing on SPAs

After removing the `MutationObserver` from debug mode (to fix the infinite loop), debug
scans became one-shot — they ran immediately when the content script loaded. On SPAs like
GitLab, the content script loads before Vue has rendered the issue elements, so all
selectors matched 0 elements.

**Fix:** Added `waitForSelector()` helper in `content.ts`. In debug mode:

1. Waits for the `isSupported` gate element to appear (temporary `MutationObserver`,
   disconnects on match, 15s timeout)
2. Additional 500ms delay after gate appears, to let the SPA finish rendering remaining
   elements (issueId, issueTitle, etc.)
3. Then runs the single debug scan

Non-debug mode is unaffected — it still uses its own long-lived `MutationObserver` that
catches dynamically loaded content.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 100/100 tests pass
- `pnpm build:firefox` — successful

### Fix: Shadow DOM traversal for selector matching

**Problem:** `document.querySelectorAll('[data-work-item-iid]')` returned 0 elements in
the content script, but the same selector found 2 elements in the DevTools Inspector
search field. The Inspector search pierces Shadow DOM boundaries; `querySelectorAll` does
not.

GitLab renders some work item components inside open Shadow Roots. Elements with
`data-work-item-iid` live inside a Shadow Root, making them invisible to standard DOM
queries from the content script.

**Fix:** Added `deepQuerySelector` and `deepQuerySelectorAll` in `matcher.ts` that
recursively traverse open Shadow Roots using `TreeWalker` + `element.shadowRoot`:

1. First queries the light DOM (fast path)
2. Walks the tree looking for elements with `shadowRoot`
3. Recursively searches inside each shadow root (handles nesting)

Updated all query sites:

- `matchPage()` — gate check, container search, anchor fallback
- `applyDebugOverlays()` — element highlighting and count logging
- `waitForSelector()` — gate element detection for SPA timing
- `findElement()` — scoped search within containers

**Tests added:** 2 Shadow DOM tests in `matcher.test.ts`:

- Single-item mode inside Shadow Root (gate + issueId + issueTitle)
- Multi-item mode with itemContainers inside Shadow Root

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 102/102 tests pass (82 existing + 20 matcher)
- `pnpm build:firefox` — successful

---

## Issue ID Selector Fix & Smart Widget Placement

### Issue ID selector change

The `[data-work-item-iid]` attribute selector was not finding any elements on
the GitLab issue detail page — even with Shadow DOM traversal. After manual DOM
inspection, the correct attribute turned out to be `data-page-type-id` (present
on the body or a wrapper element). Updated `profiles/gitlab.yaml`:

```yaml
issueId: '[data-page-type-id]'
```

This is still a bare attribute selector so the existing `extractValue()` logic
(regex-based detection → `getAttribute()` instead of `textContent`) continues
to work correctly.

### Smart widget placement based on anchor element type

The `widgetAnchor` selector resolves to different kinds of HTML elements
depending on the platform. For GitLab it's a `<button>`, but other profiles
might point at a `<div>` or `<h1>`.

**Decision:** Check the anchor element's tag name to decide placement:

- **Inline / void elements** (button, span, a, input, img, etc.) — insert the
  track button as a **sibling** after the anchor. Appending a child inside an
  inline element would break layout or be invalid HTML.
- **Block / container elements** (div, section, h1, etc.) — append the track
  button as a **child** at the end. This keeps it visually inside the container.

Implemented via a `INLINE_TAGS` set of uppercase tag names checked with
`anchor.tagName`. This is synchronous, requires no layout computation, and
covers all standard inline/void HTML elements.

**Alternative considered:** Using `getComputedStyle(anchor).display` to check
for `inline`/`inline-block`. Rejected because it forces a layout reflow, and
CSS can override the natural display of any element (a `div` could be
`display: inline`), making it unreliable for determining whether the element
_semantically_ accepts block children.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 102/102 tests pass
- `pnpm build:firefox` — successful

---

## Compound Selector Attribute Extraction & MutationObserver Fix

### Problem 1: issueId extracted as "Copy reference" instead of the actual ID

The GitLab profile was updated to use a compound selector for `issueId`:

```yaml
issueId: '[data-testid="copy-reference-action"][data-clipboard-text],[data-testid="issuable-reference"]'
```

The intent: find the element with `data-testid="copy-reference-action"` and
extract the value of `data-clipboard-text` (e.g. `project#42`). But
`extractValue()` only recognised pure bare attribute selectors (`[attr]`), so
it fell through to `textContent` and returned "Copy reference".

**Fix:** Added `findBareAttribute()` — a regex-based function that scans any
compound selector for bare `[attr]` segments (no value constraint). It returns
the **last** bare attribute found, since the extraction target is typically
appended at the end. `extractValue()` now checks both `BARE_ATTR_SELECTOR_RE`
(simple case) and `findBareAttribute()` (compound case).

Also made `extractValue()` handle comma-separated selector lists: it splits on
`,`, tries each alternative in order, and returns the first successful
extraction. This supports fallback selectors like:

```
[data-testid="copy-ref"][data-clipboard-text], [data-testid="issuable-reference"]
```

### Problem 2: `_$Ev` Lit lifecycle error in non-debug mode

The MutationObserver detected DOM changes caused by our own `<kimai-track-button>`
injection and triggered a re-scan while Lit was still initialising the first
component. This caused the `_$Ev is not a function` error.

**Fix:** Renamed `scanAndInject` → `runScan` with an `observer` parameter.
Before injecting track buttons, `runScan` calls `observer.disconnect()`, then
`observer.observe()` after injection completes. This prevents self-triggered
re-scans without losing the ability to detect genuine page mutations.

### Tests added

3 new tests in `matcher.test.ts`:

- Compound selector with value-constrained + bare attribute extraction
  (`[data-testid="copy-ref"][data-clipboard-text]` → extracts `data-clipboard-text`)
- Comma-separated selector fallback (first alternative absent, second matches)
- Comma-separated selector priority (first alternative wins when both match)

Updated 1 existing test: `.item[data-iid]` now correctly extracts the attribute
value `"42"` instead of textContent `"Text content"`.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 105/105 tests pass (102 existing + 3 new)
- `pnpm build:firefox` — successful

---

## Fix \_$Ev Lit Lifecycle Error & Deferred Component Creation

### Root cause analysis

The `TypeError: this._$Ev is not a function` error persisted in non-debug mode
despite the MutationObserver disconnect/reconnect fix. The error fires during
`document.createElement('kimai-track-button')` — the browser instantiates the
Lit class synchronously, and Lit's constructor calls `_$Ev()` which is an
internal method that sets up the update lifecycle (`enableUpdating`, `_$AL`,
`requestUpdate`).

Investigation of the minified build output revealed the issue: esbuild (used by
Vite for TypeScript transformation) compiles `@property() issueId = ''` into
`this.issueId=""` inside the constructor, despite `useDefineForClassFields: false`
in `tsconfig.json`. This is because esbuild reads tsconfig settings for type
stripping but may not fully respect `useDefineForClassFields` for its class
transformation. The class field assignments in the constructor can interfere with
Lit's prototype-based property setup from decorators.

### Attempted fix: deferred Lit component creation (FAILED)

Tried two approaches — neither resolved the `_$Ev` error:

1. **Microtask (`Promise.resolve().then()`)** — Lit element created after
   current execution completes. Error still fires.
2. **Macrotask (`setTimeout(0)`)** — Lit element created in next event loop
   iteration. Error still fires.

Also tried adding `tsconfigRaw: { compilerOptions: { useDefineForClassFields:
false } }` to the Vite esbuild config. This had no effect — esbuild's
transform still compiled class fields into constructor assignments.

The root cause: Lit's ReactiveElement constructor calls `this._$Ev()` during
`super()`. This works when the prototype chain is intact, but esbuild's class
field compilation interferes with Lit's decorated property setup regardless of
timing. The `_$Ev` method IS on the prototype (confirmed by examining the
minified output), but the constructor call fails.

Importantly, `kimai-widget` (used via `createShadowRootUi`) works fine — it's
created inside WXT's managed shadow root. The issue is specific to custom
elements injected directly into the page DOM via `document.createElement`.

### Fix: replace Lit track button with plain HTML

Nuclear option: bypass Lit entirely for in-page track buttons. Replaced the
`<kimai-track-button>` Lit component with a plain `<button class="kimai-track-btn">`
element built with standard DOM APIs.

Key changes in `content.ts`:

- Removed `import '~/components/kimai-track-button'` (no longer needed)
- Added `import { activeTimesheet }` for state watching
- `ensureTrackButtonStyles()` — injects a `<style>` tag once for all buttons
- `injectTrackButton()` — creates a plain `<button>` with data attributes
- `handleTrackButtonClick()` — stop/track logic via `sendMessage`
- `updateTrackButtonState()` — updates button appearance based on active timesheet
- Storage watcher on `activeTimesheet` updates all buttons when timer state changes

Benefits:

- No Lit lifecycle, no `_$Ev` error, no custom element registration issues
- No shadow DOM — styles are injected as a page-level `<style>` tag
- Smaller bundle (66.91 kB vs 67.9 kB)
- Button state is reactive via `activeTimesheet.watch()`

The `kimai-track-button.ts` Lit component is kept in the codebase for potential
future use inside WXT shadow root UIs where Lit works correctly.

Also reverted the `tsconfigRaw` esbuild config from `wxt.config.ts` since it
was ineffective.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 105/105 tests pass
- `pnpm build:firefox` — successful

---

## Multi-Context Selector Sets

### Problem

The GitLab profile needed to support two different page layouts with different
DOM structures: the **detail view** (single work item) and the **list view**
(issue board). Using comma-separated selectors in a single selector set didn't
work because the `issueId` / `issueTitle` elements weren't always descendants
of the `itemContainer` elements — each view has its own container and data
element structure.

### Design

`ProfileDefinition.selectors` is now an **array** of selector sets instead of
a single object. Each set represents a page **context** (e.g. "detail", "list").

```yaml
selectors:
  - context: detail
    isSupported: '.work-item-router-view'
    issueId: '[data-testid="copy-reference-action"][data-clipboard-text]'
    issueTitle: '[data-testid="work-item-title"]'
    itemContainer: '[data-testid="detail-wrapper"]'
    widgetAnchor: '[data-testid="work-item-title"]'
  - context: list
    isSupported: '.issuable-list'
    issueId: '[data-testid="issuable-reference"]'
    issueTitle: '[data-testid="issuable-title"]'
    itemContainer: '[data-testid="issuable-card-link-overlay"]'
    widgetAnchor: '[data-testid="issuable-title"]'
```

**Matching behaviour:** The matcher tries each context's `isSupported` gate in
order. The first context that matches is used for item extraction. This gives
profile authors explicit control over priority.

**Backward compatibility:** The parser accepts both the old single-object
format and the new array format. A single object is automatically wrapped in a
one-element array.

### Changes

**`types.ts`:**

- `ProfileSelectors` gained optional `context?: string` field
- `ProfileDefinition.selectors` changed from `ProfileSelectors` to `ProfileSelectors[]`
- `PageMatchResult` gained `context: string` field

**`parser.ts`:**

- `parseSelectors()` now accepts both object and array formats
- New `parseSingleSelectorSet()` helper extracted from old `parseSelectors()`
- Explicit guard for missing `selectors` field with clear error message

**`matcher.ts`:**

- `matchPage()` iterates over contexts, uses first whose gate matches
- Logs include context label: `context "detail"` / `context "list"`

**`content.ts`:**

- `waitForSelector` in debug mode waits for ANY context's gate (joins with `,`)
- `applyDebugOverlays` shows overlays for ALL contexts with `context:type` labels
- Debug log now per-context summaries

**`kimai-debug-profile-editor.ts`:**

- Selector preview shows context labels: `[detail] isSupported`, `[list] issueId`

**`profiles/gitlab.yaml`:**

- Converted to multi-context format with `detail` and `list` contexts
- Bumped `profileVersion` to `2.0.0`

### Tests

6 new tests:

- Parser: multi-context array parsing, legacy single-object wrapping
- Matcher: first-match context selection, null when no context matches,
  priority when multiple contexts could match, default context label

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 111/111 tests pass (105 existing + 6 new)
- `pnpm build:firefox` — successful

---

## 2026-02-15 — List View Debugging & Debug/Non-Debug Parity

### Problem

List view on GitLab issue pages found 0 trackable items in non-debug mode,
even though debug mode showed all selectors matching correctly.

### Root Cause 1: Wrong `itemContainer` selector

The GitLab list profile used `[data-testid="issuable-card-link-overlay"]` as
`itemContainer`. This element is an empty `<a>` overlay (0 children, absolutely
positioned) used for click handling. The actual `issueId` and `issueTitle`
elements are **siblings** of the overlay, not descendants.

**Fix:** Changed `itemContainer` to `[data-testid="issuable-container"]`, which
is the `<li>` wrapping the entire card (overlay + content).

### Root Cause 2: Non-debug mode had no `waitForSelector`

Debug mode waited for the gate element + 500ms before scanning. Non-debug mode
called `runScan` immediately, racing against SPA rendering.

**Fix:** Added the same `waitForSelector` + 500ms delay to the non-debug path.
Deduplicated the gate-waiting code — both paths now share the same sequence.

### Root Cause 3: Debug overlays gave false positives

`applyDebugOverlays` queried each selector independently against `document`
(raw `deepQuerySelectorAll`). This is different from how `matchPage()` works,
which finds `itemContainer` elements first and then searches for `issueId` /
`issueTitle` **within** each container. When the container was wrong (the empty
overlay `<a>`), debug overlays still showed matches (because the selectors do
exist on the page globally), but `matchPage()` correctly found nothing inside
the containers.

**Fix:** `applyDebugOverlays` now receives the `matchPage()` result directly
and logs it alongside the raw selector overlays. The console output clearly
shows:

1. Raw selector match counts per context (what each selector finds globally)
2. `matchPage()` result (what the matcher actually extracted)
3. A warning if `matchPage()` returns null despite raw selectors finding elements

This ensures debug mode and non-debug mode use identical matching logic, making
discrepancies between "selectors match" and "items extracted" immediately visible.

### Changes

**`profiles/gitlab.yaml`:**

- List context `itemContainer` changed from `issuable-card-link-overlay` to
  `issuable-container`

**`content.ts`:**

- Non-debug path now uses `waitForSelector` + 500ms delay (same as debug)
- Deduplicated gate-waiting code (shared by both paths)
- `applyDebugOverlays` signature changed from `(profile, items[])` to
  `(profile, matchResult | null)` — receives full `matchPage()` result
- Debug console output now shows both raw selector counts and `matchPage()`
  results, with a warning when they diverge
- Removed temporary diagnostic `console.log` statements

**`matcher.ts`:**

- Removed temporary diagnostic logging from multi-item container scanning

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 112/112 tests pass

---

## Implement Tracking Start Per Item (#4)

### Problem

The track buttons injected by platform profiles only logged "Track requested"
to the console. Users could not actually start time tracking from the inline
buttons. The issue requires:

1. Start/stop tracking from the inline track button
2. Description derived from item ID and title
3. Customer/project/activity selection by the user
4. Smart URL pattern matching to remember and re-use settings

### Design Decisions

#### Decision 1: URL Pattern Matching Strategy

**Chosen: Walk up URL path segments to find stored settings.**

Given a URL like `https://gitlab.com/group/project/-/issues/42`:

1. Remove the last path segment (the item-specific part) → `https://gitlab.com/group/project/-/issues`
2. Check for stored settings at this pattern
3. If not found, remove another segment → `https://gitlab.com/group/project/-`
4. Continue until the domain root: `https://gitlab.com`
5. First match wins

**Save pattern:** When the user confirms settings, store them at the most
specific pattern (URL with last segment removed). This means all issues in the
same URL scope share the same customer/project/activity defaults.

**Why this approach?**

- The URL path structure reflects the organizational hierarchy of most
  platforms: domain → group/org → project → resource type → item ID.
- Removing the last segment gives the "container" URL — e.g. the issues list
  for a project. All issues in that project likely use the same
  customer/project/activity.
- Walking up the path provides fallback: if the user tracked an issue before
  in a different project under the same group, those settings are proposed.
- Domain-level matching is the last resort — useful for single-project Kimai
  users who always use the same settings.

**Alternatives considered:**

- Hostname-only matching: too coarse. A GitLab instance hosts many projects
  with different customers.
- Exact URL matching: too fine-grained. Every unique issue URL would need its
  own settings entry.
- Regex patterns: overpowered for this use case and harder for users to
  understand.

#### Decision 2: Tracking Settings Storage

**Chosen: Flat array of `UrlPatternEntry` objects in `browser.storage.local`.**

Each entry stores:

- `pattern` — the URL pattern key (origin + path prefix)
- `settings` — customer/project/activity IDs and cached names
- `lastUsed` — ISO timestamp for potential future cleanup

Names are cached alongside IDs so the confirmation dialog can show
"Acme Corp / Website / Development" without needing API calls to resolve
IDs to names.

**Why not a tree/trie structure?** The flat array is simpler to serialize
to `browser.storage.local` and the number of URL patterns a user accumulates
is unlikely to exceed a few dozen. Linear scan with Map-based lookup
(O(patterns × path_depth)) is fast enough.

#### Decision 3: Track Dialog as Shadow Root Overlay

**Chosen: Mount the track dialog via WXT's `createShadowRootUi()` as an
overlay.**

The track dialog is a Lit component (`<kimai-track-dialog>`) that needs:

- Cascading customer → project → activity dropdowns
- Pre-filled values from URL pattern match
- Styled consistently with the extension's design

Lit components cannot be injected directly into the page DOM from a WXT
content script due to esbuild's class field compilation interfering with
Lit's prototype setup (the `_$Ev` error documented earlier). However, Lit
works correctly inside WXT's managed Shadow Root UI.

The dialog is created on demand when the user clicks "Track" and removed
when they confirm or cancel. Only one dialog can be open at a time.

**Alternative considered:** Plain HTML dialog (like the track buttons).
Rejected because the cascading dropdown logic with async data loading is
complex enough to benefit from Lit's reactivity, and the dialog UI needs
enough styling that hand-rolled DOM would be unmaintainable.

#### Decision 4: Description Format

**Chosen: `"{issueId} {issueTitle}"` as the timesheet description.**

Example: `"project#42 Fix the login timeout bug"`

This format:

- Includes the full reference (e.g. `project#42`) for easy searching in Kimai
- Includes the human-readable title for context
- Is derived automatically — no user input needed

#### Decision 5: Track Button Stop Behavior

**Chosen: Stop button stops the active timer regardless of which item started it.**

When a timer is running, clicking "Stop" on any track button (including the
one that started it) stops the active timer. The extension only supports one
active timer at a time (Kimai's constraint).

The track button shows as "active" (green) when the active timesheet's
description contains the button's issue ID. This is a heuristic match —
it works because we control the description format.

### What Was Built

#### New Files

| File                                   | Purpose                                                               |
| -------------------------------------- | --------------------------------------------------------------------- |
| `src/lib/patterns/types.ts`            | TypeScript types for `TrackingSettings`, `UrlPatternEntry`            |
| `src/lib/patterns/matcher.ts`          | URL pattern generation, lookup, and save logic                        |
| `src/lib/patterns/index.ts`            | Barrel exports                                                        |
| `src/components/kimai-track-dialog.ts` | Lit dialog component (removed — replaced by plain HTML in content.ts) |
| `tests/unit/patterns/matcher.test.ts`  | 20 tests for URL pattern matching                                     |

#### Modified Files

| File                                 | Changes                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `src/lib/storage/index.ts`           | Added `urlPatterns` storage item                                                  |
| `src/lib/messages.ts`                | Added 3 new message types: `LookupUrlPattern`, `StartTrackItem`, `GetUrlPatterns` |
| `src/entrypoints/background.ts`      | Added handlers for the 3 new message types                                        |
| `src/entrypoints/content.ts`         | Track dialog flow: show dialog on click, start timer on confirm, close on cancel  |
| `tests/unit/storage/storage.test.ts` | Added test for `urlPatterns` storage item                                         |

#### New Message Types

| Message            | Purpose                                                                     |
| ------------------ | --------------------------------------------------------------------------- |
| `LookupUrlPattern` | Find stored tracking settings for a page URL (walks up path hierarchy)      |
| `StartTrackItem`   | Start a timer with issue ID/title as description, save URL pattern settings |
| `GetUrlPatterns`   | Retrieve all stored URL patterns (for future settings UI)                   |

#### User Flow

1. User visits a page with a matching platform profile (e.g. GitLab issue)
2. Track buttons appear next to detected issues
3. User clicks "Track" on an issue
4. Extension checks for stored URL pattern settings:
   - **Found:** Dialog shows pre-filled settings (customer/project/activity)
     with a "Change" link to switch to dropdowns
   - **Not found:** Dialog shows cascading dropdowns for selection
5. User clicks "Start Tracking"
6. Background starts a Kimai timer with description `"{issueId} {issueTitle}"`
7. URL pattern settings are saved for future use
8. Track button turns green with "Stop" label
9. User clicks "Stop" to end the timer

### Test Coverage

20 new tests in `tests/unit/patterns/matcher.test.ts`:

- `generatePatterns`: 8 tests (deep URL, single segment, root, no path,
  trailing slashes, query params, invalid URL, http URLs)
- `getSavePattern`: 3 tests (deep URL, single segment, root)
- `findMatchingPattern`: 5 tests (most specific match, fallback to less
  specific, no match, empty stored, domain-level match)
- `savePatternSettings`: 4 tests (add new, replace existing, preserve others,
  valid timestamp)

1 new test in `tests/unit/storage/storage.test.ts`:

- `urlPatterns` storage item default value

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 133/133 tests pass (112 existing + 21 new)
- `pnpm build` — Chrome MV3 build succeeds (268 kB total)

---

### Revision: Track Dialog — Lit + createShadowRootUi → Plain HTML + Manual Shadow Root

The initial design (Decision 3 above) called for a Lit component inside WXT's
`createShadowRootUi()`. This approach hit two blocking issues:

#### Issue 1: `_$Ev` Lit Lifecycle Error

Importing a Lit component in `content.ts` (even indirectly) registers its
custom element globally. When the element is instantiated — including inside
`createShadowRootUi` — esbuild's class field compilation interferes with
Lit's `ReactiveElement` prototype setup, producing:

```
TypeError: this._$Ev is not a function
```

This is the same root cause documented in the earlier "Fix `_$Ev` Lit Lifecycle
Error" section. Lit components work inside WXT's shadow root for the global
widget (`<kimai-widget>`) because that component is imported and registered in
a context where the timing works. But adding a second Lit import for the track
dialog destabilised the setup.

**Resolution:** The track dialog uses **zero Lit code**. All DOM is built with
`document.createElement()`, event listeners are attached manually, and state
is managed via closure variables.

#### Issue 2: CSS Security Error in Firefox

WXT's `createShadowRootUi()` generates a `<link rel="stylesheet">` tag
pointing to `moz-extension://…/content-scripts/content.css`. Firefox's
content security policy blocks loading `moz-extension://` resources from web
page origins. The console shows:

```
Security Error: Content at https://example.com may not load data from moz-extension://…
```

Chrome does not have this restriction — `chrome-extension://` CSS loads fine.
But the extension must work cross-browser.

**Resolution:** The dialog uses a **manually created Shadow Root**
(`host.attachShadow({ mode: 'open' })`) with styles injected as an inline
`<style>` element. No external CSS files are referenced.

#### Final Architecture

```
Track dialog:
  ├── Host: <div id="kimai-track-dialog-host"> appended to document.body
  ├── Shadow Root (manual, mode: 'open')
  │   ├── <style> with DIALOG_CSS constant (~150 lines)
  │   └── <div class="kimai-dialog-overlay">
  │       └── <div class="kimai-dialog">
  │           ├── Header (title + close button)
  │           ├── Body (saved settings view OR cascading dropdowns)
  │           └── Footer (Cancel + Start Tracking buttons)
  └── State: closure variables (selectedCustomerId, etc.)
```

Key implementation details:

- **Style isolation**: Shadow Root prevents page styles from affecting the
  dialog and dialog styles from leaking out. `:host { all: initial; }`
  resets inherited properties.
- **z-index**: `2147483647` (max 32-bit int) ensures the dialog floats above
  all page content.
- **Cascading dropdowns**: Three `<select>` elements with async `sendMessage()`
  calls to the background for data fetching. Customer → Project → Activity
  cascade via change handlers that disable downstream selects during loading.
- **Pre-fill from URL patterns**: `LookupUrlPattern` message returns stored
  settings. If found, a "Previously used settings" info box is shown with a
  "Change" link that switches to the dropdown view.
- **XSS prevention**: `escapeHtml()` helper sanitises any user-controlled
  strings before insertion via `innerHTML`.

#### Removed: `src/components/kimai-track-dialog.ts`

The Lit-based `KimaiTrackDialog` component (567 lines) was built during the
initial implementation attempt. It was **never imported** by any file in the
codebase — dead code. Removed from the repository. Recoverable from git
history if needed for popup/options pages where Lit works correctly.

---

## URL Pattern Management Panel

### Problem

Stored URL patterns (customer/project/activity settings per URL prefix) were
invisible to the user. There was no way to see, delete, or propagate patterns
to broader URL scopes. For example, a user who tracked an issue at
`example.com/customer/project/issues` might want those same settings to apply
to all of `example.com/customer` without having to track an item there first.

### Design Decisions

#### Decision 1: "Inherit upstream" via URL path walk-up

**Chosen: Reuse `generatePatterns()` to compute parent targets.**

`generatePatterns('https://host/a/b/c')` already produces
`['https://host/a/b', 'https://host/a', 'https://host']`. These are the
valid upstream targets. The user picks one, and the source pattern's settings
are copied to the target via `savePatternSettings()`.

If a pattern already exists at the target URL, the copy overwrites it. The
UI shows an "exists" badge next to occupied targets and relabels the button
as "Overwrite" to make this clear.

**Why not auto-propagate?** Automatic inheritance on save was considered but
rejected — it would create entries the user didn't explicitly request, making
the pattern list harder to manage.

#### Decision 2: Track button click event isolation

Track buttons are injected near or inside clickable host-page elements (links,
card overlays). `stopPropagation()` and `preventDefault()` are called on the
button's click handler to prevent the event from reaching host-page handlers.

#### Decision 3: Lit component for the panel

The pattern manager lives in the options page (extension context), where Lit
works correctly. Uses `<kimai-pattern-manager>` custom element with the same
visual design language as `<kimai-profile-manager>` (card layout, btn-danger,
btn-secondary, etc.).

### What Was Built

#### New Files

| File                                      | Purpose                                              |
| ----------------------------------------- | ---------------------------------------------------- |
| `src/components/kimai-pattern-manager.ts` | Lit component for URL pattern management in settings |

#### Modified Files

| File                                  | Changes                                                              |
| ------------------------------------- | -------------------------------------------------------------------- |
| `src/lib/messages.ts`                 | Added `DeleteUrlPattern` and `CopyUrlPatternUp` messages             |
| `src/entrypoints/background.ts`       | Added handlers for the 2 new messages                                |
| `src/entrypoints/content.ts`          | Added `stopPropagation()` + `preventDefault()` to track button click |
| `src/entrypoints/options/index.html`  | Added `<kimai-pattern-manager>` element                              |
| `src/entrypoints/options/main.ts`     | Import pattern manager component                                     |
| `tests/unit/patterns/matcher.test.ts` | Added 7 new tests (delete + copy upstream operations)                |

#### New Message Types

| Message            | Purpose                                               |
| ------------------ | ----------------------------------------------------- |
| `DeleteUrlPattern` | Remove a stored URL pattern by key                    |
| `CopyUrlPatternUp` | Copy settings from one pattern to a less specific one |

#### UI Features

- **Pattern list**: Shows all stored patterns sorted alphabetically with
  customer → project → activity chain and last-used timestamp
- **Delete**: Red "Delete" button per pattern, removes it from storage
- **Inherit upstream**: Expands a panel showing all valid parent patterns
  (from `generatePatterns`). Each target shows a "Copy" button (or
  "Overwrite" with an "exists" badge if that pattern already has settings)
- **Status messages**: Success/error feedback after operations

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 140/140 tests pass (133 existing + 7 new)
- `pnpm build` — Chrome MV3 build succeeds (274 kB total)

---

## Multi-Version Profile Support (#3)

### Problem

Profiles define CSS selectors for a specific platform's DOM structure, but
platforms change their markup across major versions. For example, Drupal.org
migrated from a Drupal 7 layout to a Drupal 10+ (GitLab-based) issue tracker.
A single set of selectors cannot work across both versions.

The extension needed a way to support multiple platform versions within a
single profile, so users don't need to manually pick the right profile for
their platform version.

### Design Decisions

#### Decision 1: Version Range on ProfileDefinition

**Chosen: Replace `platformVersion` (single string) with
`platformVersionMin` + `platformVersionMax` (range).**

- `platformVersionMin` (required): the oldest platform version this profile
  has working selectors for.
- `platformVersionMax` (optional): the newest tested version. If absent,
  the profile is assumed to work with all versions from min onward.
- The UI displays this as "7.0 – 11.x" (range) or "18.8+" (min only).

**Why not keep a single string?** A single version is ambiguous: does
"18.8" mean "only 18.8", "18.8+", or "tested up to 18.8"? Splitting into
min/max makes the semantics explicit.

#### Decision 2: Optional `platformVersion` on Selector Sets

**Chosen: Add optional `platformVersion` string to `ProfileSelectors`.**

Each selector set can annotate which platform version(s) it targets:

```yaml
selectors:
  - context: detail
    platformVersion: '>=10.0'
    isSupported: '.modern-view'
    # ...
  - context: detail-legacy
    platformVersion: '>=7.0 <10.0'
    isSupported: '.legacy-view'
    # ...
```

This annotation is **purely informational/documentary**. It is not enforced
at runtime. The `isSupported` CSS gate remains the actual discriminator —
different platform versions have different DOM structures, so the gate
naturally selects the correct selector set without needing version detection.

**Why not enforce version constraints?** Runtime version detection is
fragile and platform-specific. Each platform would need custom logic to
determine its version (meta tags, API calls, DOM inspection). The CSS gate
already serves as a reliable version proxy because DOM structure changes are
the exact reason different selectors are needed.

#### Decision 3: Backward Compatibility via `parseVersionRange()`

**Chosen: Accept both old `platformVersion` and new `platformVersionMin`
fields, with `platformVersionMin` taking precedence.**

The parser function `parseVersionRange()` handles three cases:

1. New format: `platformVersionMin` present → use it, optionally with
   `platformVersionMax`
2. Legacy format: only `platformVersion` present → map to
   `platformVersionMin`
3. Both present: `platformVersionMin` wins (explicit new format takes
   precedence)
4. Neither present: throw an error

This ensures:

- Existing YAML files using `platformVersion` continue to parse correctly
- Profiles downloaded from older registry versions still work
- No migration step needed for users with installed profiles

### What Was Changed

#### Type Changes (`src/lib/profiles/types.ts`)

| Before                                         | After                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ProfileDefinition.platformVersion: string`    | `ProfileDefinition.platformVersionMin: string` + `ProfileDefinition.platformVersionMax?: string`       |
| `ProfileRegistryEntry.platformVersion: string` | `ProfileRegistryEntry.platformVersionMin: string` + `ProfileRegistryEntry.platformVersionMax?: string` |
| —                                              | `ProfileSelectors.platformVersion?: string` (new optional field)                                       |

#### Parser Changes (`src/lib/profiles/parser.ts`)

- Added `parseVersionRange()` helper for backward-compatible version parsing
- Updated `parseProfileYaml()` to use `parseVersionRange()`
- Updated `parseRegistryYaml()` to use `parseVersionRange()`
- Updated `parseSingleSelectorSet()` to extract optional `platformVersion`

#### UI Changes

| Component                       | Change                                                               |
| ------------------------------- | -------------------------------------------------------------------- |
| `kimai-profile-manager.ts`      | Version display: "18.8+" or "7.0 – 11.x" via `_formatVersionRange()` |
| `kimai-debug-profile-editor.ts` | Validation message shows version range                               |

#### Profile YAML Updates

| File                     | Change                                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles/registry.yaml` | `platformVersion` → `platformVersionMin`, Drupal adds `platformVersionMax: '11.x'`                                                                                                       |
| `profiles/gitlab.yaml`   | `platformVersion` → `platformVersionMin`                                                                                                                                                 |
| `profiles/github.yaml`   | `platformVersion` → `platformVersionMin`                                                                                                                                                 |
| `profiles/jira.yaml`     | `platformVersion` → `platformVersionMin`                                                                                                                                                 |
| `profiles/drupal.yaml`   | Full rewrite: `platformVersionMin: '7.0'`, `platformVersionMax: '11.x'`, 4 selector sets with `platformVersion` annotations (detail + list for v10+, detail-legacy + list-legacy for v7) |

#### Test Changes

9 new tests:

- `parseProfileYaml`: legacy→min mapping, new min field, min+max, min
  takes precedence over legacy, missing version throws, selector-level
  platformVersion, mixed selectors with/without platformVersion
- `parseRegistryYaml`: new version range fields, legacy mapping

### How Multi-Version Profiles Work (End to End)

1. **Profile author** writes a YAML file with multiple selector sets,
   each targeting a different platform version via distinct `isSupported`
   gates and annotated with `platformVersion` for documentation.

2. **Parser** accepts both legacy `platformVersion` and new
   `platformVersionMin`/`platformVersionMax`. Selector-level
   `platformVersion` is parsed as metadata.

3. **Matcher** tries selector sets in order (unchanged behavior). The
   first context whose `isSupported` gate matches the page DOM is used.
   Modern platform pages match modern selectors; legacy pages match
   legacy selectors. No version detection needed.

4. **UI** displays the version range: "Drupal 7.0 – 11.x" or
   "GitLab 18.8+". Profile authors can annotate each selector set for
   clarity.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 149/149 tests pass (140 existing + 9 new)
- `pnpm build` — Chrome MV3 build succeeds (275 kB total)

---

## Iteration 12: CI/CD Pipeline & Automated Publishing

### Goal

Set up a GitLab CI/CD pipeline that automatically lints, tests, and builds
on every push, and supports automated publishing to Chrome Web Store and
Firefox AMO on version tags.

### Decision Log

1. **Pipeline trigger strategy**: Tag-based (`v*` semver tags) rather than
   merge-to-main. Browser extensions should not auto-publish on every
   commit — store submissions are irreversible and require review.

2. **Manual publish gate**: Publish jobs use `when: manual` so you must
   click "Play" in the GitLab UI after reviewing the release artifacts.
   This prevents accidental store submissions.

3. **Version management**: Manual bumps in `package.json` before tagging.
   Keeps things simple and explicit — no semantic-release magic.

4. **Distribution channels**: Chrome Web Store + Firefox AMO (both stores).

5. **Gecko ID**: Changed from placeholder `kimai-bp@example.com` to
   `kimai-bp@lakedrops.com`. This must match the ID registered on AMO.

6. **build:firefox cleanup**: Removed the local workaround that copied
   build output to `~/kimai-bp-ext` (was for Snap Firefox testing, not
   appropriate for CI or general use).

7. **JUnit test reporting**: Configured Vitest to output JUnit XML so
   GitLab can display test results in the merge request UI.

### Pipeline Architecture

```
Stages: lint → test → build → release → publish

┌─────────┐   ┌──────────┐   ┌─────────────┐   ┌─────────────────┐   ┌──────────────────┐
│  lint    │   │  test    │   │   build     │   │    release     │   │    publish       │
│─────────│   │──────────│   │─────────────│   │─────────────────│   │──────────────────│
│ lint    │──▶│ test:unit│──▶│build:chrome │──▶│ package        │──▶│ publish:chrome  │
│ format  │   │          │   │build:firefox│   │ gitlab-release │   │ publish:firefox  │
│typecheck│   │          │   │             │   │                │   │  (both manual)   │
└─────────┘   └──────────┘   └─────────────┘   └─────────────────┘   └──────────────────┘
  every push    every push     every push         tags only (v*)       tags only, manual
```

### Required GitLab CI/CD Variables

All stored in Settings > CI/CD > Variables, marked as **masked** and
**protected** (only available on protected branches/tags):

| Variable            | Purpose                                                     |
| ------------------- | ----------------------------------------------------------- |
| `CWS_CLIENT_ID`     | Google OAuth2 client ID for Chrome Web Store API            |
| `CWS_CLIENT_SECRET` | Google OAuth2 client secret                                 |
| `CWS_REFRESH_TOKEN` | Google OAuth2 refresh token                                 |
| `CWS_EXTENSION_ID`  | Chrome Web Store extension ID (assigned after first upload) |
| `AMO_API_KEY`       | Firefox AMO JWT issuer key                                  |
| `AMO_API_SECRET`    | Firefox AMO JWT secret                                      |

### One-Time Setup Required

1. **Chrome Web Store**: Register developer account ($5 fee), create
   extension listing manually for first upload, create Google Cloud
   project with CWS API enabled, generate OAuth2 credentials.

2. **Firefox AMO**: Register developer account, generate API credentials
   at addons.mozilla.org/developers/addon/api/key/, confirm the gecko ID
   matches the registered addon.

### Release Workflow

```bash
# 1. Bump version in package.json
#    e.g., "version": "0.1.0" → "version": "0.2.0"

# 2. Commit the version bump
git add package.json
git commit -m "chore: bump version to 0.2.0"

# 3. Tag and push
git tag v0.2.0
git push && git push --tags

# 4. Pipeline runs: lint → test → build → package → gitlab-release
#    Review the release artifacts on the GitLab Releases page

# 5. Manually trigger publish:chrome and/or publish:firefox in the pipeline UI
```

### Files Changed

- `.gitlab-ci.yml` — New file: full pipeline configuration
- `wxt.config.ts` — Replaced placeholder gecko ID with `kimai-bp@lakedrops.com`
- `package.json` — Cleaned up `build:firefox` script, added `web-ext` and
  `chrome-webstore-upload-cli` as devDependencies
- `vitest.config.ts` — Added JUnit reporter for GitLab test result display
- `.gitignore` — Added `test-results/`, `web-ext-artifacts/`, `.gitlab-ci-local/`

### Verification

- `pnpm typecheck` — passes
- `pnpm lint` — passes
- `pnpm test` — all tests pass, JUnit XML generated
- `pnpm build:chrome` — succeeds
- `pnpm build:firefox` — succeeds
- `.gitlab-ci.yml` — validated

---

## 2026-02-15 — README.md Creation

### What Was Done

Created `README.md` with comprehensive documentation of the extension:

- Project overview and feature list
- How-it-works explanation (profile-matched vs fallback modes)
- Installation from source (Chrome + Firefox)
- Configuration instructions (Kimai URL, API token, platform profiles)
- Development commands (dev, build, test, lint)
- Architecture diagram and key design principles
- Tech stack summary
- Platform profile documentation (schema, selector types, multi-version support)
- Profile development guide (debug mode, color-coded overlays)
- Release process
- License

### License Change: Private → GPL-3.0-or-later

Changed the project license from private/proprietary to GPL-3.0-or-later:

- Added standard `LICENSE` file with the full GNU GPL v3 text
- Updated `package.json`: replaced `"private": true` with `"license": "GPL-3.0-or-later"`
- Updated `README.md` license section to reference GPL-3.0 with a link to the LICENSE file

### Decision: Content Scope

Included all major features and architectural concepts but kept the README
focused on usage and contribution. Detailed decision logs and iteration
history remain in PROCESS.md. The README links to Kimai and WXT
documentation rather than duplicating their content.

---

## 2026-02-15 — Logo Redesign & Toolbar Icon Fix

### Problem: Toolbar Icon Not Displaying

The extension icon was not visible in the browser toolbar. Two root causes:

1. **SVG format not supported** — Chrome Manifest V3 requires PNG icons for
   the `icons` and `action.default_icon` manifest fields. All four icon files
   (`icon-16.svg` through `icon-128.svg`) were SVG. Chrome silently ignores
   SVG icon references.

2. **WXT auto-discovery expects PNG** — WXT automatically populates the
   manifest `icons` field by scanning `public/` for files matching
   `icon-{size}.png`. The `.svg` files were not discovered, so the generated
   manifest had no icon entries at all.

This affected both Chrome and Firefox and was not related to temporary
add-on loading.

### Design: New Clock-Based Logo

Replaced the plain "K on dark background" icon with a clock-themed design:

- **Dark slate rounded rectangle** background (`#1e293b`, `rx=20`)
- **Clock face** — green circle (`#22c55e`, 5px stroke)
- **12 hour markers** — major ticks at 12/3/6/9 (3px), minor ticks at
  other positions (2px)
- **Clock hands** — hour hand pointing to ~10 (5px), minute hand pointing
  to ~2 (3px), both with round linecaps
- **Center dot** — green filled circle
- **"K" branding** — bold green letter in the bottom-right corner (28px)

The clock motif reflects the time-tracking purpose. The "K" identifies it
as Kimai. The green-on-dark-slate color scheme is consistent with the
existing extension UI.

### Implementation

1. **Master SVG** — `public/icon-128.svg` redesigned with the clock layout.
   Uses only `<rect>`, `<circle>`, `<line>`, and `<text>` elements — no
   external fonts or images.

2. **PNG generation** — Added `scripts/generate-icons.mjs` using the `sharp`
   library to convert the master SVG to PNG at 16, 32, 48, and 128px.
   Sharp was added as a devDependency.

3. **Removed per-size SVGs** — Deleted `icon-16.svg`, `icon-32.svg`,
   `icon-48.svg`. Only the master `icon-128.svg` is kept as the source of
   truth.

4. **WXT auto-discovery now works** — The generated `manifest.json` correctly
   contains:
   ```json
   "icons": {
     "16": "icon-16.png",
     "32": "icon-32.png",
     "48": "icon-48.png",
     "128": "icon-128.png"
   }
   ```

### Files Changed

| File                         | Change                             |
| ---------------------------- | ---------------------------------- |
| `public/icon-128.svg`        | Redesigned with clock motif        |
| `public/icon-16.png`         | New (generated)                    |
| `public/icon-32.png`         | New (generated)                    |
| `public/icon-48.png`         | New (generated)                    |
| `public/icon-128.png`        | New (generated)                    |
| `public/icon-16.svg`         | Deleted                            |
| `public/icon-32.svg`         | Deleted                            |
| `public/icon-48.svg`         | Deleted                            |
| `scripts/generate-icons.mjs` | New — SVG-to-PNG conversion script |
| `package.json`               | Added `sharp` devDependency        |

### Verification

- `pnpm test` — 149/149 tests pass
- `pnpm build:chrome` — succeeds, manifest contains correct `icons` field
- `pnpm build:firefox` — succeeds, manifest contains correct `icons` field

---

## 2026-02-16 — Logo Redesign: K as Clock Hands

### Problem

The previous logo had a "K" letter placed in the bottom-right corner of the
clock face as a plain `<text>` element. The clock hands and K were separate,
unrelated visual elements. This felt disconnected — the K was branding
stuck on top of a clock rather than integrated into the design.

### Design Concept

Integrate the "K" letter into the clock by making its two right-side
diagonal strokes serve as the clock hands. The entire K is in a lighter
green (`#4ade80`) to contrast with the clock ring and markers (`#22c55e`):

- **K vertical spine**: centered on the clock at x=64, running from
  y=36 to y=92. Passes through the exact center of the clock face.
- **Upper-right diagonal**: extends from the center (64, 64) to
  (90, 34), pointing toward ~1:30 on the clock face. Acts as the
  minute hand.
- **Lower-right diagonal**: extends from the center (64, 64) to
  (90, 94), pointing toward ~4:30 on the clock face. Acts as the
  hour hand.
- **Junction dot**: lighter green circle at (64, 64) — the true
  center of the clock, where the diagonals meet the spine.

### Iteration: Off-Center Spine

The first attempt placed the K spine at x=46 (left of center) with
the diagonals in lighter green and the spine in darker green matching
the clock ring. Two problems:

1. The spine was not horizontally centered, so the clock hands did
   not emanate from the clock center — it looked wrong.
2. Using the same color for the spine and clock ring made the K
   hard to distinguish from the clock structure.

**Fix:** Moved the spine to x=64 (true center), made the entire K
character lighter green (`#4ade80`), keeping the clock ring and
markers in darker green (`#22c55e`). The K now clearly reads as a
distinct element overlaid on the clock.

### Why This Works

1. The K letter is immediately recognizable — vertical line + two
   angled strokes is the canonical K shape.
2. The diagonals naturally look like clock hands emanating from the
   center, especially in the lighter contrasting color.
3. The lighter K pops against the darker clock ring, making both
   elements clearly distinguishable.
4. At small sizes (16px, 32px), the K and clock circle remain
   legible — tested with generated PNGs.

### Iteration: White K + Shorter Hands

Changed the K from lighter green (`#4ade80`) to white (`#ffffff`) for
maximum contrast against the dark background and green clock. Also
shortened the two diagonal strokes by 20% — the original endpoints
reached close to the clock ring, making it feel crowded. The shorter
hands leave breathing room and better match real clock proportions.

Original diagonal endpoints: (90, 34) and (90, 94) — vectors (26, -30)
and (26, 30). At 80%: (20.8, -24) and (20.8, 24) → endpoints
(84.8, 40) and (84.8, 88).

### Color Choices

| Element       | Color     | Rationale                                 |
| ------------- | --------- | ----------------------------------------- |
| Clock ring    | `#22c55e` | Existing brand green (Tailwind green-500) |
| Hour markers  | `#22c55e` | Matches clock ring                        |
| K (all parts) | `#ffffff` | White — maximum contrast on dark slate    |
| Junction dot  | `#ffffff` | Matches the K, marks the center pivot     |
| Background    | `#1e293b` | Unchanged (Tailwind slate-800)            |

### What Changed

| File                  | Change                                                     |
| --------------------- | ---------------------------------------------------------- |
| `public/icon-128.svg` | Replaced clock hands + `<text>K` with integrated K strokes |
| `public/icon-128.png` | Regenerated                                                |
| `public/icon-48.png`  | Regenerated                                                |
| `public/icon-32.png`  | Regenerated                                                |
| `public/icon-16.png`  | Regenerated                                                |

### Verification

- PNGs generated via `node scripts/generate-icons.mjs`
- All four sizes (16, 32, 48, 128) visually verified — K and clock legible

---

## 2026-02-16 — Fix: Chrome Message Passing — Connection Test & Profile Loading Broken

### Problem

On Chromium (Linux, dev mode install from source), the extension settings page
could not test the Kimai connection or load profiles from the registry. All
features requiring background ↔ options page communication silently failed.
The extension installed fine and the settings UI rendered correctly.

### Root Cause

**`chrome.runtime.onMessage.addListener` does not support returning a Promise
from the listener callback.**

WXT's `@wxt-dev/browser` package (v0.1.36) exports:

```js
export const browser = globalThis.browser?.runtime?.id ? globalThis.browser : globalThis.chrome;
```

On Chromium, `globalThis.browser` is undefined (no WebExtension polyfill is
bundled), so all API calls go through `globalThis.chrome`. The Chrome
`chrome.runtime.onMessage` API requires the listener to:

1. Return the literal boolean `true` to indicate an async response
2. Call the `sendResponse` callback with the result

The original code returned the Promise from `handleMessage(msg)` directly:

```typescript
browser.runtime.onMessage.addListener((message, _sender) => {
  const msg = message as BackgroundMessage;
  return handleMessage(msg); // Returns a Promise — Chrome ignores this
});
```

In Firefox with the WebExtension polyfill (`globalThis.browser`), returning a
Promise from the listener works correctly. But on Chrome, the Promise return
is silently ignored. `chrome.runtime.sendMessage()` resolves immediately with
`undefined`, and the caller (options page) gets `undefined` instead of the
API response.

When the options page then checks `result.error`, it either throws a TypeError
(cannot read property of undefined) or treats it as a falsy success — either
way, the user sees no meaningful response.

### Investigation

1. Confirmed `@wxt-dev/browser` has no webextension-polyfill — it's a thin
   shim that picks `globalThis.browser` or `globalThis.chrome`.
2. Verified the built `background.js` uses `ce.runtime.onMessage.addListener`
   where `ce` resolves to `globalThis.chrome` on Chromium.
3. Confirmed no `sendResponse` callback usage anywhere in the built output.
4. The same code works on Firefox because Firefox natively supports the
   `browser.*` namespace with Promise-returning listeners.

### Fix (`src/entrypoints/background.ts`)

Changed the `onMessage` listener to use the `sendResponse` callback pattern
compatible with both Chrome and Firefox:

```typescript
browser.runtime.onMessage.addListener(
  (message: unknown, _sender: unknown, sendResponse: (response: unknown) => void) => {
    const msg = message as BackgroundMessage;
    handleMessage(msg)
      .then(sendResponse)
      .catch((err: unknown) => {
        sendResponse({ error: err instanceof Error ? err.message : 'Unknown error' });
      });
    return true; // Keep message channel open for async response
  },
);
```

Key changes:

- **`sendResponse` callback**: The third parameter of the listener. Called with
  the result when the async `handleMessage()` Promise resolves.
- **`return true`**: Tells Chrome to keep the message channel open until
  `sendResponse` is called. Without this, Chrome closes the channel immediately
  and the sender gets `undefined`.
- **`.catch()` handler**: Ensures `sendResponse` is always called, even if
  `handleMessage` throws an unhandled error. Returns an `ApiResult`-shaped
  error object so the caller's error handling works uniformly.

This pattern is compatible with both Chrome (`chrome.runtime.onMessage`) and
Firefox (`browser.runtime.onMessage`). Firefox supports both the Promise-return
and sendResponse patterns, so no Firefox regression.

### Why This Wasn't Caught Earlier

The extension was primarily developed and tested on Firefox (see earlier
PROCESS.md entries about Firefox-specific fixes). Firefox's native `browser.*`
API supports Promise returns from `onMessage` listeners, masking the Chrome
incompatibility. The first Chrome test revealed the issue.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 149/149 tests pass
- `pnpm build:chrome` — successful (283 kB total)
- Built output verified: listener takes 3 params, calls `sendResponse`, returns `true`

---

## 2026-02-16 — Fix: Type Error in Chromium — `customElements` is Null (#6)

### Problem

When navigating to an issue page in Chromium, the content script throws:

```
Uncaught TypeError: Cannot read properties of null (reading 'define')
    at content.js:4:7489
```

The error fires during the IIFE evaluation of the bundled content script,
before the `main()` function is called.

### Root Cause

The content script had a top-level `import '~/components/kimai-widget'` at
line 20. This import triggers a chain of side effects:

1. `kimai-widget.ts` imports `kimai-timer.ts`, `kimai-task-picker.ts`, and
   `kimai-tag-input.ts`
2. Each component uses Lit's `@customElement('kimai-...')` decorator
3. The decorator calls `customElements.define(tagName, class)` at class
   evaluation time (module-level side effect)

In Chromium, content scripts with `<all_urls>` matching can fire on
intermediate document states during navigation (e.g. `about:blank` pages
created before the target URL loads). In these states,
`window.customElements` may be `null`. Lit's built-in `@customElement`
decorator calls `customElements.define()` unconditionally — no null guard.

The error trace confirms the path:

- `content.js:645` — WXT IIFE bootstrap
- `content.js:99` — `@customElement('kimai-timer')` decorator application
- `content.js:8` — `__decorate` helper
- `content.js:4:7489` — `customElements.define(i, e)` — `customElements`
  is `null`

### Attempted Fix 1: Dynamic Import (insufficient)

Moved the top-level `import '~/components/kimai-widget'` to a dynamic
`await import('~/components/kimai-widget')` inside `injectGlobalWidget()`.

**Result:** The bundler (WXT/Vite) compiles content scripts as IIFEs, which
cannot use true ES module dynamic `import()`. The bundler inlines the
dynamic import as `Promise.resolve().then(() => module)`, meaning the
component classes and their `@customElement` decorators still execute at
IIFE evaluation time. The built output confirmed:

```js
G=ye([Ne("kimai-widget")],G);  // Ne = customElement, runs at IIFE eval
const pn=Object.freeze(...)     // pn = module namespace, already evaluated
```

The dynamic import was kept (it's semantically correct and will benefit if
WXT/Vite later supports code splitting for content scripts) but does not
solve the problem alone.

### Fix: `safeCustomElement` Decorator

Created `src/lib/safe-custom-element.ts` — a drop-in replacement for Lit's
`@customElement` that guards against `customElements` being null or
undefined:

```typescript
export function safeCustomElement(tagName: string) {
  return (clazz: typeof HTMLElement) => {
    if (typeof customElements !== 'undefined' && customElements !== null) {
      if (!customElements.get(tagName)) {
        customElements.define(tagName, clazz);
      }
      return;
    }
    // Deferred registration via DOMContentLoaded or queueMicrotask
  };
}
```

The guard has three paths:

1. **`customElements` available** (normal case): registers immediately —
   zero overhead. Also checks `customElements.get()` to prevent duplicate
   registration errors.
2. **`customElements` null, document loading**: defers via
   `DOMContentLoaded` event listener.
3. **`customElements` null, document ready**: defers via `queueMicrotask()`
   as a last resort.

Replaced `@customElement` with `@safeCustomElement` in the four components
bundled into the content script: `kimai-widget.ts`, `kimai-timer.ts`,
`kimai-task-picker.ts`, `kimai-tag-input.ts`. Other components (popup,
options, profile manager, etc.) are in separate entrypoints where
`customElements` is always available — no changes needed.

Built output confirmed the guard is present:

```js
typeof customElements<"u"&&customElements!==null
  ?customElements.get(n)||customElements.define(n,e)
  : // deferred path
```

### Changes

| File                                  | Change                                         |
| ------------------------------------- | ---------------------------------------------- |
| `src/lib/safe-custom-element.ts`      | **New** — safe decorator with null guard       |
| `src/entrypoints/content.ts`          | Removed top-level import, added dynamic import |
| `src/components/kimai-widget.ts`      | `@customElement` → `@safeCustomElement`        |
| `src/components/kimai-timer.ts`       | `@customElement` → `@safeCustomElement`        |
| `src/components/kimai-task-picker.ts` | `@customElement` → `@safeCustomElement`        |
| `src/components/kimai-tag-input.ts`   | `@customElement` → `@safeCustomElement`        |

### Decision: Why Not Use `registration: 'runtime'`?

WXT supports `registration: 'runtime'` for content scripts, which would give
the background script control over when the content script loads, potentially
avoiding the intermediate document state. However:

- It would require background script changes (programmatic injection logic)
- It changes the injection model from declarative to imperative
- The `safeCustomElement` approach is simpler, more targeted, and fixes the
  root cause (unguarded `customElements.define()`) regardless of when the
  script loads

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 149/149 tests pass
- `pnpm build` — Chrome MV3 build succeeds (284 kB total)
- Built output verified: `typeof customElements<"u"&&customElements!==null`
  guard present before all `customElements.define()` calls

---

## 2026-02-16 — AMO Validation: Missing `data_collection_permissions`

### Problem

Uploading the Firefox extension to addons.mozilla.org (AMO) produced a
validation error:

> `data_collection_permission property is missing`

Since November 3, 2025, Mozilla requires new extensions submitted to AMO to
include the `data_collection_permissions` property in
`browser_specific_settings.gecko`. This property declares what user data the
extension collects and transmits for storage/processing outside the extension.

Reference: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings#data_collection_permissions

### Decision: Declare `authenticationInfo` as Required

The extension transmits API credentials (Kimai URL + API token) to the
user-configured Kimai server. While this data goes to the user's own server
(not to the extension developer), it is technically data transmitted outside
the extension for processing. Declaring `authenticationInfo` is the most
accurate and safest choice for AMO review.

No optional data is collected — no analytics, no browsing history, no personal
data beyond what the user explicitly enters.

### Implementation

Added `data_collection_permissions` to the `browser_specific_settings.gecko`
block in `wxt.config.ts`:

```typescript
data_collection_permissions: {
  required: ['authenticationInfo'],
},
```

**WXT type workaround:** The WXT library types (`v0.20.17`) don't include
`data_collection_permissions` in the gecko settings type definition yet. Used
a spread with `Record<string, unknown>` type assertion to add the property
without TypeScript errors:

```typescript
...({
  data_collection_permissions: {
    required: ['authenticationInfo'],
  },
} as Record<string, unknown>),
```

This is a temporary workaround until WXT updates its type definitions.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm build:firefox` — successful
- Generated manifest contains `data_collection_permissions`:
  ```json
  "browser_specific_settings": {
    "gecko": {
      "id": "kimai-bp@lakedrops.com",
      "strict_min_version": "128.0",
      "data_collection_permissions": {
        "required": ["authenticationInfo"]
      }
    }
  }
  ```

---

## 2026-02-16 — AMO Validation: Unsafe innerHTML Assignments

### Problem

Mozilla Add-ons validation flagged 6 warnings:

> Warning: Due to both security and performance concerns, this may not be set
> using dynamic values which have not been adequately sanitized. This can lead
> to security issues or fairly serious performance degradation.
> Unsafe assignment to innerHTML

The warnings appeared in `chunks/index-Du_GoNuY.js` (Lit library) and
`content-scripts/content.js` (our content script code).

### Root Cause

`content.ts` used `innerHTML` extensively for:

1. **Track button content** — SVG play icon + text label
2. **Dialog header** — issue ID/title display (sanitized via `escapeHtml()`)
3. **Dialog body clearing** — `body.innerHTML = ''`
4. **Saved settings display** — customer/project/activity names
5. **Select dropdown resets** — placeholder `<option>` elements (20+ sites)
6. **Debug overlay container clearing** — `container.innerHTML = ''`

While the dynamic values were escaped via a custom `escapeHtml()` helper,
AMO's static analysis cannot verify this, and `innerHTML` is flagged
regardless of sanitization.

### Fix: Replace All innerHTML with DOM API Calls

Eliminated every `innerHTML` assignment in `content.ts`:

| Pattern                                               | Replacement                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------- |
| `button.innerHTML = \`\${PLAY_ICON} Track\``          | `setTrackButtonContent()` — builds SVG via `createElementNS()`    |
| `header.innerHTML = \`<h3>...\`\``                    | `createElement('h3')` + `textContent` + `appendChild()`           |
| `body.innerHTML = ''`                                 | `body.textContent = ''`                                           |
| `info.innerHTML = \`<div class="saved-label">...\`\`` | Structured `createElement()` + `textContent` calls                |
| `select.innerHTML = '<option ...>'`                   | `resetSelect()` helper using `textContent = ''` + `appendChild()` |
| `container.innerHTML = ''`                            | `container.textContent = ''`                                      |

**Key helper functions added:**

- `createPlayIcon()` — builds SVG play icon using `createElementNS()` with
  proper SVG namespace
- `createActiveDot()` — builds the pulsing dot `<span>` for active state
- `setTrackButtonContent(button, isActive)` — sets button content safely
- `createPlaceholderOption(text)` — creates an `<option>` element
- `resetSelect(select, placeholder)` — clears and resets a `<select>`

**Removed:** `escapeHtml()` function — no longer needed since all user-
controlled text is set via `textContent` (which is inherently XSS-safe).

### Remaining innerHTML: Lit Library Internals

Two `innerHTML` assignments remain in the build output, both from Lit's
template engine:

```javascript
// Lit's createElement — parses trusted HTML templates into <template> elements
const s = T.createElement('template');
return ((s.innerHTML = e), s);
```

This is Lit's standard template parsing pattern. Setting `innerHTML` on a
`<template>` element is safe — template content is inert (no script
execution). This is a third-party library internal that cannot be changed
without forking Lit. AMO reviewers should recognize this as a standard Lit
pattern.

### Minimum Firefox Version Update

Also bumped `strict_min_version` from `128.0` to `145.0` in
`wxt.config.ts`.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 149/149 tests pass
- `pnpm build:firefox` — successful
- Build output: 0 `innerHTML` in extension code; 2 remaining are Lit
  internals (1 in shared chunk, 1 in content script bundle)

---

## 2026-02-16 — Migrate kimai-widget and kimai-popup to Vanilla Web Components

### Problem

AMO validation flagged `innerHTML` usage from Lit's template engine internals.
The content script bundle and popup bundle both included Lit's HTML template
parser which uses `innerHTML` on `<template>` elements. While technically safe
(template content is inert), AMO's static analysis cannot verify this and flags
it as an unsafe assignment.

Additionally, Lit's `_$Ev` lifecycle error (documented earlier) made it
impossible to use Lit components injected directly into page DOM outside WXT's
managed shadow root.

### Decision: Migrate to Vanilla HTMLElement

Replaced Lit-based `KimaiWidget` and `KimaiPopup` with plain `HTMLElement`
subclasses. This eliminates ALL Lit imports from the content script and popup
entry points.

**Migration rules applied:**

1. Extend `HTMLElement`, not `LitElement`
2. Use `this.attachShadow({ mode: 'open' })` in constructor
3. Styles injected as `<style>` element with `textContent` (copied from Lit
   `static styles`)
4. All DOM built with `document.createElement()`, `textContent`,
   `appendChild()` — zero `innerHTML`
5. Use `connectedCallback()` / `disconnectedCallback()` lifecycle hooks
6. State changes update only affected DOM elements (no full re-render)
7. Same custom element tag names, same public API
8. Registration guarded: `if (typeof customElements !== 'undefined' && ...)`
9. No imports from `lit`, `lit/decorators.js`, or `~/lib/safe-custom-element`

### Changes

| File                             | Change                                 |
| -------------------------------- | -------------------------------------- |
| `src/components/kimai-widget.ts` | Full rewrite: LitElement → HTMLElement |
| `src/components/kimai-popup.ts`  | Full rewrite: LitElement → HTMLElement |

### Architecture Notes

**kimai-widget.ts:**

- Builds DOM tree once in `connectedCallback()` via `_buildDOM()`
- Stores references to mutable elements (`_collapseBtn`, `_body`, `_timerEl`,
  `_taskPickerEl`, `_textarea`)
- `_toggleCollapse()` updates only the body class and button text
- `_syncTimerProperties()` sets properties directly on the timer element
- Event listeners bound once, removed in `disconnectedCallback()`

**kimai-popup.ts:**

- Two render paths: `_renderNotConfigured()` and `_renderConfigured()`
- `_render()` clears `_contentRoot` and rebuilds based on `_configured` state
- Connection status updates via `_updateStatus()` which modifies only the
  status element's class and text
- Storage watcher on `activeTimesheet` maintained from original implementation
- `browser.runtime.openOptionsPage()` call preserved for settings link

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 149/149 tests pass
- `pnpm build` — Chrome MV3 build succeeds (277 kB total)
- Content script build: 0 `innerHTML` usage
- Popup build: 0 `innerHTML` usage
- Only remaining `innerHTML`: Lit internals in options page chunk (options page
  components not yet migrated)

---

## 2026-02-16 — Migrate kimai-timer, kimai-task-picker, kimai-tag-input to Vanilla Web Components

### Problem

The three core UI components (`kimai-timer`, `kimai-task-picker`,
`kimai-tag-input`) still used Lit (`LitElement`, `@property`, `@state`,
`@query`, `html`/`css` tagged template literals, `@safeCustomElement`
decorator). These Lit imports caused the bundler to include Lit's template
engine in chunks shared by the content script and popup, which uses
`innerHTML` internally for template parsing. AMO validation flags all
`innerHTML` usage.

### Decision: Same Migration Pattern as kimai-widget/kimai-popup

Applied the identical vanilla HTMLElement migration pattern documented in the
previous entry:

1. Extend `HTMLElement`, not `LitElement`
2. `this.attachShadow({ mode: 'open' })` in constructor
3. CSS copied exactly from Lit `static styles` into a `const STYLES` string,
   injected via `<style>` element with `textContent`
4. All DOM built with `document.createElement()`, `textContent`,
   `appendChild()` — zero `innerHTML`
5. `connectedCallback()` / `disconnectedCallback()` lifecycle hooks
6. Mutable elements stored as private refs, updated in `_render()` methods
7. Same custom element tag names, same public API, same events dispatched
8. Registration guarded: `if (typeof customElements !== 'undefined' && ...)`
9. No imports from `lit`, `lit/decorators.js`, or `~/lib/safe-custom-element`
10. Kept all imports from `~/lib/messages`, `~/lib/storage`, `~/lib/api/types`
11. Exported `TaskSelection` interface from `kimai-task-picker.ts`
12. Kept `declare global { interface HTMLElementTagNameMap }` blocks

### Component-Specific Notes

**kimai-timer.ts:**

- DOM built once in constructor: `_timerDisplay`, `_descriptionEl`,
  `_buttonEl`, `_errorEl`
- Single click handler on button delegates to `_handleStart()` or
  `_handleStop()` based on `_activeEntry` state
- `_render()` updates timer text, description visibility, button class/text/
  disabled state, error visibility
- `activeTimesheet.watch()` triggers `_render()` on storage change
- `_startTicking()` calls `_render()` every second via `setInterval`

**kimai-task-picker.ts:**

- Three label+select+loading-span groups built in constructor
- `_populateSelect()` helper clears and rebuilds `<option>` elements for a
  given data array — used for all three dropdowns
- Loading state toggles `display` between the loading span and select element
- Same cascading fetch pattern: customer change → fetch projects → project
  change → fetch activities
- Dispatches `task-selected` CustomEvent with same `TaskSelection` detail

**kimai-tag-input.ts:**

- Tags container with input built once in constructor
- `_renderTags()` removes all tag chip spans (everything except the input),
  then rebuilds from `_tags` array using `insertBefore(tagSpan, this._input)`
- `_renderSuggestions()` clears and rebuilds the suggestions dropdown
- Debounced autocomplete unchanged (300ms timer)
- `\u00D7` character used for the remove button (same as `&times;` in the
  Lit template)
- Blur handler with 200ms `setTimeout` preserved for click-before-blur timing

### Changes

| File                                  | Change                                 |
| ------------------------------------- | -------------------------------------- |
| `src/components/kimai-timer.ts`       | Full rewrite: LitElement → HTMLElement |
| `src/components/kimai-task-picker.ts` | Full rewrite: LitElement → HTMLElement |
| `src/components/kimai-tag-input.ts`   | Full rewrite: LitElement → HTMLElement |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test` — 149/149 tests pass
- `pnpm build` — Chrome MV3 build succeeds (280 kB total)
- All three migrated files: 0 imports from `lit` or `lit/decorators.js`
- All three migrated files: 0 `innerHTML` usage
- Build output `innerHTML` only in options page chunk (Lit components not yet
  migrated: kimai-options, kimai-profile-manager, kimai-pattern-manager,
  kimai-debug-profile-editor)

---

## 2026-02-16 — Migrate Options Page Components to Vanilla Web Components

### Problem

The four remaining Lit-based components in the options page
(`kimai-options`, `kimai-profile-manager`, `kimai-pattern-manager`,
`kimai-debug-profile-editor`) kept Lit's template engine in the options
chunk, producing `innerHTML` usage in the build output. To achieve zero
`innerHTML` in the entire extension build, these must also be migrated.

### Decision: Same Vanilla HTMLElement Pattern

Applied the identical migration pattern used for the content script and
popup components:

1. Extend `HTMLElement`, not `LitElement`
2. `this.attachShadow({ mode: 'open' })` in constructor
3. CSS copied exactly from Lit `static styles` into a `<style>` element
   with `textContent`
4. All DOM built with `document.createElement()`, `textContent`,
   `appendChild()` — zero `innerHTML`
5. `connectedCallback()` lifecycle hooks for async init
6. State changes update only affected DOM elements via private `_render()`
7. Same custom element tag names, same public API, same events dispatched
8. Registration guarded: `if (typeof customElements !== 'undefined' && ...)`
9. No imports from `lit`, `lit/decorators.js`, or `~/lib/safe-custom-element`
10. Kept all non-Lit imports unchanged
11. Kept `declare global { interface HTMLElementTagNameMap }` blocks

### Component-Specific Notes

**kimai-options.ts:**

- DOM built once in constructor: card with header, URL/token input fields,
  save/test buttons, status message, debug toggle
- `_render()` updates button disabled/text states and status message
  visibility/class/text
- `debugMode.watch()` updates checkbox state externally
- `connectedCallback()` reads stored values and sets input values

**kimai-profile-manager.ts (627 lines → largest component):**

- Three sections built in constructor: installed list, registry section
  (hidden by default), status message
- `_buildInstalledProfileCard()` builds a complete card for each profile
  with toggle switch, remove button, domain tags with remove buttons,
  and conditional add-domain input row
- `_buildRegistryEntryCard()` builds registry entry cards with install
  button state reflecting installed/installing status
- `_renderInstalledList()` and `_renderRegistryList()` clear their
  containers and rebuild from data arrays
- `_formatVersionRange()` preserved: "18.0+" or "16.0 – 18.x"
- En-dash character `\u2013` used directly (equivalent to `–`)

**kimai-pattern-manager.ts:**

- Pattern list built dynamically via `_buildPatternCard()` for each entry
- Settings line uses `\u2192` (→) and `\u00A0` (nbsp) for the Customer
  → Project → Activity display
- Inherit upstream panel built conditionally when `_expandedPattern`
  matches the pattern, with upstream targets from `generatePatterns()`
- "exists" badge and "Copy"/"Overwrite" button text based on
  `existingPatterns` set

**kimai-debug-profile-editor.ts:**

- YAML textarea with Tab-to-indent handling preserved
- `_validate()` uses `parseProfileYaml()` for live validation, stores
  parsed selectors for preview
- Version display uses `\u2013` (en-dash) for range: "16.0 – 18.x"
- Selector preview rebuilt in `_render()` by clearing and rebuilding
  `<dl>` with `<dt>`/`<dd>` pairs
- `PROFILE_TEMPLATE` constant preserved for template button

### Changes

| File                                           | Change                                 |
| ---------------------------------------------- | -------------------------------------- |
| `src/components/kimai-options.ts`              | Full rewrite: LitElement → HTMLElement |
| `src/components/kimai-profile-manager.ts`      | Full rewrite: LitElement → HTMLElement |
| `src/components/kimai-pattern-manager.ts`      | Full rewrite: LitElement → HTMLElement |
| `src/components/kimai-debug-profile-editor.ts` | Full rewrite: LitElement → HTMLElement |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test` — 149/149 tests pass
- `pnpm build` — Chrome MV3 build succeeds (267 kB total)
- All four migrated files: 0 imports from `lit` or `lit/decorators.js`
- All four migrated files: 0 `innerHTML` usage
- Build output chunks: 0 `innerHTML` usage — Lit fully eliminated from
  the options page bundle

---

## 2026-02-16 — Lit Removal Cleanup: Delete Dead Code & Remove Dependency

### Problem

After migrating all 9 components from Lit to vanilla `HTMLElement`, several
cleanup tasks remained:

1. `src/components/kimai-track-button.ts` — dead code (Lit component replaced
   by plain DOM buttons in `content.ts`, never imported by any file)
2. `src/lib/safe-custom-element.ts` — Lit-specific decorator helper, no longer
   needed since all components now use guarded `customElements.define()` directly
3. `lit` dependency in `package.json` — no longer imported anywhere

### Changes

| File                                   | Change                                         |
| -------------------------------------- | ---------------------------------------------- |
| `src/components/kimai-track-button.ts` | **Deleted** — orphaned dead code               |
| `src/lib/safe-custom-element.ts`       | **Deleted** — no longer used                   |
| `package.json`                         | Removed `lit` dependency via `pnpm remove lit` |

### Verification

After cleanup:

- **Zero** remaining imports of `lit`, `lit/decorators.js`, or
  `safe-custom-element` in `src/` or `tests/`
- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test` — 149/149 tests pass
- `pnpm build:firefox` — successful (267 kB total)
- **Zero `innerHTML`** in entire Firefox build output (all `.js` files under
  `.output/firefox-mv3/`)

### Summary: Lit Framework Fully Removed

The Lit web component framework has been completely eliminated from the
project:

- **9 components** migrated from `LitElement` to vanilla `HTMLElement`
- **2 dead files** deleted (`kimai-track-button.ts`, `safe-custom-element.ts`)
- **`lit` npm package** removed from dependencies (saves ~5 KB min+gzip from
  every bundle that previously imported it)
- **Build output** contains zero `innerHTML` assignments — the hard AMO
  compliance requirement is met
- **All 149 tests** continue to pass with no changes to test files
- **Bundle size** reduced from 284 kB to 267 kB (Chrome MV3 total)

---

## 2026-02-17 — Fix: Build and Dev Commands Target Both Browsers

### Problem

`pnpm build` only built for Chrome (the WXT default). `pnpm dev` also only
targeted Chrome. The project is a cross-browser extension (Chrome + Firefox),
so the top-level commands should target both browsers.

### Fix

Updated `package.json` scripts:

| Script       | Before            | After                                                             |
| ------------ | ----------------- | ----------------------------------------------------------------- |
| `dev`        | `wxt`             | `wxt --browser chrome & wxt --browser firefox & wait`             |
| `dev:chrome` | _(did not exist)_ | `wxt --browser chrome`                                            |
| `build`      | `wxt build`       | `wxt build --browser chrome && wxt build --browser firefox --mv3` |
| `zip`        | `wxt zip`         | `wxt zip --browser chrome && wxt zip --browser firefox --mv3`     |

- `dev` runs both browsers in parallel using shell background jobs (`&`) with
  `wait` so the process doesn't exit until both dev servers stop.
- `dev:chrome` added as the single-browser counterpart to `dev:firefox`.
- `build` and `zip` run sequentially (`&&`) because each writes to a separate
  `.output/` subdirectory and sequential execution avoids any resource contention.
- `build:chrome`, `build:firefox`, `dev:firefox` unchanged.

Also updated AGENTS.md to document the corrected command list.

### Verification

- `pnpm build` — Chrome MV3 + Firefox MV3 both build successfully (267 kB each)

---

## 2026-02-18 — Fix: Console Errors on Sites Without Matching Profiles (#7)

### Problem

When visiting any page that has no matching platform profile (e.g.
`https://ecaguide.org/modeler-storybook`), the browser console shows:

```
[kimai-bp:content] Content script loaded
[kimai-bp:content] No profile matched, showing global widget
Security Error: Content at https://ecaguide.org/… may not load or link to
  moz-extension://0acdd385-5b26-409f-a4ad-cb34570eab5e/content-scripts/content.css.
TypeError: can't access property "bind", this._onTaskSelected is undefined
TypeError: can't access property "bind", this._onTaskSelected is undefined
```

Two distinct errors on every page that doesn't match a profile.

### Root Cause 1: `cssInjectionMode: 'ui'` in Content Script

`content.ts` declared `cssInjectionMode: 'ui'` in `defineContentScript()`.

This option tells WXT to inject the content script's CSS bundle into the
Shadow Root of any UI created with `createShadowRootUi()`. To do this, WXT
generates a `<link rel="stylesheet" href="moz-extension://…/content-scripts/content.css">`
element at the time `createShadowRootUi()` is called.

Firefox enforces a strict Content Security Policy on web page origins —
resources from `moz-extension://` URLs cannot be loaded by cross-origin web
pages. The `Security Error` fires every time the global widget is mounted.

Additionally, the content script does **not import any CSS files**. All styles
in the widget components are injected as inline `<style>` elements with
`textContent` (a deliberate choice from the Lit→HTMLElement migration). The
`cssInjectionMode: 'ui'` option had no benefit — it only added a broken CSS
link that Firefox rejected.

**Chrome does not have this restriction** (`chrome-extension://` URLs load
without CSP issues), which is why the error only appeared in Firefox.

**Fix:** Removed `cssInjectionMode: 'ui'` from `defineContentScript()` in
`content.ts`. Without this option, WXT does not generate any `<link>` tags,
and `createShadowRootUi()` works correctly using only the inline styles
provided by the widget components.

### Root Cause 2: `_onTaskSelected` Undefined in kimai-widget.ts

After the Security Error fires, Firefox partially aborts the content script
context. The subsequent error:

```
TypeError: can't access property "bind", this._onTaskSelected is undefined
```

occurs during `KimaiWidget`'s initialization. The class had:

```typescript
// Class field initializer — runs at construction time
private _boundOnTaskSelected = this._onTaskSelected.bind(this);
```

With `useDefineForClassFields: false` in `tsconfig.json` (TypeScript emits
class fields as constructor assignments), the field initializer runs during
`super()` before the constructor body completes. In a partially aborted script
context (after the CSS Security Error), `this._onTaskSelected` may not be
accessible as expected, resulting in `undefined.bind(this)` throwing the
TypeError.

Even outside the abort scenario, initializing bound handlers as class field
initializers is fragile — the binding depends on method prototype availability
at the exact moment field initializers execute.

**Fix:** Changed the bound handler fields in `kimai-widget.ts` to use
no-op placeholder values as field initializers, and moved the actual `.bind()`
calls to the top of `_buildDOM()` (which is called from `connectedCallback()`
when the element is fully attached to the DOM and the prototype chain is
guaranteed to be intact):

```typescript
// Field declarations with safe no-op placeholders
private _boundOnTaskSelected: EventListener = () => {};
private _boundOnDescriptionInput: EventListener = () => {};
private _boundToggleCollapse: () => void = () => {};

// Real binding in _buildDOM(), called from connectedCallback()
private _buildDOM(): void {
  this._boundOnTaskSelected = this._onTaskSelected.bind(this) as EventListener;
  this._boundOnDescriptionInput = this._onDescriptionInput.bind(this) as EventListener;
  this._boundToggleCollapse = this._toggleCollapse.bind(this);
  // ... DOM construction
}
```

This ensures the bound handlers are always set to the correct functions before
any DOM event listeners are attached, regardless of script context state.

### Files Changed

| File                             | Change                                                                |
| -------------------------------- | --------------------------------------------------------------------- |
| `src/entrypoints/content.ts`     | Removed `cssInjectionMode: 'ui'` from `defineContentScript()`         |
| `src/components/kimai-widget.ts` | Moved bound handler initialization from class fields to `_buildDOM()` |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test:unit` — 149/149 tests pass

---

### Follow-up: NotSupportedError — Unable to re-attach to existing ShadowDOM

After the first fix landed, a new error appeared on the same pages:

```
[kimai-bp:content] No profile matched, showing global widget
NotSupportedError: Element.attachShadow: Unable to re-attach to existing ShadowDOM
```

**Root cause:** `createShadowRootUi` delegates to `@webext-core/isolated-element`'s
`createIsolatedElement()`, which does:

```js
const parentElement = document.createElement(name); // name = 'kimai-widget'
const shadow = parentElement.attachShadow({ mode }); // SECOND attachShadow — throws
```

With `name: 'kimai-widget'`, `document.createElement('kimai-widget')` upgrades the
element to a `KimaiWidget` instance, running `KimaiWidget`'s constructor which calls
`this.attachShadow({ mode: 'open' })` — the **first** attach. Then `createIsolatedElement`
immediately calls `parentElement.attachShadow()` on the same element — the **second**
attach — which throws `NotSupportedError`.

**Fix:** Changed `name: 'kimai-widget'` to `name: 'kimai-widget-host'` in the
`createShadowRootUi()` call in `injectGlobalWidget()`. `kimai-widget-host` is not a
registered custom element, so `document.createElement('kimai-widget-host')` creates a
plain `HTMLElement`. `createIsolatedElement` attaches its shadow root to this host and
builds its isolated DOM inside it. The actual `<kimai-widget>` element is then created
separately inside `onMount()` — where `KimaiWidget`'s own `attachShadow` call is the
only one on that element.

**File changed:** `src/entrypoints/content.ts` — `name: 'kimai-widget'` →
`name: 'kimai-widget-host'` with an explanatory comment.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test:unit` — 149/149 tests pass

---

### Follow-up 2: TypeError — `this._buildDOM is not a function`

After fixing the double `attachShadow`, a new error appeared:

```
[kimai-bp:content] No profile matched, showing global widget
TypeError: this._buildDOM is not a function
```

**Root cause:** `KimaiWidget.connectedCallback()` called `this._buildDOM()`.
In certain Chromium/WXT lifecycle edge cases — specifically during element
upgrade (when `customElements.define` runs after the element is already in the
DOM) — the browser calls `connectedCallback` on the element before the full
prototype chain is resolved. In this state, `this._buildDOM` appears as
`undefined` even though `_buildDOM` exists on `KimaiWidget.prototype` in the
compiled output.

The underlying pattern: WXT's `createShadowRootUi` attaches the shadow host to
the document first, then calls `onMount`. Inside `onMount`, `document.createElement('kimai-widget')` creates and immediately connects the element to the (now-live) shadow DOM. If `customElements.define('kimai-widget', KimaiWidget)` has already run, the element is upgraded on connection and `connectedCallback` fires. But the upgrade path in some browser versions does not guarantee that prototype method lookups work before the constructor's class-field assignments have completed — producing the `_buildDOM is not a function` error.

**Fix:** Moved all DOM construction — `attachShadow`, handler binding, and the full DOM tree build — into the **constructor**, eliminating `connectedCallback` as the initialization entry point. The constructor always runs with a fully intact prototype chain, so all private methods (`_onTaskSelected`, `_onDescriptionInput`, `_toggleCollapse`, `_buildDOM`) are accessible via `this` at bind/call time.

Key changes in `kimai-widget.ts`:

- Bound handler fields declared with `!` (definitely assigned in constructor)
- `this._boundOnTaskSelected`, `_boundOnDescriptionInput`, `_boundToggleCollapse` bound in constructor body (not as class-field initializers)
- `this.attachShadow({ mode: 'open' })` remains in constructor
- `this._buildDOM()` called from constructor (not from `connectedCallback`)
- `connectedCallback()` removed entirely
- `disconnectedCallback()` kept for cleanup

**File changed:** `src/components/kimai-widget.ts`

**Commit:** `1419523` — fix: build KimaiWidget DOM in constructor to avoid connectedCallback prototype timing (#7)

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test:unit` — 149/149 tests pass

---

### Follow-up 3: TypeError — `this._onTaskSelected is undefined` (again)

After moving construction into the constructor, the original error returned:

```
[kimai-bp:content] No profile matched, showing global widget
TypeError: can't access property "bind", this._onTaskSelected is undefined
```

**Root cause diagnosis (definitive):** The underlying cause of every error in
this chain is the same Firefox behaviour: during the **custom element upgrade
reaction**, Firefox runs the constructor via `Reflect.construct` before the
prototype chain is fully wired to `this`. In this state, prototype method
lookups (`this._onTaskSelected`, `this._buildDOM`, etc.) return `undefined`.
This happens regardless of whether the method call is in `connectedCallback`,
called via `.bind()` in the constructor body, or called as a plain function call
in the constructor body.

Each previous fix merely moved the failing prototype lookup to a different
callsite; the root issue — relying on prototype methods being accessible via
`this` during construction — was never addressed.

**Definitive fix:** Convert **all** private methods in `KimaiWidget` that are
called during or after construction into **private readonly arrow function class
fields**. Arrow fields are own-property assignments emitted in declaration order
— they are set as part of class-field initialization, which esbuild places in
the constructor body in source order, before the constructor's explicit body
runs. They capture `this` via closure and never require a prototype lookup.

Specific conversions in `kimai-widget.ts`:

| Before (prototype method)           | After (arrow field)                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `private _onTaskSelected(e) {}`     | `private readonly _boundOnTaskSelected: EventListener = (e) => {}` (inlined)     |
| `private _onDescriptionInput(e) {}` | `private readonly _boundOnDescriptionInput: EventListener = (e) => {}` (inlined) |
| `private _toggleCollapse() {}`      | `private readonly _boundToggleCollapse = () => {}`                               |
| `private _buildDOM() {}`            | `private readonly _buildDOM = () => {}`                                          |
| `private _syncTimerProperties() {}` | `private readonly _syncTimerProperties = () => {}`                               |
| `private _render() {}`              | `private readonly _render = () => {}`                                            |

The separate `_onTaskSelected`, `_onDescriptionInput`, and `_toggleCollapse`
prototype methods are also removed — their logic is inlined directly into the
corresponding arrow field event listeners.

The constructor is now minimal:

```typescript
constructor() {
  super();
  this.attachShadow({ mode: 'open' });
  this._buildDOM(); // arrow field, guaranteed set before this line
}
```

The compiled output is a **single constructor** with all logic as
closure-captured arrow functions. No prototype lookup occurs at any point during
or after construction.

**File changed:** `src/components/kimai-widget.ts`

**Commit:** `e0a8728` — fix: convert all KimaiWidget methods to arrow fields to eliminate prototype lookups (#7)

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test:unit` — 149/149 tests pass
- Build output verified: `class Le extends HTMLElement { constructor() { super(), ...[all arrow field assignments]..., this.attachShadow(...), this._buildDOM() } disconnectedCallback() {...} }` — no prototype methods

---

## 2026-02-18 — Fix #7 Iteration 6: kimai-timer, kimai-task-picker, remove global widget

### Problem

After fixing `KimaiWidget`, two more Firefox upgrade-reaction errors remained:

1. `TypeError: this._watchActiveTimesheet is not a function` — `kimai-timer`'s `connectedCallback` called a prototype method during upgrade.
2. `TypeError: this._fetchCustomers is not a function` — `kimai-task-picker`'s `connectedCallback` called a prototype method during upgrade.
3. **Global widget on ALL unmatched pages** — the `else` branch in `content.ts` always injected the global floating widget on pages with no profile match, causing errors (and undesired UX) on arbitrary sites.

### Fix Applied

Same pattern as `KimaiWidget` — convert all private methods to **readonly arrow function class fields**.

#### `src/components/kimai-timer.ts`

Full rewrite: all private methods converted to `private readonly` arrow fields:

- `_formatTime`, `_render`, `_clearInterval`, `_startTicking`, `_watchActiveTimesheet`, `_refreshActiveTimesheets`, `_handleStart`, `_handleStop`

`connectedCallback` removed entirely. `_watchActiveTimesheet()` and `_refreshActiveTimesheets()` now called from the constructor. `disconnectedCallback` retained for cleanup.

#### `src/components/kimai-task-picker.ts`

`_fetchCustomers` converted from prototype method to `private readonly` arrow field. Old `connectedCallback` removed. `this._fetchCustomers()` call moved to end of constructor.

#### `src/entrypoints/content.ts`

- The `else` branch calling `await injectGlobalWidget(ctx)` replaced with a simple `console.log` log line.
- The `injectGlobalWidget` function itself removed entirely (was now unused, causing a lint error).
- File header comment updated to reflect the new "does nothing on unmatched pages" behaviour.

### Why `kimai-tag-input.ts` Was Not Changed

`KimaiTagInput` extends plain `HTMLElement` (not Lit), has no `connectedCallback`, and all event listeners in its constructor use inline arrow functions `(e) => this._method(e)` — which capture `this` via closure rather than prototype lookup. It is unaffected by the upgrade-reaction bug.

### Lint Issue Caught

After removing the `injectGlobalWidget` call, ESLint flagged:

```
'injectGlobalWidget' is defined but never used  @typescript-eslint/no-unused-vars
```

Fixed by also removing the function body and its section comment.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test:unit` — 149/149 tests pass

**Commit:** `50f8910` — fix: convert kimai-timer and kimai-task-picker methods to arrow fields; remove global widget fallback

---

## 2026-02-18 — Tag Selection in Widget, Popup, and Track Dialog (#8)

### Problem

The `kimai-tag-input` component was fully implemented (chips, autocomplete via `FindTags`,
`tags-changed` custom event) but its events were never connected to the timer start flow:

- `kimai-widget` and `kimai-popup` created `<kimai-tag-input>` elements but never listened
  to their `tags-changed` events.
- `KimaiTimer._handleStart()` had no `tags` property and sent no tags in the `StartTimer`
  message.
- `TimesheetCreateRequest` already had `tags?: string[]`, so the API layer was ready.
- The content script track dialog had no tag input at all.
- `TrackingSettings` already had `tags?: string[]`, and `StartTrackItem` already passed
  `settings.tags` to `api.startTimesheet()`, but the dialog never collected tags.

### Design Decisions

#### Decision 1: Wire the Existing `kimai-tag-input` Component

The `tags-changed` custom event (bubbles + composed) was already being dispatched correctly.
The fix was simply to store a reference to the `<kimai-tag-input>` element and add
an event listener in both `kimai-widget.ts` and `kimai-popup.ts`.

No changes to `kimai-tag-input.ts` beyond adding a public `value` getter/setter pair so
parent components can programmatically set the initial tag list from storage.

#### Decision 2: Tags Public Property on KimaiTimer

Added `tags: string[] = []` as a public property on `KimaiTimer` (alongside existing
`projectId`, `activityId`, `description`). The `_handleStart` method passes
`tags: this.tags.length > 0 ? this.tags : undefined` to the `StartTimer` message.

The `undefined` vs empty array distinction is intentional: the Kimai API accepts `tags: []`
but an omitted `tags` field is cleaner and avoids creating an empty array association.

#### Decision 3: Inline Tag Input in the Track Dialog

The content script track dialog is built with plain DOM (no custom elements) to avoid
Firefox CSP errors and the Lit `_$Ev` lifecycle error (documented extensively in issue #7).
The `kimai-tag-input` custom element cannot be used here.

**Solution:** Built an identical tag input UI inline using plain DOM APIs:

- `<div class="tags-container">` with chip `<span>` elements + text `<input>`
- Suggestions dropdown (`<div class="tag-suggestions">`) using the existing `FindTags`
  message
- Same keyboard UX as `kimai-tag-input`: Enter to add, Backspace to remove last, Escape
  to close suggestions, 300ms debounced autocomplete
- Tags rendered as removable chips using the same visual style as the Shadow DOM component

**Why not a helper function?** The tag input state (selectedTags array, debounce timer,
DOM refs) is closure-local to `renderDropdownView()`. Extracting it to a shared helper
would require threading all the closure variables through function parameters. The inline
approach is more maintainable given the constraints.

#### Decision 4: Remembered Tags via Two Mechanisms

**Widget/Popup path:** Added `local:lastUsedTags` storage item (default: `[]`). When
`StartTimer` succeeds in the background, the tags from the request are saved to
`lastUsedTags`. When the popup or widget is next opened, they read `lastUsedTags` and
pre-populate their `<kimai-tag-input>` via the new `.value` setter.

**Content dialog path:** Tags are already saved as part of `TrackingSettings` in the URL
pattern store. When the dialog loads and finds a saved URL pattern, `selectedTags` is
initialized from `savedSettings.tags`. This path already worked end-to-end (background
`StartTrackItem` passes `settings.tags` to the API) — it only needed the dialog to collect
tags.

**Why two separate mechanisms?** The widget/popup has no URL context (not tied to a
specific page URL), so URL pattern-based storage doesn't apply. The `lastUsedTags` approach
gives a simpler "remember the last used" behaviour across all widget/popup sessions.

### Files Changed

| File                                 | Change                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `src/components/kimai-widget.ts`     | Wire `tags-changed` event; add `_tags`, `_tagInputEl` fields; `lastUsedTags` pre-populate in `connectedCallback`            |
| `src/components/kimai-popup.ts`      | Wire `tags-changed` event; add `_tags`, `_tagInputEl`, `_onTagsChanged`; `lastUsedTags` pre-populate in `connectedCallback` |
| `src/components/kimai-timer.ts`      | Add public `tags: string[]` property; pass `tags` in `StartTimer` message                                                   |
| `src/components/kimai-tag-input.ts`  | Add public `value` getter/setter for programmatic pre-population                                                            |
| `src/entrypoints/content.ts`         | Add inline tag input to track dialog; pre-fill from saved URL pattern tags; include tags in `TrackingSettings` on confirm   |
| `src/entrypoints/background.ts`      | Save `lastUsedTags` when `StartTimer` succeeds                                                                              |
| `src/lib/storage/index.ts`           | Add `lastUsedTags` storage item                                                                                             |
| `tests/unit/storage/storage.test.ts` | Add test for `lastUsedTags` default value                                                                                   |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 150/150 tests pass

---

## 2026-02-18 — Fix: Popup Pre-fills Tags from lastUsedTags (#10)

### Problem

The browser toolbar popup (`kimai-popup.ts`) was reading `lastUsedTags` on every open and pre-filling the tag input with the value. The issue states the popup should always start with blank fields.

The earlier fix (removing `lastUsedTags.setValue()` from `StartTrackItem`) prevented URL-pattern tags from contaminating `lastUsedTags` going forward, but `lastUsedTags` was still being written by the `StartTimer` handler (popup/widget path) and read back by the popup on next open. So after any timer start from the popup, the tags would reappear on next open.

### Decision: Popup tag field is always blank on open

The popup should not pre-populate tags from any source. The `lastUsedTags` storage item exists for the injected DOM widget's convenience; the popup has no reason to use it.

### Fix

Removed from `src/components/kimai-popup.ts`:

- `lastUsedTags` import
- `this._tags = await lastUsedTags.getValue()` in `connectedCallback`
- `this._restoreTagInput()` call (now a no-op since `_tags` defaults to `[]`)
- `_restoreTagInput()` method (dead code)

### Files Changed

| File                            | Change                                                                                       |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/components/kimai-popup.ts` | Remove `lastUsedTags` import, tag pre-population logic, and dead `_restoreTagInput()` method |

---

## 2026-02-18 — Fix: Tags Remembered for URL Patterns Bleed into Toolbar Widget (#10)

### Problem

Tags saved as part of a URL pattern (via the content script track dialog) were appearing as pre-filled defaults in the floating toolbar widget and popup. The issue states: "that toolbar widget should always be blank for all fields."

### Root Cause

There are two distinct tag storage mechanisms:

1. **`lastUsedTags`** — a flat global storage item. The popup and floating widget read this on open to pre-populate their tag input.
2. **`urlPatterns`** — stores full `TrackingSettings` (including tags) keyed by URL pattern prefix.

The `StartTrackItem` background handler (content script path) wrote to **both**:

- `lastUsedTags.setValue(settings.tags ?? [])` — polluting the global "last used" value
- `urlPatterns.setValue(updated)` — correctly saving tags in the URL pattern entry

When the user then opened the popup or floating widget, they read `lastUsedTags` and got the URL-pattern tags, not the last manually entered tags.

### Decision: Don't write `lastUsedTags` from `StartTrackItem`

The `lastUsedTags` storage item should only be written by the `StartTimer` handler (popup/widget path). Tags from URL patterns belong only in `urlPatterns`.

**Why not separate storage items for "URL pattern last tags" vs "manual last tags"?** Not needed — `urlPatterns` already stores tags per-pattern, and the content script track dialog already reads from `urlPatterns` via `LookupUrlPattern`. There is no use case for a separate "last URL pattern tags" global.

### Fix

Removed the `lastUsedTags.setValue(settings.tags ?? [])` line from the `StartTrackItem` handler in `src/entrypoints/background.ts`. Tags are now only saved to `lastUsedTags` via the `StartTimer` path (popup/widget), preserving a clean separation between URL-pattern-specific tags and the user's manual tag history.

### Files Changed

| File                            | Change                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `src/entrypoints/background.ts` | Removed `lastUsedTags.setValue()` call from `StartTrackItem` handler (line ~289) |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 150/150 tests pass
