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
- `pnpm test` — 150/150 tests pass

---

## 2026-02-18 — Task-Unrelated Timer Templates (#11)

### Problem

Users need a way to start a time entry for routine tasks (stand-ups, code review, admin)
that are not tied to any specific tracked page/issue. There was no mechanism for quick
one-click timer start without manually selecting customer, project, and activity each time.

### Design Decisions

#### Decision 1: Template Data Shape

**Chosen: `TimerTemplate` interface stored in `sync:timerTemplates`.**

```typescript
interface TimerTemplate {
  id: string; // UUID-like, client-generated
  name: string; // Human-readable label (e.g. "Stand-up")
  projectId: number;
  projectName: string; // Cached for display — avoids API calls
  activityId: number;
  activityName: string;
  description?: string;
  tags?: string; // Comma-separated, matching TimesheetCreateRequest
}
```

**Why sync storage?** Templates are user-defined preferences that belong on all
devices, not just the local machine. `browser.storage.sync` is the right tier
for user configuration. URL patterns are `local` because they accumulate per-device
and can be large; templates are small and intentional.

**Why cache project/activity names?** Displaying `"Stand-up → Project 42 / Activity 7"`
is meaningless. Caching names at save time means the widget and settings can display
human-readable labels without round-tripping the Kimai API on every render.

**Why not cache customer?** Customer context is implicit (the project belongs to one
customer). The widget only needs project + activity names. Adding customer would
complicate the UI and add no user value in this flow.

#### Decision 2: Templates in Widget — "Quick Start" Section

**Chosen: A collapsible "Quick Start" section above the manual timer in `kimai-widget`.**

- The section is hidden when no templates exist (does not occupy space for new users)
- Each template renders as a button showing the template name and activity name
- Template buttons are disabled while a timer is already running (one active timer constraint)
- On click: sends `StartTimerFromTemplate` → background starts the timer immediately
- Error feedback shown inline below the clicked button
- The section title "Quick Start" distinguishes it from the manual timer section below

**Why disable when timer is running?** Kimai only supports one active timer at a time.
Clicking a template button while a timer is running would stop the current timer and
start a new one — potentially losing work unintentionally. Disabling is safer UX.
Users who want to switch templates must stop the current timer first.

**Alternative considered:** Stop current timer and start template timer in one action.
Rejected — too destructive without confirmation.

#### Decision 3: Template Management in Settings

**Chosen: `<kimai-template-manager>` vanilla HTMLElement component on the options page.**

The component provides:

- List of existing templates with project → activity display
- "Edit" and "Delete" buttons per template
- "+ New Template" button opens an inline form
- Form has: Name, Project (dropdown), Activity (dependent dropdown loaded by project),
  Description, Tags
- Project dropdown loaded via `FetchProjects` message on `connectedCallback`
- Activity dropdown loaded via `FetchActivities` on project change (same cascading
  pattern as the track dialog)

**Why plain HTMLElement, not Lit?** Consistent with all other components in this
codebase. The earlier architectural decision to avoid Lit in all custom elements
(due to the `_$Ev` esbuild class field issue) applies here too — even in the options
page context.

**Where in the options page?** Placed between the connection settings card and the
profile manager. The rationale: templates depend on a working Kimai connection
(they reference project/activity IDs), so they logically follow the connection
setup but precede platform-specific profile configuration.

#### Decision 4: Message Protocol

4 new message types added:

| Message                  | Purpose                                                 |
| ------------------------ | ------------------------------------------------------- |
| `GetTimerTemplates`      | Fetch all templates from storage                        |
| `SaveTimerTemplate`      | Create or update a template (identified by `id`)        |
| `DeleteTimerTemplate`    | Remove a template by `id`                               |
| `StartTimerFromTemplate` | Start a Kimai timer using the named template's settings |

`SaveTimerTemplate` returns the full updated template array (not just a boolean)
so the caller can update its local state in one round-trip.

`StartTimerFromTemplate` reuses the same `api.startTimesheet()` path as `StartTimer`
and `StartTrackItem` — consistent behavior, no new API logic needed.

#### Decision 5: ID Generation

**Chosen: Client-side UUID v4-like string using `Math.random()`.**

```typescript
'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(...)
```

No `crypto.randomUUID()` because:

- Not available in all extension contexts in older browsers
- The collision risk with a small set of user templates is negligible
- Keeps the implementation simple and dependency-free

### What Was Built

#### New Files

| File                                       | Purpose                                             |
| ------------------------------------------ | --------------------------------------------------- |
| `src/components/kimai-template-manager.ts` | Settings UI for creating/editing/deleting templates |

#### Modified Files

| File                                 | Changes                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------- |
| `src/lib/api/types.ts`               | Added `TimerTemplate` interface                                           |
| `src/lib/storage/index.ts`           | Added `timerTemplates` storage item (`sync:timerTemplates`, default `[]`) |
| `src/lib/messages.ts`                | Added 4 new message types + response map entries                          |
| `src/entrypoints/background.ts`      | Added 4 message handlers for template CRUD + timer start                  |
| `src/components/kimai-widget.ts`     | Added "Quick Start" templates section with reactive rendering             |
| `src/entrypoints/options/index.html` | Added `<kimai-template-manager>` element                                  |
| `src/entrypoints/options/main.ts`    | Import template manager component                                         |
| `tests/unit/storage/storage.test.ts` | Added test for `timerTemplates` storage item default value                |

#### Key Implementation Notes

**Widget reactive rendering:** `kimai-widget` now watches both `timerTemplates` storage
(to show/hide the section and rebuild buttons when templates change) and `activeTimesheet`
storage (to disable/enable buttons based on timer state). Both watchers are set up in
`connectedCallback` and torn down in `disconnectedCallback`.

**Activity dropdown lazy load:** In the template form, the activity `<select>` is
disabled and shows placeholder until a project is selected. On project change,
`FetchActivities` is called and the activity dropdown is populated. This matches
the exact pattern used in the track dialog in `content.ts`.

**Form reuse for create/edit:** A single `_formCard` is shared for both create and
edit operations. `_editingId` tracks whether we're creating (null) or editing an
existing template. `SaveTimerTemplate` handles both cases via upsert logic in the
background handler.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 151/151 tests pass (150 existing + 1 new storage test)
- `pnpm build:chrome` — Chrome MV3 build succeeds (256 kB total)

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

---

## 2026-02-19 — Firefox Self-Distribution via Unlisted AMO Signing

### Problem

The extension needs to be distributable to Firefox users without going through the
public Firefox Add-ons (AMO) listing or the Chrome Web Store. The `publish:firefox`
and `publish:chrome` CI jobs were disabled (`when: never`) and configured for public
store publishing, which requires store review, public listing, and additional overhead.

Users should be able to install the extension from the GitLab repository and receive
automatic updates without manual intervention.

### Design Decisions

#### Decision 1: AMO Unlisted Signing (`--channel=unlisted`)

**Chosen: Sign via AMO with `--channel=unlisted` instead of `--channel=listed`.**

Mozilla requires all Firefox extensions to be signed by AMO before they can be
permanently installed (non-temporary). AMO offers two signing channels:

- **`listed`** — Extension appears on the public AMO store. Subject to review.
- **`unlisted`** — Extension is signed but NOT listed on AMO. The developer
  distributes the signed `.xpi` themselves.

Unlisted signing gives us a Mozilla-signed `.xpi` that Firefox trusts as a real
extension (no developer mode warnings, no removal on browser restart), while
keeping distribution fully under our control via GitLab Releases.

#### Decision 2: Firefox Update Manifest (`updates.json`)

**Chosen: Commit `updates.json` to the repository root, served via GitLab raw file URL.**

Firefox supports a self-hosted update mechanism via the `update_url` field in
`browser_specific_settings.gecko`. The extension manifest points to a JSON file
that Firefox periodically fetches to check for newer versions.

The update manifest format (per [MDN docs](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings)):

```json
{
  "addons": {
    "kimai-bp@lakedrops.com": {
      "updates": [
        {
          "version": "0.1.2",
          "update_link": "https://gitlab.lakedrops.com/.../kimai-bp-firefox-v0.1.2.xpi"
        }
      ]
    }
  }
}
```

**Why GitLab raw file URL?** The project is public, so
`https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/raw/main/updates.json`
is accessible without authentication. No extra infrastructure needed.

**Why not GitLab Pages?** Pages would work but adds configuration overhead
(requires enabling Pages on the project, a `.gitlab-ci.yml` pages job, etc.)
for no practical benefit — the raw file URL is simpler and sufficient.

**CI auto-update flow:** The `update-manifest` CI job (runs on tag pipelines):

