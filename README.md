# Kimai Tracker for ClickUp

A Chrome/Brave extension for tracking time in [Kimai](https://www.kimai.org/) while you work
in ClickUp: a Track button on every task, and a toolbar popup with the running timer and
your recent entries. It follows the browser's light or dark theme.

Not affiliated with ClickUp or Kimai.

## On a ClickUp task

- **Track** sits next to the task ID. It turns into **Stop** while that task's timer runs.
- The description is the task name and ID (`Fix the checkout | #86c1abcd`), the same as the
  browser tab's title.
- **The project comes from the task's list.** The first task you track in a list asks for
  the project; every task in that list after that starts on the first click. A task in
  several lists uses its extra list.
- The task's tags that exist in Kimai are added.
- **Alt+click** always asks, to change the project a list uses.

## The toolbar popup

- At the top, the timer. Type what you are working on, pick a project and tags, and press
  **▶**. While a timer runs, click it to edit it and **■** to stop it. The header shows the
  week's total.
- Below it, this week's and last week's entries by day, with each day's total. **▶** (on
  hover) starts an entry again. Click an entry to edit it: start, end and date, description, project and task,
  tags. **Delete** asks for a second click.
- **Load previous week** goes further back.

## Install

1. Download the zip from the [latest release](../../releases/latest) and unzip it in a
   folder you keep (the browser loads the extension from it).
2. Open `chrome://extensions` (or `brave://extensions`), turn on **Developer mode**, click
   **Load unpacked** and pick the folder.
3. Open the extension's settings (they open in a tab), enter your Kimai URL and an API token
   (in Kimai: your profile, **API access**) and click **Save and test**. The settings also
   list the ClickUp lists that remember a project, to forget one.

To update, replace the folder's contents with the new release and click reload on the
extension's card. Loading it from a different folder installs a second copy, without your
settings.

## Link ClickUp lists to Kimai projects

Each ClickUp list starts its tasks on one Kimai project (or one of its tasks). The links are
kept in Kimai, in a meta field named `clickup_lists` on projects and activities, so every
browser and every teammate uses the same ones. The meta field has to exist in Kimai (through
a Kimai plugin or the Custom Fields plugin) and be visible in the API.

- **From a task:** the first Track in a list that is not linked asks for the project and
  links the list. Alt+click changes it.
- **From the settings:** the "ClickUp lists and Kimai projects" table shows every link. Paste
  a list URL to add one, pick another project to move one, or unlink it.

A list linked to a project starts on the task last used on it, or its only one; a list linked
to a task starts on that task. If Kimai refuses the link (no right to edit projects), the
choice is kept in this browser only and shown as such in the settings.

## Development

```
pnpm install
pnpm dev:chrome      # dev build with reload
pnpm build:chrome    # production build in .output/chrome-mv3
pnpm test:unit
pnpm lint && pnpm typecheck && pnpm format:check
```

```
src/
├── entrypoints/
│   ├── background.ts   # The only place that calls Kimai; running timer, lookups cache
│   ├── content.ts      # ClickUp: the Track button and the project dialog
│   ├── popup/          # Timer, entries by day, edit view
│   └── options/        # Kimai URL, token, meta field
├── lib/                # API, storage, messages, ClickUp reader, list resolution, time helpers
└── ui/                 # Shared theme and the project and tag pickers
```

ClickUp has no public selectors; they live in `src/lib/clickup.ts`. Task ID and name come
from the element ClickUp keeps for time-tracking integrations, which changes less often
than the rest of the page.

## Licence

GPL-3.0. It started as a fork of [kimai-bp](https://gitlab.lakedrops.com/jurgenhaas/kimai-bp)
by Jürgen Haas and was rewritten for ClickUp only.
