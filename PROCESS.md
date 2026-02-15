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
