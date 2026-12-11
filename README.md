# Kimai Tracker for ClickUp

A Chrome/Brave extension that adds a **Track** button to ClickUp tasks and starts a
[Kimai](https://www.kimai.org/) timer with one click. The task's list decides the
customer, project and activity; the task's tags become Kimai tags.

A fork of [kimai-bp](https://gitlab.lakedrops.com/jurgenhaas/kimai-bp) by Jürgen
Haas, which tracks time from GitHub, GitLab, Jira and Drupal.org. Those keep working
here; this fork adds ClickUp and the one-click start. Not affiliated with ClickUp or
Kimai.

## What it does on a ClickUp task

- **Track** sits next to the task ID, under the title. It turns into **Stop** while
  the timer runs.
- The description is the task name and ID (`{{ issueTitle }} | #{{ issueId }}` gives
  `Fix the checkout | #86c1abcd`, the same as the browser tab's title).
- **Customer, project and activity come from the task's list.** The first task you
  track in a list asks for them; every task in that list after that starts on the
  first click. A task in several lists uses its extra list, so a shared inbox list
  can hold tasks for many clients.
- **Tags:** the task's ClickUp tags that also exist in Kimai are added. Tags are never
  created in Kimai.
- **Alt+click** always opens the dialog, to change what the list uses.

## The toolbar popup

The extension's icon opens a time tracker in the style of Clockify's: the running
timer at the top, where description, project, task, tags and billable can be changed
while it runs, then this week's and last week's entries by day. Each entry can be
edited in place (description, project and task, tags, billable, start and end, date),
continued, duplicated or deleted (click the bin twice). **Load previous week** goes
further back.

## Install

1. Download the zip from the [latest release](../../releases/latest) and unzip it
   in a folder you keep (the browser loads the extension from it).
2. Open `chrome://extensions` (or `brave://extensions`), turn on **Developer mode**,
   click **Load unpacked** and pick the folder.
3. Open the extension's options, enter your Kimai URL and an API token (in Kimai:
   your profile, **API Access**), then **Save** and **Test Connection**.
4. Under **Platform Profiles**, click **Browse Profiles** and install **ClickUp**.

To update, replace the folder's contents with the new release and click reload on
the extension's card.

## Map lists in Kimai (optional)

Without this, the extension remembers what you pick for each list in the browser.
The task's tags that exist in Kimai are filled in either way.
To set it once for everyone, or ahead of the first task:

1. Add a meta field to Kimai projects and activities (through a Kimai plugin, or the
   Custom Fields plugin), make it visible in the API, and fill it with the ClickUp
   list IDs tracked there, comma separated. The list ID is the number after `/li/`
   in a list's URL.
2. Name the field `clickup_lists` and there is nothing else to set. Another name goes in
   the extension's options, under **Tracking**.

A list found on an activity starts on that activity and its project. A list found on
a project uses the activity last used on that project, or the only one it has;
otherwise the dialog opens with the project already chosen. What you pick in the
browser for a list wins over the meta field.

## Options

| Option | What it does |
| --- | --- |
| Start with one click | When customer, project and activity are known, Track starts the timer without the dialog. On by default |
| Kimai meta field | The project/activity field that lists ClickUp list IDs (see above). Empty means `clickup_lists` |
| Description Template | The timesheet description. Use `{{ issueTitle }} \| #{{ issueId }}` for ClickUp's own format |
| Settings Backup | Export and import every setting except the API token |

Open the options page in a tab of its own (`chrome-extension://<id>/options.html`)
to import settings: the embedded options panel blocks the confirmation dialog.

## Development

```
pnpm install
pnpm dev:chrome      # dev build with reload
pnpm build:chrome    # production build in .output/chrome-mv3
pnpm test:unit
pnpm lint && pnpm typecheck
```

A profile is a YAML file in `profiles/` that says how to find items on a site (see
[`profiles/clickup.yaml`](profiles/clickup.yaml)). Besides the upstream selectors,
a selector set can have:

- `contextUrl`: the link that groups the item (the last match wins). Its URL is
  the key for remembered settings and is matched against the Kimai meta field.
- `tags`: elements whose text are the item's tags.

The extension reads profiles from this repository's `profiles/` folder. ClickUp has
no public selectors, so a ClickUp redesign can hide the button until the profile is
updated. Task ID and name come from the element ClickUp keeps for time-tracking
integrations, which changes less often.

## Architecture

```
src/
├── entrypoints/
│   ├── background.ts       # Service worker: API calls, timer state, profile management
│   ├── content.ts          # Content script: profile detection, track buttons, floating widget
│   ├── popup/              # Extension popup: timer controls, task picker
│   └── options/            # Settings page: connection config, profile & pattern management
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

- **Background owns all API calls**: content scripts and popup communicate via typed messages; no direct API calls from page context.
- **Shadow DOM isolation**: all web components use `attachShadow({ mode: 'open' })` with inline `<style>` elements; the floating widget and track dialog are fully isolated from host page styles.
- **Zero `innerHTML`**: all DOM is built with `document.createElement()`, `textContent`, and `appendChild()`. No `innerHTML` assignments anywhere in the build output, ensuring AMO validation compliance.
- **Profile-driven detection**: platform support is defined in downloadable YAML profiles, not hard-coded. New platforms can be supported without a new extension release.
- **URL pattern memory**: customer/project/activity settings are stored per URL prefix and looked up by walking up the URL path hierarchy.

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

> **Note:** The extension was originally built with [Lit](https://lit.dev/) but migrated to vanilla `HTMLElement`-based web components. When WXT bundles with esbuild and `useDefineForClassFields` is enabled, class field initializers are emitted as `Object.defineProperty` calls, which overwrite the property descriptors that Lit's `_$Ev` lifecycle relies on: causing silent failures when custom elements are upgraded in the content script's page context. Vanilla components avoid this entirely and also produce output with zero `innerHTML`, which is required for Mozilla Add-ons (AMO) validation compliance.

## Platform Profiles

Profiles are YAML files that define CSS selectors for detecting trackable items on task/issue management platforms. Each profile specifies:

- **Domains**: hostnames where the platform is deployed (supports subdomains)
- **Selector sets**: one or more contexts (e.g. "detail view", "list view"), each with:
  - `isSupported`: gate selector that determines if the page has trackable items
  - `issueId`: extracts the issue/task identifier
  - `issueTitle`: extracts the issue/task title
  - `itemContainer`: (optional) wraps individual trackable items for multi-item pages
  - `widgetAnchor`: (optional) where to inject the track button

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

## License

GPL-3.0-or-later, like kimai-bp. See [LICENSE](LICENSE).