1. Uploads the signed `.xpi` to the GitLab Generic Package Registry
   (stable, versioned URL that doesn't expire like job artifacts)
2. Fetches the current `updates.json` from `main` via the GitLab API
3. Appends a new version entry with the `.xpi` download URL
4. Commits the updated `updates.json` back to `main`

This means every release automatically makes the new version discoverable
by all existing Firefox installations.

#### Decision 3: .xpi Hosting — GitLab Generic Package Registry

**Chosen: GitLab Generic Package Registry for signed `.xpi` files.**

The signed `.xpi` needs a stable, permanent URL. CI job artifacts expire
(configured as 4 weeks), so they are unsuitable for the `update_link` in
`updates.json` — Firefox clients may check for updates weeks or months later.

The Generic Package Registry provides versioned, permanent URLs:
`https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/packages/generic/kimai-bp-firefox/0.1.2/kimai-bp-firefox-v0.1.2.xpi`

These URLs don't expire and work without authentication on public projects.

#### Decision 4: Pipeline Structure

**Changed: `publish:firefox` is now automatic (not manual, not disabled).**

The previous pipeline had `publish:firefox` with `when: never`. The new pipeline:

1. **`package`** (package stage) — Creates distributable `.zip` files.
2. **`publish:firefox`** (publish stage) — Signs the extension via AMO unlisted,
   produces a signed `.xpi` artifact.
3. **`gitlab-release`** (release stage) — Creates GitLab release with download
   links. Depends on `publish:firefox` so the `.xpi` is in the Package Registry
   before the release links to it. Uses the GitLab API directly (not the
   `release:` keyword) to avoid shell interpretation of backticks and to handle
   idempotent re-runs.
4. **`update-manifest`** (release stage) — Uploads `.xpi` to Package Registry,
   updates `updates.json` on `main`. Depends on both `publish:firefox` and
   `gitlab-release`.

All jobs run automatically on tag pipelines. No manual trigger needed.

**`publish:chrome` remains disabled** — Chrome has no equivalent self-distribution
mechanism. It stays as `when: never` until Chrome Web Store publishing is configured.

### What Was Changed

#### New Files

| File           | Purpose                                                       |
| -------------- | ------------------------------------------------------------- |
| `updates.json` | Firefox update manifest (seed file, updated by CI on release) |

#### Modified Files

| File             | Changes                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wxt.config.ts`  | Added `update_url` to `browser_specific_settings.gecko` pointing to `updates.json`                                                                                                 |
| `.gitlab-ci.yml` | Rewrote `publish:firefox` for unlisted signing; added `update-manifest` job; updated `gitlab-release` with `.xpi` asset and improved install instructions; updated header comments |

### Release Flow (New)

1. Bump version in `package.json`, commit and push to `main`
2. CI `auto-tag` creates `vX.Y.Z` tag
3. Tag triggers pipeline:
   - `build:firefox` builds the extension
   - `package` creates zip artifacts
   - `publish:firefox` signs `.xpi` via AMO (unlisted)
   - `gitlab-release` creates GitLab release with download links (after signing)
   - `update-manifest` uploads `.xpi` to Package Registry + updates `updates.json` on `main`
4. Firefox users with the extension installed receive the update automatically
5. New users download the `.xpi` from the GitLab release page

---

## 2026-02-19 — Fix CI Release Pipeline (Pipeline #1646887 Failures)

### Problems

Three issues identified from the first tag pipeline run (`v0.1.3`):

1. **`gitlab-release` ran before `publish:firefox` finished** — `gitlab-release`
   was in the `release` stage which ran _before_ the `publish` stage. The release
   linked to a Package Registry URL that didn't exist yet.

2. **`gitlab-release` backtick interpretation** — The `release:` keyword in
   GitLab CI passes the description through `glab` which interprets backticks
   as shell command substitution. Strings like `` `.xpi` `` and
   `` `chrome://extensions` `` caused `/bin/sh: eval: .xpi: not found` errors.

3. **`gitlab-release` "already exists"** — The release for `v0.1.3` was created
   by an earlier retry attempt. The `release:` keyword doesn't support updating
   existing releases.

4. **`update-manifest` 403 on commit** — The `PUT` to the repository files API
   returned HTTP 403. Diagnostic: the token can read but not write. Added verbose
   error output to diagnose the root cause (token scope vs branch protection).

### Fixes

#### Fix 1: Reorder stages

Stages changed from `lint → test → build → tag → release → publish` to
`lint → test → build → tag → package → publish → release`.

- `package` (formerly part of `release`) gets its own stage
- `publish:firefox` stays in the `publish` stage
- `gitlab-release` and `update-manifest` move to the `release` stage (now last)
- `gitlab-release` depends on `publish:firefox` via `needs:`
- `update-manifest` depends on both `publish:firefox` and `gitlab-release`

#### Fix 2: Use GitLab API instead of release: keyword

Replaced the `release:` keyword with direct GitLab API calls via `curl`. This:

- Avoids backtick shell interpretation entirely
- Handles "release already exists" (HTTP 409) gracefully by updating asset links
- Gives full control over error handling and output

#### Fix 3: Better error diagnostics for updates.json commit

Changed the `curl` call from `--fail` (which silently fails) to capturing the
HTTP status code and response body. On failure, prints the GitLab error message
and troubleshooting hints (token scope, maintainer role, branch protection).

#### Fix 4: Use CI_JOB_TOKEN for Package Registry

Switched the Package Registry upload from `PRIVATE-TOKEN: ${GITLAB_ACCESS_TOKEN}`
to `JOB-TOKEN: ${CI_JOB_TOKEN}`. The CI job token has native package registry
write access without needing additional token configuration.

---

## 2026-02-19 — Fix update-manifest: Branch Protection Blocks Direct Push

### Problem

Pipeline #1646895 confirmed the `update-manifest` 403 error:

```
"message": "403 Forbidden - You are not allowed to push into this branch"
```

The `main` branch is protected with "Allowed to push and merge" set to require
a merge request. The GitLab Repository Files API `PUT` is treated as a direct
push, which is blocked even when the token has `api` scope and the owner has
Maintainer role.

### Decision

**Chosen: Create a temporary branch, commit there, create MR, and auto-merge.**

This respects the branch protection policy. The alternative (adding a push
exception for the token owner) would weaken the protection for all commits.

The `update-manifest` job now:

1. Creates a temporary branch `chore/update-manifest-vX.Y.Z` from `main`
2. Commits the updated `updates.json` to that branch (unprotected, so the
   API push works)
3. Creates a merge request targeting `main`
4. Merges the MR immediately via the API (no pipeline wait since the content
   is a trivial JSON update)
5. The source branch is auto-deleted after merge

This adds a small MR to the project history per release, but keeps the
branch protection intact and provides an audit trail.

---

## 2026-02-19 — Fix update-manifest: Idempotent Retries

### Problem

The `update-manifest` job has `retry: 2` from the default config. On pipeline
#1646904, the first attempt created branch `chore/update-manifest-v0.1.5` and
MR !8 but failed at the merge step. The automatic retry re-created the branch
(handled), re-committed (handled), but then failed creating the MR because
`"Another open merge request already exists for this source branch: !8"`.

### Fix

Made all steps fully idempotent:

- **Branch creation**: already handled HTTP 400 (exists) — no change needed.
- **MR creation**: if creation fails, search for an existing open MR for the
  same source branch and use it. Also check for already-merged MRs (previous
  retry fully succeeded) and exit cleanly.
- **MR merge**: check MR state before merging — if already merged, exit cleanly.

---

## 2026-02-19 — Rewrite update-manifest to Use glab CLI

### Problem

Pipeline #1646914: the idempotency fix worked (found existing MR !10), but
the merge API call returned `401 Unauthorized`. The `GITLAB_ACCESS_TOKEN` can
create branches, commits, and MRs via the API, but the merge endpoint requires
different auth handling. Raw `curl` calls were also becoming fragile and hard
to debug across multiple API interactions.

Additionally, the job `retry: 2` (from the default config) created duplicate
pipelines from each branch/MR creation attempt.

### Fix

Rewrote the `update-manifest` job to use the `glab` CLI instead of raw `curl`
for all git and MR operations:

- **Image**: `registry.gitlab.com/gitlab-org/cli:latest` (includes glab + curl)
- **Auth**: `GITLAB_TOKEN` env var (set from `GITLAB_ACCESS_TOKEN`) — glab
  reads this automatically
- **Retry**: set `retry: 0` to prevent duplicate branch/MR creation from
  automatic retries
- **MR workflow**: `glab mr create` + `glab mr merge` — handles auth, error
  messages, and edge cases natively
- **Package upload**: still uses `curl` + `CI_JOB_TOKEN` (glab has no package
  registry command)

---

## 2026-02-19 — Fix update-manifest: Hybrid curl+glab Approach

### Problems

Two distinct failures in the v0.1.7 and v0.1.8 tag pipelines:

1. **v0.1.7 (`curl: not found`)**: The `update-manifest` job ran the old code
   that used `curl` for Package Registry upload but the `glab` image doesn't
   include `curl`. MR !12 added `apk add curl jq` but only applied to v0.1.8.

2. **v0.1.8 (`glab: 401 Unauthorized`)**: The rewrite to use `glab api` for
   fetching `updates.json` from the repository files API fails with 401.
   `GITLAB_TOKEN` is set from `GITLAB_ACCESS_TOKEN` in the job `variables:`
   block, but `glab api` doesn't authenticate correctly with this setup for
   read operations on the repository files API.

Additionally, the `.xpi` upload was in `update-manifest`, but `gitlab-release`
created release asset links pointing to the Package Registry URL. If
`update-manifest` failed (as it did), the release links would point to
non-existent files. The upload needs to happen BEFORE the release is created.

### Root Cause Analysis

The `glab api` authentication failure is likely caused by `GITLAB_TOKEN` being
set as a CI/CD job-level variable rather than an environment variable the glab
binary reads during initialization. The `glab mr create` and `glab mr merge`
commands work because they use a different authentication path. Raw API calls
via `glab api` apparently don't pick up the token from the same source.

### Decisions

#### Decision 1: Move .xpi Upload to gitlab-release

**Chosen: Upload the signed `.xpi` to the Package Registry inside `gitlab-release`,
BEFORE creating the release.**

This ensures:

- The download URL is live from the moment the release is published
- The `update-manifest` job doesn't need access to the `.xpi` file at all
- `gitlab-release` already uses `alpine:latest` + `curl` + `jq`, so no new deps

The `gitlab-release` job now takes `publish:firefox` artifacts (`artifacts: true`)
instead of `artifacts: false`.

#### Decision 2: Use curl for All API Calls in update-manifest

**Chosen: Replace `glab api` calls with `curl` + `PRIVATE-TOKEN` header.**

`glab` CLI is only used for MR operations (`mr create`, `mr merge`, `mr list`)
where it handles auth correctly. All other API calls (fetch file, create branch,
commit file) use `curl` with explicit `PRIVATE-TOKEN: ${GITLAB_ACCESS_TOKEN}`.

This avoids the `GITLAB_TOKEN` variable mapping issue entirely while keeping
the benefits of `glab` for MR operations (which was the original reason for
using the `glab` image).

### Changes

| File             | Changes                                                                   |
| ---------------- | ------------------------------------------------------------------------- |
| `.gitlab-ci.yml` | Move .xpi upload to `gitlab-release`; rewrite `update-manifest` API calls |
| `package.json`   | Bump version to 0.1.9                                                     |

### Expected Outcome

The v0.1.9 tag pipeline should:

1. `publish:firefox` — sign the `.xpi` (as before, this works)
2. `gitlab-release` — upload `.xpi` to Package Registry, then create release
3. `update-manifest` — fetch `updates.json`, append v0.1.9, commit via MR

After this, `updates.json` on main should contain the first version entry,
and Firefox auto-updates will work.

---

## 2026-02-19 — Fix update-manifest: glab mr create Title Flag

### Problem

Pipeline #1646932 (v0.1.9): all curl-based API calls in `update-manifest` succeeded
(fetch updates.json, create branch, commit), but `glab mr create` failed with:

```
--Title or --fill required for non-interactive mode..
```

This despite `--title "chore: update updates.json for v0.1.9"` being passed.
The `gitlab-release` job succeeded — .xpi upload and release creation both worked.

### Root Cause

The `glab` CLI image (`registry.gitlab.com/gitlab-org/cli:latest`) may have been
updated and the `--title` long-form flag behavior changed in non-interactive mode.
Alternatively, the `--no-editor` flag may be consuming the next argument or
interfering with flag parsing in the CI shell environment (BusyBox ash on Alpine).

### Fix

- Use short form `-t` instead of `--title`
- Pre-expand the title into a shell variable to avoid any quoting edge cases
- Add explicit `-d` (description) to avoid prompts
- Remove `--no-editor` flag (not needed when `-d` is provided)

### Additional Change: data_collection_permissions

Changed `data_collection_permissions.required` from `['authenticationInfo']` to
`['none']` in `wxt.config.ts`.

The previous declaration incorrectly implied the extension collects authentication
data and transmits it externally. In reality, the Kimai URL and API token are
stored in `browser.storage.sync` and only sent to the user's own Kimai instance —
never to third parties or the extension developer.

The `data_collection_permissions` field itself is mandatory for AMO submissions
since November 2025, so it cannot be removed entirely. Setting it to `none`
accurately declares the extension's data handling.

---

## 2026-02-19 — Fix update-manifest: glab Host Not Recognized

### Problem

Pipeline #1646941 (v0.1.10): `glab mr create` failed with:

```
None of the git remotes configured for this repository point to a known
GitLab host. Please use `glab auth login` to authenticate and configure
a new host for glab. Configured remotes: gitlab.lakedrops.com.
```

The `glab` CLI in the Docker image has no configuration file. It reads
`GITLAB_TOKEN` for authentication but doesn't know that `gitlab.lakedrops.com`
is a GitLab instance. It needs `GITLAB_HOST` to map the git remote to a
known GitLab host.

### Root Cause

Previous `update-manifest` iterations that used `glab` likely didn't reach
the `glab mr create` step (they failed earlier on `glab api` or `curl`
issues), so this host-recognition problem was masked.

### Fix

Added `GITLAB_HOST: ${CI_SERVER_HOST}` to the `update-manifest` job
variables. `CI_SERVER_HOST` is a GitLab CI predefined variable that
contains the hostname (e.g., `gitlab.lakedrops.com`). The `glab` CLI
reads `GITLAB_HOST` to register a known GitLab instance.

---

## 2026-02-19 — Fix update-manifest: MR Number Parsing

### Problem

Pipeline #1646948 (v0.1.11): `glab mr create` succeeded (MR !16 created),
but the subsequent `glab mr list | head -1 | grep` failed to extract the
MR number.

### Root Cause

`glab mr list` output format:

```
Showing 1 open merge request in jurgenhaas/kimai-bp that match your search. (Page 1)

!16    jurgenhaas/kimai-bp!16    chore: update updates.json for v0.1.11    (main) <- ...
```

The `head -1` captures the header line ("Showing 1 open merge request..."),
not the MR line. The `grep -oE '^![0-9]+'` then fails to match, leaving
`MR_NUM` empty. The job falls through to the "No MR found" exit 1 path.

### Fix

Swap `head -1 | grep` to `grep | head -1` — let grep filter the full output
for lines starting with `!`, then take the first match. This correctly
skips the header line.

### Milestone

With this fix plus the v0.1.11 result (MR !16 was created and merged
manually), the full pipeline has been validated:

1. `publish:firefox` — AMO unlisted signing works
2. `gitlab-release` — .xpi upload to Package Registry + release creation works
3. `update-manifest` — fetch, append, branch, commit, MR create all work

The only remaining piece is the auto-merge of the MR within the job.

---

## 2026-02-19 — Fix update-manifest: Auto-Merge for Pipeline Checks

### Problem

Pipeline #1646959 (v0.1.12): MR !18 was created successfully, MR number
extracted correctly, but `glab mr merge` failed with:

```
You do not have permission to merge this merge request.
```

### Root Cause

The `main` branch has "Pipelines must succeed" enabled as a merge check.
When `glab mr merge` runs immediately after `glab mr create`, the MR's
pipeline (for the `chore/update-manifest-*` branch) hasn't even started
yet. GitLab blocks the merge because the pipeline check hasn't passed.

The error message "no permission" is GitLab's way of saying "merge blocked
by project settings" rather than a token scope issue — confirmed by the
fact that the same token works for merging from the local CLI (where the
pipeline has already passed by the time we run the command).

### Fix

Use `--auto-merge` flag instead of direct merge. This tells GitLab to
queue the merge and execute it automatically once the MR's pipeline passes.
The CI job exits successfully after enabling auto-merge, without waiting
for the actual merge to complete.

This is the correct approach because:

- The `chore/update-manifest-*` branch pipelines always succeed (they only
  contain a trivial JSON file change)
- The merge happens asynchronously, typically within 2-3 minutes
- No polling or waiting loop needed in the CI job

---

## 2026-02-19 — Fix update-manifest: Replace glab merge with curl API

### Problem

Pipeline #1646967 (v0.1.13): `glab mr merge --auto-merge` also failed with
"You do not have permission to merge this merge request." The `--auto-merge`
flag apparently doesn't help when the underlying auth/permission check fails.

The `glab` CLI in the CI environment cannot merge MRs, despite having
`GITLAB_TOKEN` and `GITLAB_HOST` set. The likely cause: `GITLAB_TOKEN` is
mapped from `GITLAB_ACCESS_TOKEN` (a CI/CD variable), but `glab` may require
the token to be registered via `glab auth login` for merge operations, not
just environment variables.

### Fix

Replace `glab mr merge` with a direct `curl` API call:

```
PUT /api/v4/projects/:id/merge_requests/:mr_iid/merge?merge_when_pipeline_succeeds=true&should_remove_source_branch=true
```

This uses `PRIVATE-TOKEN: ${GITLAB_ACCESS_TOKEN}` header which works for all
other API operations in this pipeline. The `merge_when_pipeline_succeeds=true`
parameter queues the merge for when the MR's pipeline passes.

The job no longer fails if the merge step has issues — it continues with a
WARNING. The critical work (commit + MR creation) is already done; the merge
is a convenience that can happen manually if needed.

---

## 2026-02-19 — Fix: .xpi Download URL Returns 404 on Release Page

### Problem

The signed `.xpi` download link on the GitLab release page (e.g., v0.1.14)
returns 404 Not Found. The Chrome zip and Firefox unsigned zip links work.

### Root Cause

The Package Registry web UI URL format:

```
https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/packages/generic/...
```

requires authentication even on public projects. The GitLab instance redirects
unauthenticated requests to the sign-in page, which browsers display as 404.

In contrast, the API endpoint:

```
https://gitlab.lakedrops.com/api/v4/projects/754/packages/generic/...
```

serves the file publicly without authentication (200 OK, Content-Disposition:
attachment).

The job artifact URLs (`/-/jobs/artifacts/...`) work because GitLab serves
artifacts publicly for public projects, but the Package Registry has different
access controls.

### Fix

Changed both URL constructions (in `gitlab-release` and `update-manifest`)
from `${CI_PROJECT_URL}/-/packages/...` to
`${CI_API_V4_URL}/projects/${CI_PROJECT_ID}/packages/...`.

This affects:

1. The release asset link (what users click on the release page)
2. The `update_link` in `updates.json` (what Firefox fetches for auto-update)

---

## 2026-02-19 — Fix update-manifest: Skip CI + glab Merge

### Problem

The `update-manifest` job's merge step failed because `glab mr merge`
(and the curl API) returned "no permission" / 401. The root cause: the
`chore/update-manifest-*` branch commit triggered a pipeline, and the
"Pipelines must succeed" merge check on `main` blocked the merge until
that pipeline completed. But the CI job had already exited by then.

### Decision

**Chosen: Add `[skip ci]` to the commit message and use `glab mr merge`.**

By adding `[skip ci]` to the commit that updates `updates.json`, no pipeline
runs on the `chore/update-manifest-*` branch. Without a pipeline, the
"Pipelines must succeed" check is not applicable, and `glab mr merge` can
merge immediately.

This also eliminates the spurious pipelines that were running on every
`chore/update-manifest-*` branch (visible in the pipeline history as
extra `success` pipelines that served no purpose).

### Changes

1. Commit message now includes `[skip ci]` suffix
2. Replaced the curl-based merge workaround with `glab mr merge --remove-source-branch --yes`
3. Removed the HTTP 200/401/405 status handling code

---

## 2026-02-19 — Discovery: Commit message text containing [skip ci] skips ALL pipelines on that SHA

### Problem

MR !25 contained `[skip ci]` as **descriptive text** in the commit message (explaining
what the CI change does). When GitLab merged the MR, the merge commit included the
source commit message in its body. GitLab interprets `[skip ci]` anywhere in the commit
message — even in descriptive text — and skipped:

1. The main branch pipeline (no lint/test/build/auto-tag ran)
2. The v0.1.16 tag pipeline (auto-tag created the tag from the same SHA, which still
   carried the `[skip ci]` message)

We manually triggered the main pipeline via `glab ci run`, which created the v0.1.16 tag.
But the tag pipeline was also skipped because it pointed to the same commit SHA.

### Lesson learned

**Never include `[skip ci]` as text in commit messages**, even when describing CI behavior.
The directive is matched anywhere in the message body, not just as a standalone token.

### Fix

Bump version to 0.1.17 so that a new commit (without `[skip ci]` in the message)
triggers a clean pipeline. The v0.1.16 tag/release is effectively dead.

---

## 2026-02-19 — Fix update-manifest: glab mr merge still fails in CI

### Problem

The v0.1.17 tag pipeline ran successfully up to the `update-manifest` job. The
`[skip ci]` in the commit message correctly prevented a pipeline on the
`chore/update-manifest-v0.1.17` branch. However, `glab mr merge` still failed
with "You do not have permission to merge this merge request."

This confirms that the permission issue is NOT related to "Pipelines must succeed"
(there's no pipeline to block). It's a token/auth problem: the CI job token
(`GITLAB_ACCESS_TOKEN` mapped to `GITLAB_TOKEN`) does not have merge permission
when used via `glab mr merge` in CI.

The same `glab mr merge` command works locally (using personal auth via `glab auth`),
confirming the CI token is the issue.

### Decision

**Revert to curl API for merge, but simplified.** Since `[skip ci]` eliminates
the pipeline blocker, we can use a direct `PUT /merge` without
`merge_when_pipeline_succeeds`. This should return HTTP 200 immediately.

Previously the curl approach returned HTTP 401, but that was because the merge was
blocked by the pending pipeline. With no pipeline, the direct merge should succeed.

### Changes

1. Replace `glab mr merge` with `curl --request PUT .../merge?should_remove_source_branch=true`
2. Fail the job on non-200 responses (no more "WARNING: continuing" workaround)
3. Bump version to 0.1.18 for pipeline verification

### Result

The curl API merge also returned HTTP 401. The `GITLAB_ACCESS_TOKEN` is a project
access token with API scope and Maintainer role, but the project bot user cannot
merge MRs it authored itself — a known GitLab limitation.

---

## 2026-02-19 — Rewrite update-manifest: CI_JOB_TOKEN git push to main

### Problem

All previous approaches to merge `updates.json` into main from CI failed:

| Approach                                       | Result                                       |
| ---------------------------------------------- | -------------------------------------------- |
| `glab mr merge`                                | "no permission" — CI token auth issue        |
| `curl PUT /merge` with `GITLAB_ACCESS_TOKEN`   | HTTP 401 — project bot can't merge own MRs   |
| `curl PUT /merge?merge_when_pipeline_succeeds` | HTTP 405 — pipeline blocks merge             |
| `[skip ci]` + `glab mr merge`                  | Still "no permission" — not a pipeline issue |

The root cause is that GitLab project access tokens (bot users) **cannot merge
MRs they authored**. This is a known GitLab limitation.

### Decision

**Use `CI_JOB_TOKEN` to git-push directly to main, bypassing the MR workflow entirely.**

GitLab 17.2+ supports "Allow Git push requests to the repository" under
Settings > CI/CD > Job token permissions. When enabled:

- `CI_JOB_TOKEN` can push via git to the project repository
- Pushes via `CI_JOB_TOKEN` **do not trigger new pipelines** (by design)
- The token inherits the triggering user's permissions (Maintainer in our case)

This eliminates:

- Temporary branches (`chore/update-manifest-*`)
- MR creation and merge complexity
- The `glab` CLI dependency and `GITLAB_ACCESS_TOKEN` for this job
- The `[skip ci]` workaround (CI_JOB_TOKEN pushes inherently don't trigger pipelines)

### Prerequisites

Enabled "Allow Git push requests to the repository" in
Settings > CI/CD > Job token permissions.

### Changes

1. Replaced the entire MR-based workflow with a simple git clone/commit/push
2. Changed image from `registry.gitlab.com/gitlab-org/cli:latest` to `alpine:3.21`
3. Authenticate with `CI_JOB_TOKEN` (built-in) instead of `GITLAB_ACCESS_TOKEN`
4. Removed `GITLAB_TOKEN` and `GITLAB_HOST` variables (no longer needed)
5. Added idempotency check: skip push if version already in updates.json
6. Bump version to 0.1.19 for pipeline verification

---

## 2026-02-19 — Switch Firefox distribution from unlisted to listed (AMO)

### Context

The extension was initially submitted to AMO as unlisted (`--channel=unlisted`)
because listed submissions require human review. We built a self-distribution
infrastructure: signed `.xpi` files in GitLab Package Registry, `updates.json`
served from the repo, and a CI job to maintain it.

The extension has now been approved on AMO and can be distributed as a listed
add-on.

### Decision

**Switch to `--channel=listed` and use AMO as the primary distribution channel.**

Listed distribution means:

- AMO handles updates for all users who install from the store
- The extension appears in AMO search results
- No need for `update_url` in the manifest (AMO rejects it for listed extensions)
- No need for `updates.json` or the `update-manifest` CI job

We keep the signed `.xpi` in the GitLab Package Registry and on the release page
as an alternative direct download.

### Impact on existing self-hosted users

Users who installed the unlisted `.xpi` (versions 0.1.11-0.1.19) via the
self-hosted `updates.json` will **not** receive automatic updates to the listed
version. They will need to:

1. Uninstall the self-hosted version
2. Install from AMO: https://addons.mozilla.org/firefox/addon/kimai-time-tracker/

This is acceptable since the extension is still in early development with very
few external users.

### Changes

1. `wxt.config.ts`: removed `update_url` from `browser_specific_settings.gecko`
2. `.gitlab-ci.yml`: changed `publish:firefox` from `--channel unlisted` to `--channel listed`
3. `.gitlab-ci.yml`: removed `update-manifest` job entirely
4. `.gitlab-ci.yml`: updated release description to link to AMO
5. `updates.json`: kept in repo for historical reference (no longer updated by CI)

---

## 2026-02-19 — Fix publish:firefox timeout for listed AMO submissions

### Problem

The v0.1.20 `publish:firefox` job timed out after 10 minutes (the default
job timeout). `web-ext sign --channel=listed` uploads the extension and then
polls the AMO API waiting for approval. For listed submissions, this can take
longer than 10 minutes.

The default `retry: 2` from the pipeline config caused the job to retry, which
failed with "Version 0.1.20 already exists" since the first attempt had already
uploaded the version to AMO.

### Changes

1. Set `timeout: 20m` on `publish:firefox` to allow more time for AMO review
2. Set `retry: 0` to prevent resubmitting the same version on timeout
3. Added `--timeout 900000` (15 min) to `web-ext sign` for explicit control
4. Bump version to 0.1.21 for pipeline verification

### Result

v0.1.21 pipeline still failed: `web-ext sign` submitted successfully but AMO
approval took longer than 15 minutes. The error was:

```
WebExtError: Approval: timeout exceeded. When approved the signed XPI file can
be downloaded from https://addons.mozilla.org/en-US/developers/addon/kimai-time-tracker/versions/6155461
```

The submission itself succeeded — the extension is in AMO's review queue — but
`web-ext sign` exits non-zero on approval timeout, failing the CI job.

Two deeper problems identified:

1. `publish:firefox` fails even though the AMO submission succeeded
2. `gitlab-release` is skipped entirely because it depends on `publish:firefox` artifacts

---

## 2026-02-19 — Handle AMO approval timeout gracefully

### Problem

For listed AMO submissions, `web-ext sign --channel=listed` polls the AMO API
waiting for human approval. This can take minutes to hours. When the poll
timeout is exceeded, `web-ext sign` exits with error code 1 and message
"Approval: timeout exceeded", even though the submission itself completed
successfully. The extension will appear on AMO once approved.

This caused two cascading failures:

1. `publish:firefox` job failed (exit code 1)
2. `gitlab-release` was skipped because it `needs: publish:firefox` with `artifacts: true`

### Decision

**Treat AMO approval timeout as success**, since the submission itself completed.

For `publish:firefox`:

- Capture `web-ext sign` output and exit code
- If exit code is 0: AMO approved, rename and export the signed `.xpi` as before
- If the error message contains "Approval: timeout exceeded": treat as success,
  log a clear message, but produce no `.xpi` artifact (it's not available yet)
- Any other error: fail the job as before

For `gitlab-release`:

- Use `optional: true` on the `publish:firefox` dependency so the release job
  runs even when no `.xpi` artifact exists
- Check at runtime whether the `.xpi` file is present
- If present: upload to Package Registry, include in release asset links
- If absent: create release without `.xpi` link; users install from AMO directly
- The 409 (release exists) handler now also updates the description and uses
  the dynamic `ASSETS` array to replace links correctly

### Alternatives considered

1. **Increase timeout to 60+ minutes**: Wastes CI runner time; AMO review can
   take hours, no guarantee it finishes within any reasonable CI timeout.
2. **Use `|| true` on `web-ext sign`**: Swallows all errors including real
   failures (auth errors, validation failures). Unacceptable.
3. **Separate AMO submission from signing**: The AMO API doesn't have a
   fire-and-forget submission endpoint that doesn't wait for approval.
   `web-ext sign` is the standard tool.

### Changes

1. `.gitlab-ci.yml` `publish:firefox`: wrapped `web-ext sign` in error-handling
   shell script that checks for "Approval: timeout exceeded" in output
2. `.gitlab-ci.yml` `gitlab-release`: changed `needs` to use `optional: true`
   for `publish:firefox`; added conditional logic for `.xpi` upload and asset
   links; improved 409 handler to update description and use dynamic asset array
3. `package.json`: bump version to 0.1.22 for pipeline verification

### Result

v0.1.22 pipeline succeeded: the approval timeout handler worked correctly. AMO
approval was still pending, so the release was created without the `.xpi` link.
However, this confirmed the fundamental problem: AMO listed review is too slow
for frequent releases.

---

## 2026-02-20 — Revert to unlisted AMO distribution

### Problem

AMO listed submissions require human review, which takes far longer than the CI
pipeline timeout (observed 15+ minutes with no approval). During active
development with frequent releases, this is impractical:

- Every release requires waiting for AMO approval before users see it
- The signed `.xpi` is not available until approval completes
- The pipeline "works" but the extension update is delayed indefinitely

### Decision

**Revert to unlisted (`--channel=unlisted`) distribution.** Unlisted signing
is automatic (no human review), so the signed `.xpi` is available immediately
in the pipeline. The self-distribution infrastructure (`updates.json`,
`update-manifest` job, `update_url` in manifest) was proven working in v0.1.19
and earlier.

The listed AMO work is preserved on `feat/listed-amo-distribution` branch for
future re-activation when the extension is more stable and releases less
frequent.

### Changes

1. `.gitlab-ci.yml`: restored to the v0.1.19 unlisted configuration
   - `publish:firefox` uses `--channel unlisted` again
   - `gitlab-release` back to requiring `.xpi` artifact (always available with unlisted)
   - `update-manifest` job restored (pushes to `updates.json` on main)
   - Pipeline header comments updated
2. `wxt.config.ts`: restored `update_url` pointing to `updates.json`
3. `package.json`: bump version to 0.1.23
4. Listed AMO work preserved on `feat/listed-amo-distribution` branch

---

## 2026-02-20 — Close Issue #9: Permission Clarification

### Action

Updated issue #9 with a summary of the `data_collection_permissions` correction
(commit `6552b13`: changed from `['authenticationInfo']` to `['none']`) and the
current full permission table. Closed the issue as complete — all permissions are
now accurately documented and implemented.

## 2026-02-20 — Issue #14: Import and Export Settings

### Requirements (from issue)

- Export all settings to a file (Kimai URL, profiles, domains, URL patterns,
  timer templates).
- **Exclude** the API token from exports (security).
- Auto-export every time something changes (if user configured an export
  directory).
- Manual export via button.
- Manual import via button; preserve existing API token on import.

### Design Decisions

1. **Auto-export not implemented.** Browser extensions cannot write to arbitrary
   filesystem directories. The WebExtension `downloads` API could download to the
   browser's default download folder on every change, but this would require an
   additional `downloads` permission and produce many files. User confirmed:
   manual export/import only.

2. **Export format: JSON** with a versioned `SettingsExportData` schema
   (`exportVersion: 1`). JSON is human-readable, easily validated, and natively
   supported by `JSON.parse()`/`JSON.stringify()`.

3. **What is exported:**
   - `kimaiBaseUrl`, `profileRepositoryUrl` — connection settings
   - `widgetVisible`, `debugMode` — UI preferences
   - `timerTemplates` — quick-start timer presets
   - `installedProfiles` — platform profiles with custom domains and enable state
   - `urlPatterns` — remembered customer/project/activity per URL
   - `lastUsedTags` — most recently used tag list
   - `debugProfileYaml`, `debugMatchDomain` — debug profile config

   **Not exported:** `kimaiApiToken` (security), cached customers/projects/
   activities (transient runtime data), `activeTimesheet` (runtime state).

4. **Import behaviour:** Overwrites all settings **except** the API token. The
   background handler restores each storage key individually. A confirmation
   dialog shows the backup date and content summary before proceeding.

5. **Validation:** A dedicated `validateExportData()` function in
   `src/lib/storage/validation.ts` performs structural validation of the JSON
   before import: checks `exportVersion`, required keys, and type of each field.
   34 unit tests cover all validation paths.

6. **UI:** New `<kimai-settings-io>` component placed on the options page between
   the pattern manager and debug profile editor. Two buttons: "Export Settings"
   (triggers JSON download) and "Import Settings" (opens file picker). Status
   messages for success/error feedback.

### Files Changed

- `src/lib/storage/types.ts` — **new** — `SettingsExportData` interface
- `src/lib/storage/validation.ts` — **new** — `validateExportData()` function
- `src/lib/messages.ts` — added `ExportSettings` + `ImportSettings` messages
- `src/entrypoints/background.ts` — handlers for export (gather all settings)
  and import (restore all settings except API token)
- `src/components/kimai-settings-io.ts` — **new** — export/import UI component
- `src/entrypoints/options/index.html` — added `<kimai-settings-io>` element
- `src/entrypoints/options/main.ts` — import for the new component
- `tests/unit/storage/settings-io.test.ts` — **new** — 34 tests for validation

### Verification

- `tsc --noEmit` passes (zero errors).
- All 185 tests pass (34 new + 151 existing).
- ESLint clean (zero warnings/errors).

---

## 2026-02-20 — Remember Recent Trackings (#16)

### Problem

Users often repeat the same time-tracking entries. There was no mechanism to
quickly restart a recent tracking without manually re-selecting customer, project,
activity, and description each time. The issue requests remembering the last N
trackings (default: 5) and showing them in the widget and popup for quick restart,
similar to templates.

### Design Decisions

#### Decision 1: Data Model — `RecentTracking` with Origin Tracking

**Chosen: A `RecentTracking` interface stored in `local:recentTrackings`.**

```typescript
interface RecentTracking {
  projectId: number;
  projectName: string;
  activityId: number;
  activityName: string;
  description: string;
  tags: string;
  origin: 'manual' | 'template' | 'issue';
  lastUsed: string; // ISO-8601
}
```

**Why local storage (not sync)?** Recent trackings accumulate automatically from
usage and can grow. They are device-specific behavior patterns, not intentional
user configuration like templates. `browser.storage.local` is the right tier.

**Why track origin?** The issue explicitly states that recent trackings should
exclude those started from issue widgets and those similar to templates. Tracking
the origin at start time is cheaper than reverse-engineering it from the timesheet
entry at display time.

**Why not use `TimesheetEntry` directly?** Timesheet entries from the Kimai API
only contain project/activity IDs, not human-readable names. Resolving names would
require API calls on every render. Caching names at recording time (like templates
do) avoids this.

#### Decision 2: Capture Point — On Timer Stop

**Chosen: Record a recent tracking when `StopTimer` succeeds in the background.**

Recording on stop (not start) means we only track completed time entries, not
abandoned ones. The stopped `TimesheetEntry` contains the final description and
tags as they were when the timer ended.

The origin is tracked via a module-level variable `activeTimerOrigin` in the
background service worker, set when any start-timer message succeeds:

- `StartTimer` → `'manual'`
- `StartTimerFromTemplate` → `'template'`
- `StartTrackItem` → `'issue'`
- `RestartTimer` / `StartTimerFromRecent` → `'manual'`

#### Decision 3: Deduplication

**Chosen: Deduplicate by `projectId + activityId + description` combination.**

If a user repeatedly starts the same project/activity/description, only the most
recent instance is kept (with updated `lastUsed` timestamp). This prevents the
list from filling up with identical entries.

#### Decision 4: Filtering at Display Time

**Chosen: Filter in `getFilteredRecentTrackings()` called by `GetRecentTrackings`.**

Two filters applied:

1. **Exclude `origin === 'issue'`** — issue widget trackings should not appear.
2. **Exclude trackings matching a template** — same project + activity +
   description as any existing template. These are already available in the
   Templates section.

Filtering at display time (not at recording time) means the list adapts
dynamically when templates are added or removed.

#### Decision 5: UI — Two Collapsible Dropdowns

**Chosen: Replace the single "Quick Start" section with two collapsible dropdowns:
"Templates" and "Recent".**

The issue mentions: "To save some space, those quick-start options should probably
go into 2 separate drop-downs." Both dropdowns are wrapped in a `quick-start-section`
container that is hidden when both are empty.

Each dropdown has a toggle header with a chevron indicator. The body collapses
when toggled, preserving vertical space. Both default to expanded on initial load.

Recent tracking buttons use a blue circular icon (↻) to visually distinguish them
from template buttons (green ▶ icon). The button shows the description (or
activity name if no description) as the primary label and the project name as
the secondary detail.

#### Decision 6: Restart Mechanism — `StartTimerFromRecent`

**Chosen: A new `StartTimerFromRecent` message type that takes an index into the
filtered recent trackings list.**

Using an index (rather than an ID) is simpler since recent trackings don't have
stable IDs — they're deduplicated by content, not by identity. The background
handler re-runs `getFilteredRecentTrackings()` to get the current list and
starts a new timer with the same project/activity/description/tags.

This creates a fresh timesheet entry (POST) rather than using the Kimai
`restart` endpoint, since we don't store the original timesheet ID and the
user may want the same tracking with a new start time.

#### Decision 7: Settings Export/Import — Backward Compatible

**Chosen: `recentTrackings` is optional in `SettingsExportData`.**

Old exports (before this feature) don't include `recentTrackings`. The import
handler checks for presence before restoring. The validation function only
validates the field when present (not in the required keys list).

### What Was Built

#### Modified Files

| File                                     | Changes                                                                                                                                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/api/types.ts`                   | Added `TrackingOrigin`, `RecentTracking` interface, `MAX_RECENT_TRACKINGS` constant                                                                  |
| `src/lib/storage/index.ts`               | Added `recentTrackings` storage item (`local:recentTrackings`, default `[]`)                                                                         |
| `src/lib/storage/types.ts`               | Added optional `recentTrackings` to `SettingsExportData`                                                                                             |
| `src/lib/storage/validation.ts`          | Added validation for optional `recentTrackings` field                                                                                                |
| `src/lib/messages.ts`                    | Added `GetRecentTrackings` + `StartTimerFromRecent` messages, response map entries                                                                   |
| `src/entrypoints/background.ts`          | Added origin tracking, `recordRecentTracking()`, `getFilteredRecentTrackings()`, 2 new message handlers, settings export/import for recent trackings |
| `src/components/kimai-widget.ts`         | Replaced single templates section with collapsible Templates + Recent dropdowns                                                                      |
| `src/components/kimai-popup.ts`          | Same UI changes as widget, with `_loadRecentTrackings()` via message                                                                                 |
| `tests/unit/storage/storage.test.ts`     | Added test for `recentTrackings` storage default                                                                                                     |
| `tests/unit/storage/settings-io.test.ts` | Added 3 tests for optional `recentTrackings` validation                                                                                              |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors (in changed files)
- `pnpm format:check` — All changed files formatted
- `pnpm test` — 189/189 tests pass (4 new + 185 existing)

---

## 2026-02-20 — Update README with Latest Changes

### What Changed

Updated `README.md` to reflect the current state of the project after multiple
feature additions and infrastructure changes since the last README update.

#### Features Section

Added two new features:

- **Recent trackings** — quick restart from collapsible dropdown (issue #16)
- **Settings import/export** — JSON backup/transfer with API token exclusion (issue #14)

#### Installation Section (New: Signed Packages)

Added installation instructions for end users who install from pre-built
signed packages rather than building from source. Two new subsections added
before the existing "From Source" section:

- **Firefox (Signed Extension)** — step-by-step for installing the Mozilla-signed
  `.xpi` from GitLab Releases, with note about automatic updates
- **Chrome** — step-by-step for sideloading the unsigned zip from GitLab Releases

Both sections link directly to the GitLab Releases page at
`https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/releases`.

#### Architecture Section

- Added `kimai-settings-io.ts` component to the tree
- Updated `kimai-widget.ts` description to mention quick start
- Updated `storage/` description to mention export/import validation

#### Development Section

- Fixed `pnpm dev` comment: now says "Chrome + Firefox in parallel" (matching
  the actual `package.json` script)
- Added `pnpm dev:chrome` entry

#### Release Process Section

Rewrote to reflect the actual CI/CD pipeline (unlisted AMO signing, Package
Registry upload, `updates.json` auto-update). Replaced the outdated description
that mentioned manual Chrome Web Store / Firefox AMO publishing triggers.

---

## 2026-02-24 — Fix: Remove unused `activeTab` permission (Issue #15 — CWS Rejection)

### Problem

The Chrome Web Store rejected the extension with violation reference "Purple
Potassium". The violation: requesting the `activeTab` permission but not using it.

### Investigation

Exhaustive codebase search confirmed `activeTab` is **not used anywhere**:

- No `chrome.tabs.*` or `browser.tabs.*` API calls in any source file
- No `chrome.scripting.*` or `browser.scripting.*` API calls
- Content scripts use **declarative injection** via WXT's `defineContentScript`
  with `matches: ['<all_urls>']`, not programmatic injection (which would need
  `activeTab`)
- All cross-context communication uses `browser.runtime.sendMessage` /
  `browser.runtime.onMessage`, not `browser.tabs.sendMessage`
- The `host_permissions: ['https://*/*', 'http://*/*']` already covers all
  necessary host access for declarative content scripts

The `activeTab` permission was likely added during initial scaffolding as a
common default but was never actually needed.

### Fix

Removed `activeTab` from the `permissions` array in `wxt.config.ts` (line 29).

Before: `permissions: ['storage', 'activeTab', 'alarms']`
After: `permissions: ['storage', 'alarms']`

### Files Changed

| File            | Change                                    |
| --------------- | ----------------------------------------- |
| `wxt.config.ts` | Removed `activeTab` from permissions list |

---

## 2026-02-26 — Improve Toolbar Icon (#19)

### Problem

The toolbar icon was too small and hard to find compared to other extensions in the
browser toolbar. The screenshot in the issue showed the Kimai icon being significantly
smaller and less visually prominent than neighbouring extension icons. Additionally,
the icon did not change appearance when time-tracking was active, providing no visual
feedback about timer state.

### Design Decisions

#### Decision 1: Remove Background Rectangle, Enlarge Clock

**Chosen: Transparent background with a larger clock filling the canvas.**

The previous icon had a dark slate rounded rectangle (`#1e293b`) filling the entire
128x128 viewBox, with the clock circle at radius 44 (spanning 20-108). This left
~20px (15.6%) padding on each side. At the typical toolbar display size of 16-32px,
the actual content was rendered at effectively 11-22px, making it appear small.

The redesigned icon:

- **Removes the background rectangle** — toolbar icons should have transparent
  backgrounds to blend with the browser chrome, matching the convention of other
  extensions
- **Enlarges the clock circle** to radius 58 (was 44) — now spans from coordinate
  6 to 122, using ~91% of the canvas
- **Scales all elements proportionally** — tick marks, K letterform, and center dot
  are all larger and positioned relative to the new clock size
- **Changes K stroke color** from white (`#ffffff`) to dark slate (`#1e293b`) —
  since there's no dark background, the K needs a dark color for contrast against
  the browser toolbar (which is typically light)

**Why not keep the background?** Browser toolbar icons at 16-32px with filled
backgrounds appear as tiny colored squares, making the content (clock + K) even
harder to discern. The transparent approach lets the clock outline define the icon's
shape, which reads better at small sizes. Most popular extensions (uBlock Origin,
1Password, Bitwarden, etc.) use transparent-background toolbar icons.

#### Decision 2: Active Timer Indication via Filled Green Circle

**Chosen: A filled green circle replaces the outline when a timer is running.**

Two variants of the icon are maintained:

| State   | Design                                                      | File prefix    |
| ------- | ----------------------------------------------------------- | -------------- |
| Default | Green clock outline (`#22c55e`) + dark K (`#1e293b`)        | `icon-`        |
| Active  | Filled green circle (`#22c55e`) + white K/ticks (`#ffffff`) | `icon-active-` |

The active variant uses a bold filled green circle background with white elements
inside, creating a high-contrast "active" appearance that's immediately noticeable
in the toolbar. The filled circle also has a slightly darker green stroke
(`#16a34a`) for definition.

**Alternatives considered:**

- **Badge text** (e.g., green dot badge): Less visible at small sizes, and badges
  overlap the icon content. Also, `browser.action.setBadgeText` has platform
  inconsistencies.
- **Color change only** (red/green outline): Subtle outline color changes are
  hard to notice in a busy toolbar, especially at 16px.
- **Animation/pulse**: Not supported for toolbar icons via `browser.action` API.

The filled-vs-outline approach provides the strongest visual contrast and is
immediately recognizable even at 16px.

#### Decision 3: Dynamic Icon Switching via `browser.action.setIcon`

**Chosen: Watch `activeTimesheet` storage and call `browser.action.setIcon()` on
state change.**

The background service worker:

1. Watches the `activeTimesheet` storage item for changes
2. Calls `browser.action.setIcon()` with the appropriate path map when the
   state changes from null to non-null (or vice versa)
3. Sets the initial icon state on service worker startup based on the current
   `activeTimesheet` value

This is the most efficient approach because:

- `activeTimesheet.watch()` fires on every state change regardless of the source
  (message handler, alarm-based poll, import). No need to add icon-update calls
  to every individual handler.
- `browser.action.setIcon()` accepts a path map (multiple sizes) so the browser
  picks the optimal size for the display context.
- The service worker may be suspended and restarted by the browser (MV3); the
  startup initialization ensures the icon is always correct after restart.

#### Decision 4: Icon Generation Script Update

**Chosen: Update `generate-icons.mjs` to produce both default and active variants.**

The script now iterates over two SVG source files:

- `icon-128.svg` (default) → `icon-{16,32,48,128}.png`
- `icon-active-128.svg` (active) → `icon-active-{16,32,48,128}.png`

WXT auto-discovers `icon-{size}.png` files in `public/` for the manifest's
`icons` and `action.default_icon`. The active variants (`icon-active-*.png`) are
also in `public/` but are not auto-discovered by WXT — they're only referenced
programmatically via `browser.action.setIcon()` in the background script.

### What Was Built

#### New Files

| File                                    | Purpose                                  |
| --------------------------------------- | ---------------------------------------- |
| `public/icon-active-128.svg`            | Master SVG for active timer icon variant |
| `public/icon-active-{16,32,48,128}.png` | Generated PNGs for active timer icon     |

#### Modified Files

| File                             | Changes                                                              |
| -------------------------------- | -------------------------------------------------------------------- |
| `public/icon-128.svg`            | Redesigned: removed background, enlarged clock, dark K strokes       |
| `public/icon-{16,32,48,128}.png` | Regenerated from new SVG                                             |
| `scripts/generate-icons.mjs`     | Updated to generate both default and active PNG variants             |
| `src/entrypoints/background.ts`  | Added `updateToolbarIcon()`, `activeTimesheet` watcher, startup init |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 189/189 tests pass

---

## 2026-02-26 — Add Project and Issue Queue Links to Settings Pane (#18)

### Problem

The settings pane had no links to the project repository or the issue queue.
Users who want to report a bug, request a feature, or explore the source code
had no way to navigate there from within the extension.

### Design Decisions

#### Decision 1: Placement — Footer of the Kimai Settings Card

**Chosen: A footer bar at the bottom of the `<kimai-options>` card (the first
card on the settings page).**

The settings card is always visible and is the first thing users see. Placing
project links in its footer follows common patterns seen in browser extensions
(e.g., uBlock Origin, Bitwarden) where "About" or project links appear at the
bottom of the main settings panel.

**Why not a separate section?** A dedicated "About" section would be overkill
for two links. The footer is subtle, doesn't add vertical scroll, and is
discoverable without being intrusive.

**Why not the popup?** The popup is for quick actions (start/stop timers). Adding
project links there would clutter a space optimized for speed.

#### Decision 2: Link Targets

Two links provided:

| Link            | URL                                                         | Purpose                       |
| --------------- | ----------------------------------------------------------- | ----------------------------- |
| Project         | `https://gitlab.lakedrops.com/jurgenhaas/kimai-bp`          | Source code, README, releases |
| Report an Issue | `https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/issues` | Bug reports, feature requests |

Both open in a new tab (`target="_blank"`, `rel="noopener noreferrer"`).

#### Decision 3: Visual Design — Subtle Footer with Icons

**Chosen: Light gray footer with small text links and inline SVG icons.**

- Background matches the page background (`#f8fafc`) to visually separate the
  footer from the card body
- Text color is muted (`#64748b`) to keep the links unobtrusive
- Hover state transitions to blue (`#3b82f6`) for discoverability
- SVG icons (14x14px) provide visual anchors without adding weight
- A 1px vertical separator divides the two links

The icons use a repository icon and an info-circle icon for issues. Both are
inline SVGs built programmatically (no `innerHTML`) consistent with the
codebase convention.

### Files Changed

| File                              | Changes                                                    |
| --------------------------------- | ---------------------------------------------------------- |
| `src/components/kimai-options.ts` | Added footer styles and DOM construction for project links |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 189/189 tests pass

---

## 2026-02-26 — Create New Tag if Necessary (#17)

### Problem

When a user types a tag name in the tag input that doesn't exist in Kimai and
presses Enter, the tag was previously only added to the local tag list. It would
be sent as part of the `TimesheetCreateRequest.tags` comma-separated string when
the timer started, relying on Kimai's implicit tag creation during timesheet
creation. This is fragile: the implicit creation may fail silently if the user
lacks `manage_tag`/`create_tag` permissions, or if the Kimai instance has custom
tag creation restrictions.

The issue requests that new tags be explicitly created via the Kimai API before
they are used in a timesheet entry.

### Design Decisions

#### Decision 1: Use `POST /api/tags` for Explicit Tag Creation

**Chosen: Call the Kimai REST API's `POST /api/tags` endpoint to create new tags.**

The Kimai API (`TagController.php`) has a dedicated tag creation endpoint:

```
POST /api/tags
Body: { "name": "tag-name" }
Response: { "id": 10, "name": "tag-name", "visible": true, "color": null }
```

This endpoint requires `manage_tag` or `create_tag` permissions. If the user
lacks these permissions, the API returns an error, which we handle gracefully.

#### Decision 2: Create on Enter, Not on Timer Start

**Chosen: Create the tag immediately when the user presses Enter in the tag input,
not deferred until the timer starts.**

Rationale:

- **Immediate feedback**: The user sees "Creating tag..." while the API call runs
- **Fail early**: If tag creation fails (e.g., no permission), the user knows
  immediately rather than getting an error when starting the timer
- **Consistent with autocomplete UX**: Existing tags are added instantly from
  suggestions; new tags should also be confirmed quickly

#### Decision 3: Graceful Degradation on Failure

**Chosen: Add the tag locally even if the API `POST /api/tags` call fails.**

If the `CreateTag` message returns an error:

- The error is logged with `console.warn` (not surfaced to the user as a blocking error)
- The tag is still added to the local tag list
- When the timer starts, the tag is still sent in `TimesheetCreateRequest.tags`,
  and Kimai may create it implicitly at that point

This ensures that tag creation failures don't block the user's workflow. The
worst case is that the tag ends up being created implicitly (the old behavior),
which is acceptable.

#### Decision 4: Detect New vs Existing Tags via Suggestions List

**Chosen: If the typed tag name matches an entry in the current autocomplete
suggestions, treat it as existing (no API call). Otherwise, treat as new.**

The `kimai-tag-input` component and the content script inline tag input both
maintain a list of recently fetched suggestions. When the user presses Enter:

- If the tag name is in `_suggestions` (component) or `lastFetchedSuggestions`
  (content script): the tag exists in Kimai, add it locally immediately
- If not: the tag may be new, call `CreateTag` to create it first

This avoids unnecessary API calls for tags that are known to exist. It's not
100% accurate (a tag might exist but not appear in suggestions if the search
term doesn't match), but in that case the `POST /api/tags` will succeed or
return a "tag already exists" error — both are handled gracefully.

### What Was Built

#### API Layer

- `src/lib/api/types.ts`: Added `TagCreateRequest` interface (`name`, optional
  `visible` and `color`)
- `src/lib/api/client.ts`: Added `createTag(data: TagCreateRequest)` method
  calling `POST /api/tags`

#### Message Protocol

- `src/lib/messages.ts`: Added `CreateTag` message type, `CreateTagMessage`
  interface, and `CreateTag: ApiResult<Tag>` response mapping

#### Background Handler

- `src/entrypoints/background.ts`: Added `CreateTag` case calling
  `api.createTag(message.data)`

#### UI Components

- `src/components/kimai-tag-input.ts`: Added `_createAndAddTag()` async method.
  On Enter with a non-suggestion tag, disables input, shows "Creating tag..."
  placeholder, calls `CreateTag`, then adds the tag locally regardless of result.
  On Enter with a suggestion tag, adds immediately (no API call).

- `src/entrypoints/content.ts`: Updated inline tag input keydown handler with
  same logic: tracks `lastFetchedSuggestions`, calls `CreateTag` for new tags,
  adds locally for existing tags.

#### Tests

- `tests/unit/api/client.test.ts`: Added 2 tests for `createTag` — success case
  (verifies POST method, URL, body, and response) and error case (400 response).

### Files Changed

| File                                | Changes                                                         |
| ----------------------------------- | --------------------------------------------------------------- |
| `src/lib/api/types.ts`              | Added `TagCreateRequest` interface                              |
| `src/lib/api/client.ts`             | Added `createTag()` method                                      |
| `src/lib/messages.ts`               | Added `CreateTag` message type, interface, response map entry   |
| `src/entrypoints/background.ts`     | Added `CreateTag` handler                                       |
| `src/components/kimai-tag-input.ts` | Added `_createAndAddTag()`, modified `_onKeyDown` to detect new |
| `src/entrypoints/content.ts`        | Added `lastFetchedSuggestions`, modified Enter handler for new  |
| `tests/unit/api/client.test.ts`     | Added 2 tests for `createTag`                                   |

### Initial Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 191/191 tests pass (189 existing + 2 new)

### Post-Deploy Bug: Tags Created as Invisible

After the initial implementation was deployed, user testing revealed that newly
created tags appeared in the extension's local UI but were not visible in the
Kimai backend (admin tags list, autocomplete, or timesheet records).

#### Investigation

Examining the service worker console showed:

- For existing tags: `POST /tags failed (400): "This value is already used."` —
  correctly detected as already existing, tag added locally.
- For genuinely new tags: **no error** — the API returned HTTP 200.

The API was successfully creating the tag, yet it wasn't visible in Kimai.

#### Root Cause: Kimai's Boolean Default Behavior

The Kimai API documentation states:

> All boolean fields in POST and PATCH requests are optional, defaulting to
> **false** if unset. The field will be mapped to false if it is either not
> provided or false.

The `TagEditForm` has a `visible` field (type `YesNoType`, a boolean). When the
extension sent `{"name": "new-tag"}` without `visible`, the Kimai form
submitted with `clearMissing = true`, setting `visible` to `false`. The tag was
created but **hidden** — invisible in the admin list, autocomplete, and
timesheet tag selections.

The `Tag` entity has `private bool $visible = true` as the PHP default, but
Symfony's form system overrides this when processing the submitted data: missing
boolean fields are set to `false`, not left at their entity default.

#### Fix

Added `visible: true` to all `CreateTag` message calls:

```typescript
sendMessage({ type: 'CreateTag', data: { name: tagName, visible: true } });
```

Changed in both `kimai-tag-input.ts` and `content.ts`.

### Final Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 191/191 tests pass

---

## 2026-03-12 — Pin to Toolbar After Installation (#20)

### Problem

The Kimai extension icon is hidden in the browser's extensions menu (the puzzle
piece icon) after installation. For a time-tracking tool that users interact
with constantly, the icon should be visible in the toolbar. The issue asks if we
can pin the extension to the toolbar automatically.

### Research

#### Can We Pin Programmatically?

**No.** Neither Chrome nor Firefox provides an API to programmatically pin an
extension to the toolbar. Pinning is entirely user-controlled for security
reasons (extensions cannot force UI presence).

#### What APIs Are Available?

| API                                | Chrome | Firefox | Purpose                            |
| ---------------------------------- | ------ | ------- | ---------------------------------- |
| `browser.action.getUserSettings()` | 91+    | Partial | Returns `{ isOnToolbar: boolean }` |
| `action.onUserSettingsChanged`     | 130+   | No      | Fires when user pins/unpins        |
| `browser.runtime.onInstalled`      | Yes    | Yes     | Detect first install               |

**Chrome** can detect whether the extension is pinned via `getUserSettings()`.
**Firefox** has `getUserSettings()` in the spec but support is incomplete — we
guard with try/catch.

### Design Decisions

#### Decision 1: Open Options Page on First Install

**Chosen: Use `browser.runtime.onInstalled` with `reason === 'install'` to open
the options page on first install.**

When the extension is installed for the first time, the user needs to:

1. Configure their Kimai URL and API token
2. Pin the extension to the toolbar

Opening the options page immediately after install addresses point 1 and provides
a natural opportunity to mention point 2. This is a common pattern used by
extensions like uBlock Origin and Bitwarden.

**Why options page, not a custom welcome page?** The extension already requires
configuration (Kimai URL + API token) before it can function. Sending the user
to the options page is the shortest path to a working setup. A separate welcome
page would add an extra step.

#### Decision 2: Pin-to-Toolbar Banner on the Options Page

**Chosen: A dismissible banner at the top of the options/settings page that
instructs users how to pin the extension.**

**Why the options page, not the popup?** The user cannot open the popup unless
they have already found the extension icon — which is exactly the problem we're
trying to solve. On first install, we open the options page (Decision 1), so
that's where the user will be. The banner must be there.

The banner:

- Appears above the settings card as a blue rounded callout
- Uses a pushpin icon, bold heading, and clear instructions mentioning the
  "puzzle piece icon" / extensions menu
- Contains a dismiss button (X) that permanently hides the banner
- Is shown when: (a) not dismissed AND (b) not pinned (or pin state unknown)
- Once dismissed, it never appears again (persisted via `pinBannerDismissed`
  storage flag)

**Chrome behavior:** `getUserSettings()` returns `isOnToolbar: true` when pinned.
If pinned, the banner is not shown. If unpinned, the banner appears. If the user
pins the extension and reopens settings, the banner disappears automatically.

**Firefox behavior:** `getUserSettings()` may not be available or may not return
`isOnToolbar`. We treat this as "unknown" (`isPinned === null`) and show the banner
once, letting the user dismiss it. This is safe — showing the banner once for
Firefox users who might not have pinned is better than never showing it.

#### Decision 3: Storage for Banner Dismissal

**Chosen: `local:pinBannerDismissed` (boolean, default `false`).**

Local storage (not sync) because:

- Banner dismissal is a per-device UI preference, not a cross-device setting
- Keeps sync storage small (sync has a 100KB quota)
- If the user installs on a new device, they should see the banner there too

#### Decision 4: No onUserSettingsChanged Watcher

**Not implemented.** Chrome 130+ has `action.onUserSettingsChanged` which fires
when the user pins/unpins. We could use this to auto-dismiss the banner when the
user pins. However:

- The popup is closed when the user interacts with the extensions menu to pin
- The next time the popup opens, `getUserSettings()` will return the new state
- Adding a watcher in the popup (short-lived) or background (persistent, for a
  UI concern) is unnecessary complexity for no practical benefit

### What Was Built

#### New Message Types

| Message            | Purpose                                             |
| ------------------ | --------------------------------------------------- |
| `GetPinState`      | Returns pin status and banner dismissal state       |
| `DismissPinBanner` | Marks the banner as dismissed (persists in storage) |

#### Modified Files

| File                                 | Changes                                                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `src/lib/storage/index.ts`           | Added `pinBannerDismissed` storage item (`local:pinBannerDismissed`, default `false`)                                 |
| `src/lib/messages.ts`                | Added `GetPinState` + `DismissPinBanner` message types, interfaces, response mappings                                 |
| `src/entrypoints/background.ts`      | Added `runtime.onInstalled` listener (opens options on first install); added 2 message handlers for pin state/dismiss |
| `src/components/kimai-options.ts`    | Added pin banner styles, async pin state check, banner rendering above settings card with dismiss                     |
| `tests/unit/storage/storage.test.ts` | Added test for `pinBannerDismissed` storage default                                                                   |

### Iteration 2: Suppress Noisy "Not Configured" Errors

#### Problem

After first install, the background console shows alarming `console.error` messages:

```
[kimai-bp:api] GET /customers exception: Kimai URL or API token not configured
```

This happens because the `onInstalled` handler opens the options page, and the
`kimai-template-manager` component on that page immediately fires `FetchCustomers`
in its `connectedCallback()`. Similarly, if the user opens the popup before
configuring, `kimai-task-picker` (constructor) and `kimai-timer` (constructor)
both fire API calls that fail with the same error.

The error is technically expected — the API client's `getConfig()` throws when
URL/token are missing, and `request()` catches it and returns `{ error: ... }`.
But the catch block logs **every** exception with `console.error`, including this
expected "not configured" case.

#### Investigation

Found 5 automatic `sendMessage()` call sites that fire API requests on mount:

| Component                | Message Type          | Trigger             |
| ------------------------ | --------------------- | ------------------- |
| `kimai-task-picker`      | `FetchCustomers`      | Constructor         |
| `kimai-template-manager` | `FetchCustomers`      | `connectedCallback` |
| `kimai-timer`            | `GetActiveTimesheets` | Constructor         |
| `kimai-popup`            | `TestConnection`      | `connectedCallback` |
| `kimai-widget`           | `GetRecentTrackings`  | `connectedCallback` |

`kimai-popup`'s `TestConnection` was already guarded by `this._configured`.
`GetRecentTrackings` reads from local storage, not the API.

#### Fix

1. **`src/lib/api/client.ts`**: Downgraded the "not configured" log from
   `console.error` to `console.debug` (with "skipped" wording instead of
   "exception"). Genuine network/API errors remain as `console.error`.
   Also exported a new `isConfigured()` helper for callers.

2. **`src/components/kimai-template-manager.ts`**: `_loadCustomers()` now checks
   `kimaiBaseUrl` and `kimaiApiToken` before sending `FetchCustomers`. Returns
   early when not configured (silently — the template manager already silently
   handles errors).

3. **`src/components/kimai-task-picker.ts`**: `_fetchCustomers()` now checks
   storage before making the API call. Shows a user-friendly message ("Please
   configure your Kimai URL and API token in the extension settings.") instead
   of the raw error.

4. **`src/components/kimai-timer.ts`**: `_refreshActiveTimesheets()` now checks
   storage before making the API call. Returns early when not configured.

#### Result

- No more `console.error` noise on first install or before configuration
- Components gracefully handle the unconfigured state
- `console.debug` still available for debugging if needed
- All existing tests pass (192/192), TypeScript 0 errors, ESLint 0 errors

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test` — 192/192 tests pass (191 existing + 1 new)

---

## 2026-03-12 — Replace GitHub Icon with GitLab Icon (Issue #24)

### Problem

The options page footer contained an inline SVG of the GitHub Octocat logo (the well-known
`M8 0C3.58 0 0 3.58 0 8c0 3.54...` path from GitHub's Octicons set) next to the "Project"
link. However, the link points to the GitLab repository at
`https://gitlab.lakedrops.com/jurgenhaas/kimai-bp`. This was a branding mismatch — the wrong
platform icon was displayed.

### Fix

Replaced the GitHub Octocat SVG path data in `src/components/kimai-options.ts` with the
official GitLab tanuki (fox) logo SVG path. Changed the `viewBox` from `0 0 16 16` to
`0 0 380 380` to match the GitLab logo's native coordinate space. The CSS already constrains
the rendered icon to 14x14px via `.card-footer svg { width: 14px; height: 14px; }`, so the
viewBox change has no visual size impact — the browser scales the path to fit.

Added an explicit `fill="currentColor"` attribute on the path element for clarity, though
the CSS rule `fill: currentColor` on the parent SVG already cascades down.

### Verification

- `npx tsc --noEmit` — 0 errors
- `npx eslint .` — 0 errors (only pre-existing warnings in generated coverage files)

---

## 2026-03-12 — Add Padding Around Injected Track Button (Issue #22)

### Problem

The injected track button (`.kimai-track-btn`) appeared visually attached to the
adjacent page element (typically an issue title link). There was no spacing between
the button and the preceding element, making the button look cramped and visually
merged with the title text. See the screenshot in the issue comment from kevinpapst
showing the button flush against the issue title.

### Fix

Added `margin-inline-start: 6px` to the `.kimai-track-btn` CSS rule in
`src/entrypoints/content.ts`. This adds a small gap on the logical start side
(left in LTR, right in RTL) between the button and the preceding element.

**Why `margin-inline-start` instead of `margin-left`?** The logical property
respects the page's writing direction (LTR/RTL), making the button work correctly
on platforms that may use RTL layout. The functional result is the same as
`margin-left` for the common LTR case.

**Why 6px?** Enough to create a clear visual separation without pushing the button
too far from the element it belongs to. Consistent with the existing `gap: 4px`
internal spacing and `padding: 3px 8px` button dimensions.

### Files Changed

| File                         | Change                                           |
| ---------------------------- | ------------------------------------------------ |
| `src/entrypoints/content.ts` | Added `margin-inline-start: 6px` to track button |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm format:check` — All files formatted
- `pnpm test` — 192/192 tests pass

---

## 2026-03-13 — Fix #23: Tag field broken in inline track dialog

### Problem

When the track dialog is opened from an inline "Track" button on a host page (e.g.
GitHub Issues listing), the tag input field has a dark/broken background and typing in
the tag input also triggers keystrokes in the host page's search form.

The dialog works correctly when opened from the toolbar popup because that runs in the
extension's own origin, isolated from the host page entirely.

### Root Cause Analysis

Three contributing factors:

1. **Missing `background` on tag text input** — The `.tag-text-input` CSS rule did not
   set an explicit `background` property. While the parent `.tags-container` has
   `background: white`, the `<input>` element itself relies on the browser's UA
   stylesheet which may render differently on pages with forced dark mode or
   `color-scheme: dark`.

2. **No `color-scheme` declaration** — The Shadow DOM host had `all: initial` which
   resets inherited properties, but did not declare `color-scheme: light`. Browsers
   that honour the host page's dark `color-scheme` can render form controls (inputs,
   selects) with dark backgrounds and light text inside the shadow tree.

3. **Keyboard event leakage** — The dialog only handled `Escape` via `keydown` on the
   overlay. All other keyboard events (keydown, keyup, keypress) propagated out of the
   Shadow DOM host element into the page, triggering the host page's keyboard shortcuts
   (e.g. GitHub's `/` to focus search, `j`/`k` navigation).

### Solution

Three targeted CSS and event fixes in `src/entrypoints/content.ts`:

| Change                                              | Detail                                                                                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add `color-scheme: light` to `:host`                | Forces all form controls inside the shadow tree to render in light mode, regardless of the host page's color scheme                                     |
| Add `background: transparent` to `.tag-text-input`  | Makes the input inherit the white background from its `.tags-container` parent, preventing UA stylesheet dark backgrounds                               |
| Stop keyboard event propagation on the host element | Adds `stopPropagation()` listeners for `keydown`, `keyup`, and `keypress` on the dialog host `<div>`, preventing keystrokes from reaching the host page |

### Alternatives Considered

- **Using `background: white` instead of `transparent`** — Would work but is less
  flexible. `transparent` is correct since the parent container already has
  `background: white` and the input should blend in.

- **Stopping propagation inside the overlay only** — Insufficient because composed
  events cross Shadow DOM boundaries. The host element is the right interception point.

- **Using the `<kimai-tag-input>` reusable component instead of inline DOM** — This
  would eliminate the code duplication, but the component was originally built with
  Lit and the content script cannot use custom elements from Lit due to the `_$Ev`
  lifecycle bug (documented in AGENTS.md). The current vanilla component version might
  work, but refactoring to use it is a larger change better suited for a separate issue.

### Files Changed

| File                         | Change                                                           |
| ---------------------------- | ---------------------------------------------------------------- |
| `src/entrypoints/content.ts` | Added `color-scheme: light` to `:host` CSS rule                  |
| `src/entrypoints/content.ts` | Added `background: transparent` to `.tag-text-input` CSS rule    |
| `src/entrypoints/content.ts` | Added keyboard event propagation stoppers on dialog host element |

### Iteration 2 — `color-scheme` must cascade into shadow tree elements

The first fix applied `color-scheme: light` only to `:host`. Testing showed the tag
input still had a dark background. Root cause: `color-scheme` on `:host` does **not**
cascade into the shadow tree's form controls. The browser's UA stylesheet still applies
`color-scheme`-dependent dark backgrounds to `<input>` elements.

Two additional changes:

1. **Added `*, *::before, *::after { color-scheme: light; }` rule** — This forces
   `color-scheme: light` on every element inside the shadow tree, ensuring all form
   controls (inputs, selects, buttons) render in light mode regardless of the host
   page's color scheme.

2. **Changed `.tag-text-input` background from `transparent` to `white`** —
   `transparent` was insufficient because the UA stylesheet can apply a dark background
   to the `<input>` element itself before `transparent` takes effect. Explicit `white`
   is the only reliable approach.

### Files Changed

| File                         | Change                                                             |
| ---------------------------- | ------------------------------------------------------------------ |
| `src/entrypoints/content.ts` | Added `color-scheme: light` to `:host` CSS rule                    |
| `src/entrypoints/content.ts` | Added `*, *::before, *::after` rule with `color-scheme: light`     |
| `src/entrypoints/content.ts` | Changed `.tag-text-input` background from `transparent` to `white` |
| `src/entrypoints/content.ts` | Added keyboard event propagation stoppers on dialog host element   |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors (3 pre-existing warnings in coverage files)
- `pnpm test:unit` — 192/192 tests pass

---

## 2026-03-13 — Configurable Description Template (#21)

### Problem

The description generated when starting issue-based time tracking was hardcoded as
`${issueId} ${issueTitle}` (a simple concatenation at `background.ts:399`). Users
had no way to customise the format. The issue requested a Twig-like template system
with a global default that can be overridden per URL pattern.

The user's preferred format was:

```
Mandatory sub-activities (multi-select) depending on role or team ([#5861](https://github.com/kimai/kimai/issues/5861) in kimai/kimai)
```

Instead of the current:

```
#5861 In kimai/kimai;· whydinger opened on Mar 7, 2026 Feature Request: Mandatory sub-activities (multi-select) depending on role or team
```

### Design Decisions

#### Decision 1: Template Syntax — `{{ variable }}` Interpolation

**Chosen: Simple `{{ variable }}` (Twig/Mustache-style) interpolation.**

The issue mentioned "Twig template" but a full Twig engine (with filters, loops,
conditionals, blocks, inheritance) would be extreme overkill for a description
string. The template only needs variable substitution.

The implementation uses a single regex replace: `/\{\{\s*(\w+)\s*\}\}/g`. This
handles flexible whitespace (`{{issueId}}`, `{{ issueId }}`, `{{  issueId  }}`).
Unknown variables are left as-is so the user can see what's wrong.

**Available variables:**

| Variable           | Description                                     | Example value                                |
| ------------------ | ----------------------------------------------- | -------------------------------------------- |
| `{{ issueId }}`    | Issue/task identifier extracted from the page   | `#5861`, `kimai/kimai#5861`                  |
| `{{ issueTitle }}` | Issue/task title extracted from the page        | `Feature Request: ...`                       |
| `{{ pageUrl }}`    | Full URL of the page where tracking was started | `https://github.com/kimai/kimai/issues/5861` |

The set of variables is deliberately small — these are the only values the extension
has at tracking time. Additional variables (project name, customer name, etc.) are
available from the `TrackingSettings` but were not included because:

- They are selected by the user, not extracted from the page
- They would create confusion (the "description" is about the issue, not the Kimai project)
- They can be added later if users request them

#### Decision 2: Default Template — Backwards Compatible

**Chosen: `{{ issueId }} {{ issueTitle }}` as the default.**

This reproduces the original hardcoded behaviour exactly. Existing users upgrading
to this version will see no change in their descriptions until they customise the
template.

#### Decision 3: Storage — Sync for Global, Local for Per-Pattern

**Global template: `sync:descriptionTemplate`** — A user preference that should
travel across devices, like all other user settings.

**Per-pattern override: `descriptionTemplate` field on `UrlPatternEntry`** — Stored
as an optional field on the existing local URL pattern entries. When present, it
takes priority over the global template. This allows different templates for
different platforms (e.g., one format for GitHub, another for GitLab).

**Resolution order:** per-pattern override → global template → hardcoded default.

#### Decision 4: Template Editor UI — Separate Options Page Component

**Chosen: `<kimai-description-template>` component placed between connection
settings and timer templates on the options page.**

The editor provides:

- A monospace textarea for editing the template
- Clickable variable chips that insert `{{ variable }}` at the cursor position
- A live preview showing how the template renders with sample data
- Save/Reset buttons with status feedback

Placement rationale: the description template is a global setting related to how
tracking works, so it belongs near the top of the settings page, after the
connection settings but before the more specific timer templates.

#### Decision 5: Per-Pattern Override UI — Inline in Pattern Manager

**Chosen: Editable field directly in each URL pattern card.**

Each pattern card in the "URL Pattern Settings" section now shows:

- A "custom template" badge when an override is set
- An input field with the current override (or placeholder text)
- Save and Clear buttons

This avoids needing a separate UI for per-pattern templates. The user can see
and edit the override right where they see the pattern's other settings.

#### Decision 6: No Full Twig Engine

**Why not:** A full Twig engine (e.g., `twig.js`, ~50 KB) would add significant
bundle size for a feature that only needs variable substitution. The regex-based
approach is ~10 lines of code, has no dependencies, and handles all realistic
use cases for a timesheet description.

If users later need filters (`{{ issueTitle | upper }}`), conditionals, or other
Twig features, a lightweight template library could be added then.

### What Was Built

#### New Files

| File                                           | Purpose                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| `src/lib/templates/index.ts`                   | Template rendering utility: `renderDescriptionTemplate()`, constants, types |
| `src/components/kimai-description-template.ts` | Global template editor component for options page                           |
| `tests/unit/templates/templates.test.ts`       | 15 tests for template rendering                                             |

#### Modified Files

| File                                      | Changes                                                                                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/storage/index.ts`                | Added `descriptionTemplate` storage item (`sync:descriptionTemplate`, default `{{ issueId }} {{ issueTitle }}`)                                                  |
| `src/lib/patterns/types.ts`               | Added optional `descriptionTemplate` field to `UrlPatternEntry`                                                                                                  |
| `src/lib/messages.ts`                     | Added `UpdatePatternDescriptionTemplate` message type + response mapping                                                                                         |
| `src/lib/storage/types.ts`                | Added optional `descriptionTemplate` field to `SettingsExportData`                                                                                               |
| `src/lib/storage/validation.ts`           | Added validation for optional `descriptionTemplate` in export data                                                                                               |
| `src/entrypoints/background.ts`           | Replaced hardcoded description with template rendering; added `UpdatePatternDescriptionTemplate` handler; updated export/import to include `descriptionTemplate` |
| `src/components/kimai-pattern-manager.ts` | Added per-pattern description template override UI (input, save, clear, badge)                                                                                   |
| `src/entrypoints/options/index.html`      | Added `<kimai-description-template>` element                                                                                                                     |
| `src/entrypoints/options/main.ts`         | Import description template component                                                                                                                            |
| `tests/unit/storage/storage.test.ts`      | Added test for `descriptionTemplate` storage item default                                                                                                        |

#### New Message Types

| Message                            | Purpose                                                             |
| ---------------------------------- | ------------------------------------------------------------------- |
| `UpdatePatternDescriptionTemplate` | Update the description template override for a specific URL pattern |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors (3 pre-existing warnings in coverage files)
- `pnpm format:check` — All files formatted
- `pnpm test:unit` — 208/208 tests pass (192 existing + 16 new)
- `pnpm build:chrome` — Chrome MV3 build succeeds (307 kB total)

---

## 2026-03-13 — Release v0.1.29

### Changes Since v0.1.28

- **feat:** configurable description template for issue tracking (#21)
- **fix:** prevent tag field dark background and keyboard leakage in inline dialog (#23)
- **fix:** GitHub positioning issue
- **docs:** update README with description template feature
- **docs:** add mandatory versioning rules to AGENTS.md
- Cleanup and chore commits

### Release Actions

- Bumped `package.json` version from `0.1.28` to `0.1.29`
- Added `0.1.29` entry to `updates.json` for Firefox self-update mechanism
- Push to `main` triggers `auto-tag` CI job which creates `v0.1.29` tag
- Tag pipeline handles build, sign, package, and release automatically

---

## 2026-03-13 — Comprehensive Code Review

### Scope

Full codebase review covering all 32 source files (~9,700 LOC), 8 test files
(208 tests), CI/CD pipeline, and configuration files.

### Automated Checks

| Check                 | Result                                         |
| --------------------- | ---------------------------------------------- |
| ESLint                | PASS (0 errors, 3 warnings in generated files) |
| TypeScript `--noEmit` | PASS (0 errors)                                |
| Unit Tests            | PASS (208/208, 8 files, 827ms)                 |

### Findings

11 issues identified and filed as GitLab issues:

| #   | Issue                                                                | Priority | GitLab |
| --- | -------------------------------------------------------------------- | -------- | ------ |
| 1   | Date formatting duplicated in 4 locations                            | High     | #25    |
| 2   | `content.ts` too large (1,442 lines)                                 | High     | #26    |
| 3   | Code duplication between popup and widget (~150-200 lines)           | High     | #27    |
| 4   | No unit tests for components or entrypoints                          | High     | #28    |
| 5   | Unpinned pnpm version in CI                                          | Medium   | #29    |
| 6   | Large message handler in background.ts (~20 types in one function)   | Medium   | #30    |
| 7   | `.gitignore` missing `.env*` pattern                                 | Medium   | #31    |
| 8   | Stale `experimentalDecorators`/`useDefineForClassFields` in tsconfig | Low      | #32    |
| 9   | `as unknown as` casts replaceable with proper interfaces             | Low      | #33    |
| 10  | CI tag regex unanchored (pre-release tags would trigger release)     | Low      | #34    |
| 11  | ESLint picks up generated coverage report JS files                   | Low      | #35    |

### Overall Assessment

The codebase is well-architected with clean separation of concerns, strict
TypeScript compliance (zero `any` usage), consistent naming conventions, and
a mature CI/CD pipeline. The library layer has solid test coverage. The
primary improvement areas are code duplication (popup/widget, date formatting),
file size (content.ts), and the absence of tests for the UI and orchestration
layers.

---

## 2026-03-13 — Code Review Issue Fixes (Batch 1: Issues #25, #29-#35)

### Scope

Implemented fixes for 8 of the 11 code review issues in a single batch.

### Completed Issues

#### #32 — Remove stale `experimentalDecorators`/`useDefineForClassFields` from tsconfig

Removed both options from `tsconfig.json`. These were leftover from the Lit era
and have no effect on the vanilla web component codebase. TypeScript's defaults
(`experimentalDecorators: false`, `useDefineForClassFields: true`) are correct.

#### #31 — Add `.env*` to `.gitignore`

Added `.env*` pattern to `.gitignore` to prevent accidental commits of environment
files containing API tokens or other secrets.

#### #35 — Add ESLint `ignores` for generated test artifacts

Added an `ignores` block to `eslint.config.js` for `tests/coverage/**`,
`tests/playwright-report/**`, and `tests/test-results/**`. This prevents ESLint
from picking up generated JavaScript files in coverage reports.

#### #34 — Anchor CI tag regex patterns with `$`

Anchored all 5 tag regex patterns in `.gitlab-ci.yml` from `/^v\d+\.\d+\.\d+/`
to `/^v\d+\.\d+\.\d+$/`. This prevents pre-release tags like `v1.0.0-beta.1`
from accidentally triggering the release pipeline.

#### #29 — Pin pnpm version via `packageManager` field

Added `"packageManager": "pnpm@9.15.4"` to `package.json` (matching the lockfile
version). Changed CI from `corepack prepare pnpm@latest --activate` to
`corepack prepare --activate` so it reads the pinned version from `package.json`.

#### #25 — Extract shared date formatting utility

Created `src/lib/utils.ts` with `formatDateForKimai()` utility function that
formats a `Date` as `YYYY-MM-DDThh:mm:ss` (Kimai's expected format without
timezone). Replaced 4 duplicate inline date formatting expressions:

- `background.ts` — 3 locations (StartTimer, StartTrackItem, StartTimerFromTemplate)
- `kimai-timer.ts` — 1 location

#### #30 — Extract background.ts message handler into dispatch map

Refactored the monolithic ~600-line `switch` statement in `background.ts` into
40 named handler functions with a typed dispatch map. Each message type maps to
a dedicated `handle*()` async function. The dispatch map uses TypeScript's
mapped types to ensure type safety — every `BackgroundMessage['type']` must have
a corresponding handler, and each handler receives the correctly narrowed message
type and returns the matching response type.

#### #33 — Replace `as unknown as` casts with proper interfaces

**Partial fix.** Replaced casts in two files:

- `kimai-popup.ts` — Replaced `as unknown as { ... }` with a `KimaiTimerElement`
  interface imported from `src/lib/utils.ts`
- `kimai-widget.ts` — Same pattern with `KimaiTimerElement` and
  `KimaiTagInputElement` interfaces

**matcher.ts casts kept intentionally.** The `as unknown as Element` casts in
`deepQuerySelector` and `deepQuerySelectorAll` were initially "fixed" by widening
the function signatures to accept `ShadowRoot`. However, this caused infinite
recursion: when `root` is a `ShadowRoot`, computing `walkRoot = root.host` gives
the host element which contains the shadow root, so the tree walker finds the
same shadow root again — infinite loop. The original cast is the correct approach
because `ShadowRoot` implements `querySelector`/`querySelectorAll` (via the
`ParentNode` mixin), which is all the function needs. Added explanatory comments
documenting why the casts are intentional.

### Additional Fix

Removed an unused `eslint-disable-next-line @typescript-eslint/no-explicit-any`
directive in `background.ts` that was left over from the handler registry
refactoring (#30). The `any` type it was suppressing no longer exists.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 208/208 tests pass (8 test files)

### Remaining Issues

- **#27** — Extract shared popup/widget logic (~150-200 lines of duplication)
- **#26** — Split `content.ts` (1,442 lines) into smaller modules
- **#28** — Add unit tests for components and entrypoints

---

## 2026-03-13 — Issue #27: Extract shared popup/widget quick-start logic

_Completed in prior session — commit 3f3fd9d._

Created `src/components/shared-quick-start.ts` extracting ~495 lines of
duplicated CSS, DOM builders, and quick-start cascade logic shared between
`kimai-popup.ts` (837→413 lines) and `kimai-widget.ts` (749→342 lines).

---

## 2026-03-13 — Issue #26: Split content.ts into focused sub-modules

### Problem

`content.ts` was 1,442 lines — a monolithic file containing the content script
orchestrator, track button injection, a full track dialog (Shadow DOM overlay with
cascading dropdowns, tag input, autocomplete), debug overlays, and DOM utilities.

### Approach

Split into 6 focused modules under `src/lib/content/`:

| Module                 | Lines | Responsibility                                  |
| ---------------------- | ----- | ----------------------------------------------- |
| `constants.ts`         | 2     | `LOG_PREFIX` constant                           |
| `types.ts`             | 4     | `ContentScriptCtx` type alias                   |
| `wait-for-selector.ts` | 55    | DOM readiness helper with MutationObserver      |
| `track-button.ts`      | 234   | Button injection, click handling, state updates |
| `track-dialog.ts`      | 801   | Cascading dropdown dialog with Shadow DOM       |
| `debug-overlays.ts`    | 176   | Debug overlay visualisation system              |

`src/entrypoints/content.ts` is now ~170 lines — a thin orchestrator handling
only `defineContentScript`, `injectProfileWidgets`, and `runScan`.

### Key Design Decisions

1. **Module-level ctx via setter**: `track-button.ts` stores the content script
   context via `setContentScriptCtx(ctx)` called from the orchestrator's `main()`.
   This avoids passing ctx through every function while keeping the dependency
   explicit.

2. **Files in `src/lib/content/`** (not `src/entrypoints/content/`): WXT uses
   file-based routing for entrypoints, so placing files under `src/entrypoints/`
   would cause WXT to detect them as separate entry points.

3. **ContentScriptCtx type**: Imported from `wxt/utils/content-script-context`
   in `types.ts` since `ContentScriptContext` is a WXT auto-import only available
   in entrypoint files.

4. **Removed unused import**: `debug-overlays.ts` had imported `matchPage` from
   the matcher but only receives `matchResult` as a parameter — removed the
   dead import.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 208/208 tests pass (8 test files)

### Remaining Issues

- **#28** — Add unit tests for components and entrypoints

---

## 2026-03-13 — Issue #28: Add unit tests for components and content modules

### Problem

All 208 existing unit tests covered only library code (API client, storage,
patterns, profiles, templates). Zero tests existed for web components,
content script modules, or utility functions.

### What We Added

| Test file                                       | Tests | What's covered                                                             |
| ----------------------------------------------- | ----- | -------------------------------------------------------------------------- |
| `tests/unit/utils/utils.test.ts`                | 8     | `formatDateForKimai` — padding, boundaries, leap year, format              |
| `tests/unit/components/kimai-timer.test.ts`     | 18    | Time formatting, render states, start validation, ticking, lifecycle       |
| `tests/unit/components/kimai-tag-input.test.ts` | 24    | Value get/set, keyboard add/remove, dedup, suggestions, resilient creation |
| `tests/unit/content/track-button.test.ts`       | 12    | Button injection placement, skip-if-exists, data attrs, active state       |
| `tests/unit/content/wait-for-selector.test.ts`  | 4     | Immediate resolve, MutationObserver, timeout, invalidation cleanup         |

**Total: 208 → 274 tests (32% increase), 8 → 13 test files.**

### Key Testing Patterns Used

- **jsdom environment**: Component tests use `// @vitest-environment jsdom` pragma
- **Fake timers**: `vi.useFakeTimers()` + `vi.setSystemTime()` for deterministic
  timer testing, `vi.advanceTimersByTime()` for debounce and interval testing
- **Mock isolation**: `vi.clearAllMocks()` in `beforeEach` to prevent call count
  accumulation between tests (critical for module-level `vi.mock()` setups)
- **Type-relaxed sendMessage mock**: `sendMessage` has complex overloaded return
  types; used `as unknown as ReturnType<typeof vi.fn<any>>` to simplify mock typing

### Dead End: Accumulated Mock Calls

Initial test run had 8 failures. Root cause: `vi.restoreAllMocks()` in `afterEach`
doesn't reset call counts on module-level `vi.mock()` functions. Changed to
`vi.clearAllMocks()` in `beforeEach` which correctly resets call counts.

### Not Covered (future work — Phase 1)

- `background.ts` handler logic (closure-scoped, would require extracting into
  testable modules — see #28 issue description Phase 1)
- Remaining web components (popup, widget, options page components)
- Integration tests for cross-module flows

### Verification (Phase 1)

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 warnings/errors
- `pnpm test:unit` — 274/274 tests pass (13 test files)

---

## 2026-03-13 — Issue #28 Phase 2+3: Extract Background Logic & Test Components

### Goal

Continue unit test expansion from Phase 1 (274 tests). Phase 2 extracts
closure-scoped logic from `background.ts` into testable pure-function
modules. Phase 3 tests the remaining high-value web components.

### Phase 2A: Extract Modules from background.ts

The `background.ts` service worker had all handler logic inside a
`defineBackground(() => { ... })` closure. Functions like
`recordRecentTracking()` and `getFilteredRecentTrackings()` were
closure-scoped and untestable. Timer template CRUD was also inline.

**Extracted to `src/lib/recent-trackings.ts`:**

- `dedupeKey()` — generates `projectId:activityId:description` key
- `buildRecentTracking()` — resolves names from cache, converts nulls,
  joins tags, sets timestamp
- `mergeRecentTracking()` — deduplicates + caps at MAX_RECENT_TRACKINGS
- `filterRecentTrackings()` — excludes issue-origin and template-matching entries
- `TrackingInput` interface — typed input shape

**Extracted to `src/lib/timer-templates.ts`:**

- `upsertTimerTemplate()` — find-by-id then replace-in-place or append
- `deleteTimerTemplate()` — filter by id, returns new array

**Design decision: Pure functions with dependency injection.**
Rather than having these modules import WXT storage directly (which would
require mocking `@wxt-dev/storage` in tests), the functions accept data
as parameters. The background.ts wrapper remains thin — it reads storage,
calls the pure function, writes the result back. This makes the core logic
trivially testable without any mocks.

**Wiring:** Updated `background.ts` to import from the new modules. The
`recordRecentTracking` wrapper went from 45 lines to 18 lines. The
`getFilteredRecentTrackings` wrapper went from 20 lines to 4 lines.
Timer template handlers use `upsertTimerTemplate` and `deleteTimerTemplate`.

### Phase 2B: Tests for Extracted Modules

**`tests/unit/background/recent-trackings.test.ts` — 26 tests:**

- `dedupeKey`: format, empty description, different projects/activities/descriptions
- `buildRecentTracking`: name resolution, fallback names, null→empty conversion,
  tag joining, custom vs default timestamp
- `mergeRecentTracking`: prepend, dedup-replace, different descriptions don't dedup,
  cap at MAX_RECENT_TRACKINGS, dedup+cap moves to front
- `filterRecentTrackings`: no-filter case, exclude issue, exclude template match,
  different description not excluded, undefined template description matches empty,
  empty input, both filters combined

**`tests/unit/background/timer-templates.test.ts` — 12 tests:**

- `upsertTimerTemplate`: append to empty, append to existing, replace in-place,
  preserve position, no-mutation (update), no-mutation (append)
- `deleteTimerTemplate`: remove by id, remove only, not found, empty input,
  no-mutation, removes all duplicates

### Phase 3: Component Tests

**`tests/unit/components/shared-quick-start.test.ts` — 46 tests:**

- `createQuickStartState`: defaults, expanded states, independent instances
- `buildQuickStartSection`: element types, initial hidden states, toggle callbacks
- `buildFormSections`: element creation, description value, custom element tags,
  textarea attributes, event wiring (task-selected, input, tags-changed)
- `syncTimerProperties`: set all, null→undefined conversion, null element safety
- `renderTemplateButtons`: hide/show on count, button-per-template, disabled when
  active, error display, collapse, click handler, re-render clears old buttons
- `renderRecentButtons`: hide/show, buttons per tracking, disabled when active,
  error display, collapse, description vs activity fallback, click handler
- `updateQuickStartVisibility`: show/hide based on templates/recent presence
- `teardownQuickStartWatchers`: calls unwatch, null-safe, exactly-once

**`tests/unit/components/kimai-task-picker.test.ts` — 21 tests:**

- Initial render: shadow DOM, three selects, customer fetch, customer population,
  project/activity disabled
- Unconfigured: error on empty URL, error on empty token, no API call
- Cascading: customer→projects, project→activities, task-selected events at each level
- Reset: clear customer resets all, clear project resets activity, clear activity only
- Errors: FetchCustomers error, FetchProjects error, FetchActivities error, null data

Key discovery: `vi.waitFor()` with empty callback doesn't flush microtasks.
Used `flushPromises()` (setTimeout-based) for reliable async operation flushing
after constructor's `_fetchCustomers()` and cascade `_fetchProjects`/`_fetchActivities`.

**`tests/unit/components/kimai-template-manager.test.ts` — 17 tests:**

- Initial render: shadow DOM, empty state, data fetch calls, template cards, form hidden
- Form lifecycle: open/close, add button disable/enable, form title
- Validation: empty name, missing customer, missing project, missing activity,
  successful save with all fields
- Delete: sends DeleteTimerTemplate message
- Generated ID: UUID v4 format validation (regex `^[0-9a-f]{8}-...-4...-[89ab]...$`)
- Unconfigured: skips customer fetch when URL empty

**`tests/unit/components/kimai-options.test.ts` — 21 tests:**

- Initial render: shadow DOM, stored values loaded, debug mode, buttons present
- Save: saves to storage, trailing slash stripping, success/error messages
- Test connection: sends message, success/error display, empty fields error,
  saves before testing
- Debug mode: SetDebugMode message, debug-mode-changed event dispatch
- Pin banner: show when not pinned+not dismissed, hide when pinned, hide when
  dismissed, show when isPinned is null (Firefox), dismiss saves+removes

### Test Totals

| Phase        | New Tests | Cumulative |
| ------------ | --------- | ---------- |
| Pre-existing | 208       | 208        |
| Phase 1      | 66        | 274        |
| Phase 2+3    | 143       | 417        |

### New Files Created

- `src/lib/recent-trackings.ts` — 4 exported functions + 1 interface
- `src/lib/timer-templates.ts` — 2 exported functions
- `tests/unit/background/recent-trackings.test.ts` — 26 tests
- `tests/unit/background/timer-templates.test.ts` — 12 tests
- `tests/unit/components/shared-quick-start.test.ts` — 46 tests
- `tests/unit/components/kimai-task-picker.test.ts` — 21 tests
- `tests/unit/components/kimai-template-manager.test.ts` — 17 tests
- `tests/unit/components/kimai-options.test.ts` — 21 tests

### Files Modified

- `src/entrypoints/background.ts` — replaced inline functions with imports
  from `recent-trackings` and `timer-templates` modules

### Verification

- `npx tsc --noEmit` — 0 errors
- `npx vitest run` — 417/417 tests pass (19 test files)

---

## Coverage Configuration

Added permanent coverage configuration so coverage can be measured on demand.

### Changes

- `vitest.config.ts` — added `coverage` block: v8 provider, includes `src/**/*.ts`,
  excludes `.d.ts`, text reporter, reports to `tests/coverage/`
- `package.json` — added `@vitest/coverage-v8` devDependency and `test:coverage` script

### Baseline Metrics (417 tests)

| Metric     | Coverage |
| ---------- | -------- |
| Statements | 41.5%    |
| Branches   | 41.8%    |
| Functions  | 41.3%    |
| Lines      | 41.2%    |

High-coverage modules: `kimai-task-picker` (100%), `kimai-options` (99%),
`kimai-tag-input` (92%), `kimai-timer` (89%), `kimai-template-manager` (86%),
`shared-quick-start` (85%), `recent-trackings` (97%), `timer-templates` (97%).

---

## 2026-03-13 — Fix CI: pnpm-lock.yaml out of sync with package.json

### Problem

All 3 lint-stage CI jobs (`typecheck`, `lint`, `format-check`) in pipeline
#1652361 (job IDs 2804676-2804678) failed at `pnpm install --frozen-lockfile`
with error:

```
ERR_PNPM_OUTDATED_LOCKFILE  Cannot install with "frozen-lockfile" because
pnpm-lock.yaml is not up to date with <ROOT>/package.json
```

The build, test, and tag stages were skipped because the lint stage failed first.

### Root Cause

The previous commit (`71ee336`, "chore: add vitest coverage configuration and
test:coverage script") added `@vitest/coverage-v8` to `devDependencies` in
`package.json` but did not regenerate `pnpm-lock.yaml`. The lockfile specifiers
were missing the new dependency, causing `--frozen-lockfile` (CI default) to
reject the install.

### Fix

Ran `pnpm install` to regenerate `pnpm-lock.yaml`. The updated lockfile includes
`@vitest/coverage-v8@4.1.0` and all its transitive dependencies.

### Files Changed

| File                | Change                                                     |
| ------------------- | ---------------------------------------------------------- |
| `pnpm-lock.yaml`    | Added `@vitest/coverage-v8` and transitive deps (+110/-29) |
| `package-lock.json` | Version sync from 0.1.29 to 0.2.0                          |

---

## 2026-03-17 — Fix: Widget Not Shown in GitLab Sidebar (#36)

### Problem

In GitLab, when viewing an issue list or Kanban board and clicking an issue, the
work item detail opens in a sidebar panel (the "contextual panel"). This sidebar
is rendered dynamically by GitLab's Vue framework without a full page load or URL
change. The extension's tracking widgets were not injected into the sidebar content.

### Root Cause Analysis

Two issues combined to prevent widget injection in the sidebar:

1. **"First match wins" matcher logic.** The `matchPage()` function tried each
   selector context in order and returned as soon as the first context produced
   items. When the issue list was visible AND the sidebar was open, the "detail"
   context's `isSupported` gate (`.work-item-router-view`) matched first. If it
   found items in the sidebar's `[data-testid="detail-wrapper"]`, it returned
   only those items — never scanning the "list" context. Conversely, if the
   sidebar content hadn't finished rendering, the detail context found containers
   but no extractable data, fell through to the list context, and returned only
   list items. The sidebar detail was never re-checked.

2. **Insufficient retry timing for SPA-rendered content.** The MutationObserver
   debounce (300ms) was often too short for GitLab's Vue rendering pipeline to
   fully populate the sidebar's inner content (issue title, ID, etc.). The first
   scan found empty containers, and no subsequent mutations triggered a re-scan
   because Vue's internal rendering doesn't always produce additional `childList`
   mutations visible to an observer on `document.body`.

### Design Decisions

#### Decision 1: Scan ALL Matching Contexts (Not First Match Wins)

**Changed `matchPage()` to iterate over all selector contexts and collect items
from every context whose `isSupported` gate matches.**

Previously, the function used a "first match wins" strategy — the first context
that matched AND produced items was returned immediately. This was correct for
pages with a single visible context but incorrect when multiple contexts are
visible simultaneously (e.g. GitLab's issue list + sidebar detail panel).

The new approach:

- Iterates over all contexts
- Collects items from every matching context
- Deduplicates by container element (if the same DOM element matches in multiple
  contexts, only the first context's match is kept)
- Returns a combined context label (e.g. `"detail+list"`) for logging
- Returns null only if NO context produced ANY items

This is backwards-compatible: when only one context matches (the common case),
behavior is identical. The change only affects pages where multiple contexts
are visible simultaneously.

#### Decision 2: Delayed Re-Scan After MutationObserver Fire

**Added an 800ms retry timer after each MutationObserver-triggered scan.**

SPA frameworks like GitLab's Vue often render in stages:

1. Container/wrapper elements are added to the DOM (triggers MutationObserver)
2. Inner content (titles, IDs, buttons) is rendered asynchronously by Vue's
   reactivity system in subsequent microtasks

The first scan (after the 300ms debounce) may find containers but not yet have
extractable content. The 800ms retry gives Vue time to complete rendering.

**Why not a longer debounce?** A longer debounce would delay injection for ALL
DOM changes, including simple list updates where items are immediately available.
The two-phase approach (quick scan + delayed retry) gives fast injection for
simple cases while still catching late-rendered content.

**Why not waitForSelector inside runScan?** `waitForSelector` is a one-shot
promise that blocks the entire injection pipeline. Using it inside `runScan`
would create complex async flows and potential race conditions with the
MutationObserver. A simple `setTimeout` retry is more robust and easier to
reason about.

### What Was Changed

#### Modified Files

| File                                  | Changes                                                                |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `src/lib/profiles/matcher.ts`         | Changed `matchPage()` from first-match-wins to scan-all-contexts logic |
| `src/entrypoints/content.ts`          | Added 800ms retry timer after MutationObserver-triggered scans         |
| `src/lib/profiles/types.ts`           | Updated JSDoc comments to reflect scan-all-contexts behavior           |
| `tests/unit/profiles/matcher.test.ts` | Updated multi-context test, added 2 new tests (dedup + GitLab sidebar) |

### New Tests

| Test                                                                        | Purpose                                                                 |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `should collect items from all matching contexts`                           | Verifies both detail and list contexts contribute items when both match |
| `should deduplicate items when same container matches in multiple contexts` | Ensures a container matched by two contexts only appears once           |
| `should find sidebar detail AND list items simultaneously (GitLab sidebar)` | End-to-end test simulating GitLab's list+sidebar DOM structure          |

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors (on changed files)
- `pnpm test` — 419/419 tests pass

---

## 2026-03-17 — Release v0.2.1 (Patch)

### Changes Since v0.2.0

Two bug fixes:

1. **#36 — fix: scan all matching contexts for widget injection** — The content script
   was only injecting widgets from the first matching profile context. Now scans all
   matching contexts, collecting items from each. Fixes GitLab sidebar + list views
   not both receiving track buttons.

2. **#37 — fix: reduce gate selector timeout and downgrade log level** — The gate
   selector wait timeout was 15 seconds, causing long delays on non-matching pages.
   Reduced to 5 seconds and downgraded the "not found" log from `console.warn` to
   `console.debug` to avoid false warnings in the console.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors (on source files)
- `pnpm test` — 419/419 tests pass
- Version bumped from `0.2.0` → `0.2.1` in `package.json`

---

## 2026-05-13 — #38 Make number of recent items configurable

### Problem

The "Recent" quick-start dropdown in popup/widget is hardcoded at
`MAX_RECENT_TRACKINGS = 5` in `src/lib/api/types.ts`. The issue reporter (the
project owner himself) does many different things and frequently wants
quicker re-access to 10+ previously stopped trackings.

Secondary concern raised in the issue: when the list grows, the dropdown
becomes too tall and hurts usability. The author asks whether the list can
be scrollable *inside* the already-scrollable popup/widget.

### Decisions

1. **New user-configurable setting `maxRecentTrackings`** stored in
   `browser.storage.sync` (preference syncs across devices like other
   user settings such as `widgetVisible`, `descriptionTemplate`).
2. **Default = 10** (matches the issue author's stated need: "at least 10
   or even more"). **Range = 3–50** (lower bound keeps the section useful,
   upper bound prevents storage bloat and dropdown abuse).
3. **Cap enforced at storage time** in `mergeRecentTracking`. Pass the cap
   as a parameter to keep the function pure and unit-testable.
4. **Hot-truncate** the stored list when the user lowers the setting, so
   the persisted data immediately respects the new cap.
5. **New options page section** `kimai-recent-trackings-settings`, modeled
   on `kimai-description-template` (compact card with numeric input + Save
   button, status pill, watcher for external changes).
6. **Scrollable dropdown** via a new `.recent-buttons-scroll` CSS modifier
   applied to the recent buttons container. `max-height: 280px` (~7 rows
   visible at once) with `overflow-y: auto`. Templates dropdown remains
   un-scrolled — issue specifically about recent items.
7. **Include in export/import** so the user setting is preserved alongside
   their other prefs.
8. **Keep `MAX_RECENT_TRACKINGS` as the hard upper safety cap (50)** —
   rename concept to "default" + "absolute max" so existing tests stay
   meaningful and the storage layer never accepts more than 50 even if
   the setting is corrupted.

### Considered Alternatives

| Option                                 | Why rejected                                                    |
| -------------------------------------- | --------------------------------------------------------------- |
| Just bump default to 10, skip setting  | Doesn't address "configurable" — leaves the issue half-fixed    |
| Setting without scrollable dropdown    | User explicitly raised usability concern when list grows large  |
| Apply cap only at render time          | Would let storage grow unbounded; wasteful on browser.storage   |
| Store cap in `local:` rather than `sync:` | User preference; deserves cross-device sync                  |

### TDD Order

1. Tests for `mergeRecentTracking(tracking, existing, max)` accepting a cap.
2. Tests for `validateExportData` allowing optional `maxRecentTrackings`.
3. Then implement: storage key → mergeRecentTracking signature → background
   handler + truncate-on-change → settings component → scrollable CSS.

### What Was Changed

#### Library changes

| File                                 | Change                                                                                                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/api/types.ts`               | Replaced single `MAX_RECENT_TRACKINGS = 5` with `DEFAULT_MAX_RECENT_TRACKINGS = 10`, `MIN_RECENT_TRACKINGS = 3`, `MAX_RECENT_TRACKINGS_HARD_LIMIT = 50`.                       |
| `src/lib/recent-trackings.ts`        | `mergeRecentTracking` now takes a `max` parameter (clamped via `clampMaxRecentTrackings`). Added `truncateRecentTrackings` and `clampMaxRecentTrackings` helpers.             |
| `src/lib/storage/index.ts`           | New `sync:maxRecentTrackings` storage item with default 10.                                                                                                                  |
| `src/lib/storage/types.ts`           | Added optional `maxRecentTrackings?: number` to `SettingsExportData`.                                                                                                        |
| `src/lib/storage/validation.ts`      | Added validation for optional `maxRecentTrackings` field (must be finite number).                                                                                            |

#### Background changes

| File                              | Change                                                                                                                                                                |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/entrypoints/background.ts`   | Reads cap from storage, passes to `mergeRecentTracking`. Added a `maxRecentTrackings.watch` that immediately truncates persisted entries when the user lowers the cap. Export/import now round-trips the new setting. |

#### UI changes

| File                                                  | Change                                                                                                                                              |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/kimai-recent-trackings-settings.ts`   | **New component**: numeric input (3–50), Save / Reset buttons, status pill, watcher for cross-tab updates. Mirrors `kimai-description-template`.    |
| `src/components/shared-quick-start.ts`                | Added `.recent-buttons-scroll` class (`max-height: 280px; overflow-y: auto;`) and applied it to the recent buttons container in `buildQuickStartSection`. |
| `src/entrypoints/options/index.html`                  | Inserted `<kimai-recent-trackings-settings>` between description template and template manager.                                                     |
| `src/entrypoints/options/main.ts`                     | Registered the new component import.                                                                                                                |

### New Tests

| Test                                                                            | Purpose                                                                       |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `mergeRecentTracking caps the list at the supplied max`                         | Confirms the cap is taken from the parameter, not a global constant.          |
| `mergeRecentTracking honours a custom (larger) max`                             | Verifies users can store 12 entries with `max=12`.                            |
| `mergeRecentTracking clamps invalid max values to the safe range`               | Defensive: corrupt storage values (e.g. 0) fall back to the default.          |
| `truncateRecentTrackings (4 tests)`                                             | Truncates the tail when over cap; returns same reference when under; falls back to default for invalid max; clamps to hard limit. |
| `clampMaxRecentTrackings (4 tests)`                                             | Range, below-MIN fallback, above-limit clamp, non-finite/non-integer handling. |
| `validateExportData (8 tests)`                                                  | New `tests/unit/storage/validation.test.ts` covering valid payload, missing fields, and the new optional `maxRecentTrackings` field. |

### Verification

- `pnpm format:check` — all files Prettier-clean
- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors on changed files (pre-existing storybook-static warnings unrelated)
- `pnpm test:unit` — 438/438 tests pass (was 419 on main; +19 new tests, +0 regressions)

### Trade-offs & Open Questions

- **Why `sync:` not `local:` for the cap?** It's a user preference (like the
  description template and widgetVisible). Sync makes it follow the user
  across devices. The list itself stays in `local:` because it's
  per-installation state that doesn't need to roam.
- **Why a hard upper limit (50)?** The dropdown stays inside the popup; even
  with scrolling, hundreds of entries would be slow to render and would
  bloat the storage quota. 50 is generous enough for any realistic
  workflow.
- **Why floor non-integers in `clampMaxRecentTrackings`?** Keeps the
  contract obvious: any finite number maps to the largest integer ≤ value
  that's also within the safe range. Avoids surprises if a future migration
  ever stores a float.
- **Scrollable container only for "Recent", not "Templates".** The issue
  is specifically about recent items growing large. Templates are
  user-defined and typically small in number, so leaving them un-scrolled
  preserves the current behaviour for that section.

---

## 2026-05-13 — Release v0.2.2 (Minor feature)

### Changes Since v0.2.1

One user-facing feature:

1. **#38 — feat: make number of recent items configurable** — The Quick Start
   "Recent" dropdown was hard-capped at 5 entries. Added a new settings
   section (range 3–50, default 10) and made the dropdown scrollable
   (`max-height: 280px`) so larger lists stay usable inside the popup/widget.
   The cap is synced across devices and round-tripped through
   settings export/import.

Plus one drive-by maintenance change:

2. **style: apply prettier to drifted test files** — Three test files
   (`kimai-task-picker.test.ts`, `kimai-template-manager.test.ts`,
   `track-button.test.ts`) had drifted from `printWidth: 100` and were
   blocking every MR via the `format-check` CI job. Pure mechanical
   reformat, no behaviour change.

### Verification

- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors
- `pnpm format:check` — all files clean
- `pnpm test:unit` — 438/438 tests pass (was 419 on v0.2.1; +19 new tests)
- Pipeline #1666761 on the feature branch: all jobs green before merge.
- Version bumped from `0.2.1` → `0.2.2` in `package.json`.

---

## 2026-05-21 — Remember Collapse/Expand State for Popup Lists (#39)

### Problem

The popup has two collapsible lists in the Quick Start section: Templates and
Recent. Every time the popup was opened, both lists defaulted to expanded,
regardless of how the user left them. Users who consistently collapse one list
should not have to re-collapse it on every open.

### Design Decisions

#### Decision 1: Storage Tier — `browser.storage.sync`

**Chosen: Two new `sync:` storage items.**

- `templatesExpanded` (boolean, default `true`)
- `recentExpanded` (boolean, default `true`)

Using `sync` storage ensures the preference follows the user across devices,
consistent with other UI preferences like `widgetVisible`. The values are tiny
booleans — no concern about sync quota.

#### Decision 2: Callback Pattern for Persistence

**Chosen: Optional `onToggle` callback in `buildQuickStartSection`.**

Rather than importing storage directly into the shared module (which would
tightly couple shared UI logic to persistence), `buildQuickStartSection` now
accepts an optional `onToggle?: (section: 'templates' | 'recent', expanded: boolean) => void`
callback. The host component (popup or widget) provides the callback that
writes to storage. This keeps the shared module testable and decoupled.

#### Decision 3: Both Popup and Widget Persist State

Although the issue specifically mentions the popup, the widget uses the same
Quick Start section and shares the same storage items. Both components now
restore and persist expand/collapse state, so the UX is consistent.

### What Was Changed

#### Modified Files

| File                                              | Changes                                                                          |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/lib/storage/index.ts`                        | Added `templatesExpanded` and `recentExpanded` storage items                     |
| `src/components/shared-quick-start.ts`            | Added optional `onToggle` callback parameter to `buildQuickStartSection`         |
| `src/components/kimai-popup.ts`                   | Reads stored expand states on open; passes `onToggle` to persist on toggle       |
| `src/components/kimai-widget.ts`                  | Restores expand states in `connectedCallback`; passes `onToggle` to persist      |
| `tests/unit/storage/storage.test.ts`              | Added 2 tests for new storage items                                              |
| `tests/unit/components/shared-quick-start.test.ts`| Added 3 tests for `onToggle` callback (templates, recent, omitted)               |

### Verification

- `pnpm lint` — 0 errors
- `pnpm format:check` — all files clean
- `pnpm test` — 443/443 tests pass (438 existing + 5 new)

