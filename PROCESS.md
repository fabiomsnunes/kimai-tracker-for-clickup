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

| Framework | MV3 | Firefox | TS | Content Script UI | Bundler | Maintained |
|---|---|---|---|---|---|---|
| **WXT** | Full | Full | First-class | Shadow Root, Integrated, IFrame | Vite | **Actively** |
| Plasmo | Full | Full | First-class | CSUI (Shadow DOM) | Parcel | Maintenance mode |
| Manual (webextension-polyfill + Vite) | Full | Full | Via @types | Manual | BYO | Stable |
| CRXJS | Partial | Partial | First-class | None | Vite | **Unmaintained** |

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

| Framework | Bundle | Shadow DOM | Reactivity | DX |
|---|---|---|---|---|
| **Lit** | ~5 KB | **Native/default** | Property-based | Tagged templates |
| SolidJS | ~7 KB | Manual (~20 LOC wrapper) | Fine-grained signals | JSX |
| Preact | ~5 KB | Manual | VDOM + optional signals | JSX (React-like) |
| Svelte 5 | ~20 KB | Compiler option | Runes | SFCs |
| Vanilla WC | 0 KB | Native | Manual | Verbose |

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

| Action | Method | Endpoint | Notes |
|---|---|---|---|
| Health check | `GET` | `/api/ping` | Returns `{"message": "pong"}` |
| Version info | `GET` | `/api/version` | Validate compatibility |
| List customers | `GET` | `/api/customers` | `?visible=1&term=search` |
| List projects | `GET` | `/api/projects` | `?customer={id}&visible=1` |
| List activities | `GET` | `/api/activities` | `?project={id}&visible=1` |
| List tags | `GET` | `/api/tags/find` | `?name=prefix` for autocomplete |
| Active timesheets | `GET` | `/api/timesheets/active` | Currently running timers |
| Recent activities | `GET` | `/api/timesheets/recent` | Quick-restart candidates |
| Start timer | `POST` | `/api/timesheets` | Omit `end` field to start running |
| Stop timer | `PATCH` | `/api/timesheets/{id}/stop` | Stops the running timer |
| Restart timer | `PATCH` | `/api/timesheets/{id}/restart` | `?copy=all` to copy metadata |

**Auth:** `Authorization: Bearer <api-token>` header on all requests. HTTPS required.
**DateTime format (input):** `YYYY-MM-DDThh:mm:ss` (no timezone — Kimai uses user's configured timezone).
**Pagination:** `?page=N&size=M` (max 500). Response headers: `X-Total-Count`, `X-Total-Pages`.
