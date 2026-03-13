# Kimai Browser Plugin (kimai-bp)

Cross-browser extension for [Kimai](https://www.kimai.org/) time-tracking. Injects widgets into web pages so you can start and stop timesheets without leaving your browser tab.

## Features

- **Start/stop timers** from any web page via the extension popup or inline track buttons
- **Platform profiles** — automatic detection of tasks and issues on supported platforms:
  - GitLab (18.0+)
  - GitHub (2024.1+)
  - Jira (9.0+)
  - Drupal.org (7.0–11.x)
- **Inline track buttons** injected next to detected issues/tasks on supported platforms
- **Cascading task picker** — Customer > Project > Activity dropdowns with data fetched from your Kimai instance
- **Tag autocomplete** — search and add tags from your Kimai instance
- **URL pattern memory** — remembers which customer/project/activity you used for a given URL scope and pre-fills settings on future visits
- **Description templates** — customise how issue descriptions are generated using `{{ variable }}` placeholders (`issueId`, `issueTitle`, `pageUrl`); set a global default or override per URL pattern
- **Profile auto-updates** — installed platform profiles are checked for updates every 6 hours
- **Timer templates** — save named Quick Start presets (customer/project/activity/tags) for one-click timer starts; synced across devices
- **Recent trackings** — automatically remembers your last time entries and shows them in collapsible "Recent" dropdown for quick restart
- **Settings import/export** — back up and transfer all settings (profiles, URL patterns, templates) to a JSON file; API token is excluded for security
- **Debug mode** — YAML profile editor with live validation and color-coded DOM overlays for profile development
- **Cross-browser** — Chrome (Manifest V3) and Firefox (Manifest V3, 145.0+)

## How It Works

When you visit a page on a supported platform (e.g. a GitLab issue, a GitHub issue, a Jira ticket), the content script detects the page and injects compact "Track" buttons next to each issue. Clicking a button opens a dialog to select or confirm customer/project/activity settings and starts a Kimai timer with a description generated from a configurable template (default: `{{ issueId }} {{ issueTitle }}`). URL pattern memory pre-fills the dialog with your last-used settings for that URL scope.

The extension popup provides full timer controls accessible from the toolbar icon on any page: task picker, description field, tag input, start/stop, and Quick Start template buttons.

All Kimai API communication is handled by the background service worker. Content scripts and the popup never call the API directly — they send typed messages to the background, which centralizes authentication and state management.

## Installation

### Firefox (Signed Extension)

Signed `.xpi` packages are published with every release on the [GitLab Releases page](https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/releases). These are signed by Mozilla (AMO, unlisted channel) and install as a permanent extension with automatic updates.

1. Go to the [latest release](https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/releases) on GitLab
2. Download the **"Firefox extension (signed .xpi)"** asset
3. Open the downloaded `.xpi` file in Firefox (or drag it onto a Firefox window)
4. Accept the permissions prompt — the extension is now installed
5. **Updates are automatic** — Firefox periodically checks for new versions and installs them in the background

> **Note:** The extension requires Firefox 145.0 or later.

### Chrome

There is no Chrome Web Store listing yet. Install the extension manually from the release zip:

1. Go to the [latest release](https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/releases) on GitLab
2. Download the **"Chrome extension (zip)"** asset
3. Extract the zip to a permanent location on your computer
4. Open `chrome://extensions` in Chrome
5. Enable **Developer mode** (toggle in the top-right corner)
6. Click **Load unpacked** and select the extracted `chrome-mv3/` folder
7. The extension is now installed — you will need to repeat this process for updates

### From Source

```bash
pnpm install
pnpm build:chrome    # Production build for Chrome
pnpm build:firefox   # Production build for Firefox
```

**Chrome:** Open `chrome://extensions`, enable Developer mode, click "Load unpacked", select `.output/chrome-mv3`.

**Firefox:** Open `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on", select `.output/firefox-mv3/manifest.json`.

### Configuration

1. Click the extension icon and go to **Settings** (or right-click the icon > Options)
2. Enter your **Kimai URL** (e.g. `https://kimai.example.com`)
3. Enter your **API token** (generated in Kimai under Settings > API)
4. Click **Save**, then **Test Connection** to verify

### Installing Platform Profiles

1. Open the extension settings page
2. Scroll to **Platform Profiles**
3. Click **Browse Available** to see profiles from the registry
4. Click **Install** next to the profiles for platforms you use
5. Add custom domains if your instance uses a self-hosted URL (e.g. `gitlab.mycompany.com`)

## Development

```bash
pnpm install          # Install dependencies
pnpm dev              # Dev mode with HMR (Chrome + Firefox in parallel)
pnpm dev:chrome       # Dev mode (Chrome only)
pnpm dev:firefox      # Dev mode (Firefox only)
pnpm build            # Production build (all browsers)
```

### Testing

```bash
pnpm test             # Run all tests
pnpm test:unit        # Unit tests only (Vitest)
pnpm test:e2e         # E2E tests (Playwright)
```

### Linting & Type Checking

```bash
pnpm lint             # ESLint check
pnpm lint:fix         # ESLint auto-fix
pnpm format           # Prettier format
pnpm format:check     # Prettier check
pnpm typecheck        # TypeScript type checking
```

## Architecture

```
src/
├── entrypoints/
│   ├── background.ts       # Service worker — API calls, timer state, profile management
│   ├── content.ts          # Content script — profile detection, track buttons, floating widget
│   ├── popup/              # Extension popup — timer controls, task picker
│   └── options/            # Settings page — connection config, profile & pattern management
├── components/             # Vanilla web components (Shadow DOM)
│   ├── kimai-widget.ts     # Floating overlay (timer + task picker + tags + quick start)
│   ├── kimai-popup.ts      # Popup UI
│   ├── kimai-timer.ts      # Live elapsed-time display with start/stop
│   ├── kimai-task-picker.ts        # Customer > Project > Activity dropdowns
│   ├── kimai-tag-input.ts          # Tag autocomplete input
│   ├── kimai-options.ts            # Settings form
│   ├── kimai-description-template.ts  # Description template editor
│   ├── kimai-profile-manager.ts    # Profile browse/install/update UI
│   ├── kimai-pattern-manager.ts    # URL pattern management UI
│   ├── kimai-template-manager.ts   # Timer template CRUD UI
│   ├── kimai-settings-io.ts        # Settings import/export UI
│   └── kimai-debug-profile-editor.ts  # YAML profile editor with live validation
├── lib/
│   ├── api/                # Typed Kimai REST API client
│   ├── storage/            # Cross-context state (WXT storage), export/import validation
│   ├── messages.ts         # Typed message protocol (background <-> content/popup)
│   ├── profiles/           # Profile parsing, matching, and management
│   ├── patterns/           # URL pattern matching and storage
│   ├── templates/          # Description template rendering ({{ variable }} interpolation)
│   └── context/            # Page context analysis (stub)
└── assets/                 # Icons
```

### Key Design Principles

- **Background owns all API calls** — content scripts and popup communicate via typed messages; no direct API calls from page context.
- **Shadow DOM isolation** — all web components use `attachShadow({ mode: 'open' })` with inline `<style>` elements; the floating widget and track dialog are fully isolated from host page styles.
- **Zero `innerHTML`** — all DOM is built with `document.createElement()`, `textContent`, and `appendChild()`. No `innerHTML` assignments anywhere in the build output, ensuring AMO validation compliance.
- **Profile-driven detection** — platform support is defined in downloadable YAML profiles, not hard-coded. New platforms can be supported without a new extension release.
- **URL pattern memory** — customer/project/activity settings are stored per URL prefix and looked up by walking up the URL path hierarchy.

## Tech Stack

| Layer               | Technology                                          |
| ------------------- | --------------------------------------------------- |
| Extension framework | [WXT](https://wxt.dev/) (Vite-based, Manifest V3)   |
| UI components       | Vanilla web components (`HTMLElement` + Shadow DOM) |
| Language            | TypeScript (strict mode)                            |
| Package manager     | pnpm                                                |
| Testing             | Vitest + Playwright                                 |
| Linting             | ESLint + Prettier                                   |
| State               | [@wxt-dev/storage](https://wxt.dev/storage)         |

> **Note:** The extension was originally built with [Lit](https://lit.dev/) but migrated to vanilla `HTMLElement`-based web components. When WXT bundles with esbuild and `useDefineForClassFields` is enabled, class field initializers are emitted as `Object.defineProperty` calls, which overwrite the property descriptors that Lit's `_$Ev` lifecycle relies on — causing silent failures when custom elements are upgraded in the content script's page context. Vanilla components avoid this entirely and also produce output with zero `innerHTML`, which is required for Mozilla Add-ons (AMO) validation compliance.

## Platform Profiles

Profiles are YAML files that define CSS selectors for detecting trackable items on task/issue management platforms. Each profile specifies:

- **Domains** — hostnames where the platform is deployed (supports subdomains)
- **Selector sets** — one or more contexts (e.g. "detail view", "list view"), each with:
  - `isSupported` — gate selector that determines if the page has trackable items
  - `issueId` — extracts the issue/task identifier
  - `issueTitle` — extracts the issue/task title
  - `itemContainer` — (optional) wraps individual trackable items for multi-item pages
  - `widgetAnchor` — (optional) where to inject the track button

Profiles support multi-version platforms via multiple selector sets with different gate selectors. The matcher tries each context in order and uses the first one whose gate matches.

### Writing a Profile

Enable **Debug Mode** in the extension settings to access the profile editor. Write YAML, set a target domain, and navigate to a page on that domain. Matched elements are highlighted with color-coded overlays:

| Color  | Selector             |
| ------ | -------------------- |
| Green  | `isSupported` (gate) |
| Blue   | `issueId`            |
| Purple | `issueTitle`         |
| Amber  | `itemContainer`      |
| Red    | `widgetAnchor`       |

## Release Process

```bash
# 1. Bump version in package.json
# 2. Commit and push
git add package.json
git commit -m "chore: bump version to X.Y.Z"
git push
```

The CI/CD pipeline handles everything automatically:

1. **Auto-tag** — detects the version change in `package.json` and creates a `vX.Y.Z` git tag
2. **Build & package** — builds both Chrome and Firefox extensions, creates distributable `.zip` files
3. **Sign (Firefox)** — signs the Firefox extension via AMO (unlisted channel), producing a `.xpi` file
4. **Release** — creates a GitLab release with download links for the signed `.xpi`, Chrome zip, and Firefox unsigned zip
5. **Update manifest** — uploads the signed `.xpi` to the GitLab Package Registry and updates `updates.json` on `main`, so existing Firefox installations receive the update automatically

Chrome Web Store publishing is not yet configured.

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE) or later.
