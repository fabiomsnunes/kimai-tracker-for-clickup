/**
 * Settings, in a browser tab: the Kimai connection, the meta field that maps
 * ClickUp lists to projects, and the lists that remember a project.
 */

import { send } from '~/lib/messages';
import { listIdOf } from '~/lib/resolve';
import type { ListLink } from '~/lib/resolve';
import {
  DEFAULT_META_FIELD,
  kimaiApiToken,
  kimaiBaseUrl,
  kimaiMetaField,
  listChoices,
} from '~/lib/storage';
import { projectPicker } from '~/ui/pickers';
import type { ProjectChoice } from '~/ui/pickers';
import { ICONS, THEME, esc } from '~/ui/theme';

const STYLES = `
  html, body { margin: 0; background: var(--kt-bg); }
  body.kt { min-height: 100vh; }
  .page { max-width: 760px; margin: 0 auto; padding: 40px 20px 60px; }
  .top { display: flex; align-items: center; gap: 12px; margin-bottom: 28px; }
  .top img { width: 36px; height: 36px; }
  h1 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -.02em; }
  .top p { margin: 2px 0 0; color: var(--kt-muted); }
  section { margin-bottom: 22px; padding: 20px 22px; background: var(--kt-card); border: 1px solid var(--kt-line); border-radius: 14px; }
  h2 { margin: 0 0 4px; font-size: 15px; font-weight: 650; }
  .lead { margin: 0 0 16px; color: var(--kt-soft); }
  .fields { display: grid; gap: 14px; }
  label { display: grid; gap: 6px; font-weight: 600; font-size: 13px; }
  .hint { color: var(--kt-muted); font-size: 12px; font-weight: 400; }
  .row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .status { font-size: 13px; display: inline-flex; align-items: center; gap: 6px; }
  .status::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--kt-muted); }
  .status:empty::before { display: none; }
  .status.ok { color: var(--kt-accent); } .status.ok::before { background: var(--kt-accent); }
  .status.bad { color: var(--kt-stop); } .status.bad::before { background: var(--kt-stop); }
  .add { display: grid; grid-template-columns: 1fr 1.4fr auto; gap: 8px; align-items: start; }
  .tools { display: flex; align-items: center; gap: 10px; margin: 18px 0 8px; }
  .tools .kt-input { max-width: 260px; padding: 6px 10px; }
  .tools .count { color: var(--kt-muted); font-size: 12px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; padding: 6px 4px; color: var(--kt-muted); font-size: 11px; font-weight: 600; }
  td { padding: 6px 4px; border-top: 1px solid var(--kt-line-soft); vertical-align: middle; }
  td.list { color: var(--kt-soft); font-variant-numeric: tabular-nums; white-space: nowrap; width: 1%; padding-right: 14px; }
  td.list a { color: inherit; }
  td.list .local { margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: var(--kt-hover); color: var(--kt-muted); font-size: 11px; }
  td .kt-field { min-height: 34px; padding: 5px 10px; border-color: transparent; background: none; }
  td .kt-field:hover { border-color: var(--kt-line); }
  td.act { text-align: right; width: 1%; white-space: nowrap; }
  .icon-btn { display: inline-grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 8px; background: none; color: var(--kt-muted); cursor: pointer; }
  .icon-btn:hover { background: var(--kt-stop-soft); color: var(--kt-stop); }
  .note { margin-top: 10px; font-size: 13px; }
  .note.bad { color: var(--kt-stop); }
  .note.ok { color: var(--kt-accent); }
  .muted { color: var(--kt-muted); }
  kbd { padding: 1px 6px; border: 1px solid var(--kt-line); border-bottom-width: 2px; border-radius: 5px; font: 12px ui-monospace, monospace; }
  ul { margin: 0; padding-left: 18px; color: var(--kt-soft); display: grid; gap: 6px; }
`;

document.body.classList.add('kt');
const app = document.getElementById('app')!;
const style = document.createElement('style');
style.textContent = THEME + STYLES;
document.head.appendChild(style);

async function render(): Promise<void> {
  const [url, token, field] = await Promise.all([
    kimaiBaseUrl.getValue(),
    kimaiApiToken.getValue(),
    kimaiMetaField.getValue(),
  ]);
  app.innerHTML = `<div class="page">
    <div class="top"><img class="kt-logo" src="/icon-128.png" alt=""><div><h1>Kimai Tracker</h1><p>Settings for this browser</p></div></div>

    <section>
      <h2>Kimai connection</h2>
      <p class="lead">Your Kimai address and a personal API token.</p>
      <div class="fields">
        <label>Kimai URL<input class="kt-input" data-f="url" value="${esc(url)}" placeholder="https://kimai.example.com"></label>
        <label>API token<input class="kt-input" data-f="token" type="password" value="${esc(token)}" placeholder="In Kimai: your profile, API access" autocomplete="off">
          <span class="hint">Stays in this browser and is only sent to your Kimai.</span></label>
        <div class="row"><button class="kt-btn" data-save>Save and test</button><span class="status" data-status></span></div>
      </div>
    </section>

    <section>
      <h2>ClickUp lists and Kimai projects</h2>
      <p class="lead">Tasks in a linked list start on its project with one click. The links are kept in Kimai, so every browser uses them.</p>
      <div data-lists><span class="muted">Loading...</span></div>
    </section>

    <section>
      <h2>Advanced</h2>
      <div class="fields">
        <label>Kimai meta field with ClickUp list IDs<input class="kt-input" data-f="field" value="${esc(field === DEFAULT_META_FIELD ? '' : field)}" placeholder="${DEFAULT_META_FIELD}">
          <span class="hint">On projects and tasks (activities). Empty means ${DEFAULT_META_FIELD}. Saved with the connection.</span></label>
      </div>
    </section>

    <section>
      <h2>Shortcuts</h2>
      <ul>
        <li><b>Track</b> on a ClickUp task starts it; on a running task it stops it.</li>
        <li><kbd>Alt</kbd> + click on Track always asks for the project, to change the one a list uses.</li>
        <li>In the toolbar popup, click an entry to edit it, and <b>&#9654;</b> to start it again.</li>
      </ul>
    </section>
  </div>`;

  const value = (name: string) =>
    app.querySelector<HTMLInputElement>(`[data-f="${name}"]`)!.value.trim();
  const status = app.querySelector<HTMLElement>('[data-status]')!;
  app.querySelector('[data-save]')!.addEventListener('click', async () => {
    await kimaiBaseUrl.setValue(value('url').replace(/\/+$/, ''));
    await kimaiApiToken.setValue(value('token'));
    await kimaiMetaField.setValue(value('field') || DEFAULT_META_FIELD);
    status.className = 'status';
    status.textContent = 'Checking...';
    const result = await send({ type: 'TestConnection' });
    status.className = `status ${result.error === undefined ? 'ok' : 'bad'}`;
    status.textContent =
      result.error === undefined ? 'Saved and connected' : `Saved, but: ${result.error}`;
    if (result.error === undefined) await renderLists(true);
  });
  await renderLists(false);
}

interface Row extends ListLink {
  /** Only in this browser: picked on a task before links lived in Kimai, or Kimai refused it. */
  local: boolean;
  url: string | null;
}

const listState = { filter: '', note: '', bad: false };

async function renderLists(fresh: boolean): Promise<void> {
  const box = app.querySelector<HTMLElement>('[data-lists]')!;
  const result = await send({ type: 'Lookups', fresh });
  if (result.error !== undefined) {
    box.innerHTML = `<span class="muted">Connect to Kimai to see the lists. (${esc(result.error)})</span>`;
    return;
  }
  const lookups = result.data;
  const choices = await listChoices.getValue();
  const team = choices.map((c) => /app\.clickup\.com\/(\d+)\//.exec(c.pattern)?.[1]).find(Boolean);
  const urlOf = (listId: string) =>
    team ? `https://app.clickup.com/${team}/v/li/${listId}` : null;
  const rows: Row[] = lookups.lists.map((l) => ({ ...l, local: false, url: urlOf(l.listId) }));
  for (const c of choices) {
    const listId = listIdOf(c.pattern);
    if (!listId || rows.some((r) => r.listId === listId)) continue;
    rows.push({ listId, ...c.settings, local: true, url: c.pattern });
  }
  const label = (r: Row) => {
    const p = lookups.projects.find((x) => x.id === r.projectId);
    return `${p?.customerName ?? ''} ${p?.name ?? ''} ${r.listId}`.toLowerCase();
  };
  rows.sort((x, y) => label(x).localeCompare(label(y)));

  box.innerHTML = `<div class="add">
      <input class="kt-input" data-new-list placeholder="ClickUp list URL or ID">
      <div data-new-project></div>
      <button class="kt-btn" data-add>Link</button>
    </div>
    <div class="tools"><input class="kt-input" data-filter placeholder="Filter by client, project or ID" value="${esc(listState.filter)}">
      <span class="count" data-count></span></div>
    <table><thead><tr><th>List</th><th>Project / task</th><th></th></tr></thead><tbody>
    ${rows
      .map(
        (r, i) => `<tr data-row="${i}" data-label="${esc(label(r))}">
        <td class="list">${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.listId)}</a>` : esc(r.listId)}${r.local ? '<span class="local" title="Only in this browser: pick its project to save it in Kimai">this browser</span>' : ''}</td>
        <td data-picker></td>
        <td class="act"><button class="icon-btn" data-unlink="${i}" title="Unlink" aria-label="Unlink">${ICONS.trash}</button></td></tr>`,
      )
      .join('')}
    </tbody></table>
    ${listState.note ? `<div class="note ${listState.bad ? 'bad' : 'ok'}">${esc(listState.note)}</div>` : ''}`;

  const run = async (action: () => Promise<{ error?: string }>, done: string) => {
    const outcome = await action();
    listState.bad = outcome.error !== undefined;
    listState.note = outcome.error ?? done;
    await renderLists(false);
  };
  const link = (listId: string, choice: ProjectChoice) =>
    send({ type: 'LinkList', listId, projectId: choice.projectId, activityId: choice.activityId });

  let newChoice: ProjectChoice | null = null;
  box
    .querySelector('[data-new-project]')!
    .append(projectPicker(lookups, null, (choice) => (newChoice = choice)).el);
  box.querySelector('[data-add]')!.addEventListener('click', () => {
    const listId = listIdOf(box.querySelector<HTMLInputElement>('[data-new-list]')!.value);
    if (!listId) {
      listState.bad = true;
      listState.note = 'Paste a ClickUp list URL (with /li/ in it) or the list ID.';
      return void renderLists(false);
    }
    if (!newChoice) return;
    void run(() => link(listId, newChoice!), `List ${listId} linked.`);
  });

  box.querySelectorAll<HTMLElement>('[data-row]').forEach((tr) => {
    const row = rows[Number(tr.dataset['row'])]!;
    // A list linked to the whole project shows the project alone (no task has ID -1).
    const current: ProjectChoice = { projectId: row.projectId, activityId: row.activityId ?? -1 };
    const picker = projectPicker(lookups, current, (choice) => {
      void run(() => link(row.listId, choice), `List ${row.listId} now starts on the new project.`);
    });
    tr.querySelector('[data-picker]')!.append(picker.el);
  });
  box.querySelectorAll<HTMLElement>('[data-unlink]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const row = rows[Number(btn.dataset['unlink'])]!;
      if (row.local) {
        void listChoices
          .setValue(choices.filter((c) => listIdOf(c.pattern) !== row.listId))
          .then(() => run(async () => ({}), `List ${row.listId} forgotten.`));
      } else {
        void run(
          () => send({ type: 'UnlinkList', listId: row.listId }),
          `List ${row.listId} unlinked.`,
        );
      }
    }),
  );

  const filter = box.querySelector<HTMLInputElement>('[data-filter]')!;
  const count = box.querySelector<HTMLElement>('[data-count]')!;
  const applyFilter = () => {
    listState.filter = filter.value;
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    box.querySelectorAll<HTMLElement>('[data-row]').forEach((tr) => {
      const visible = !q || q.split(/\s+/).every((w) => tr.dataset['label']!.includes(w));
      tr.hidden = !visible;
      if (visible) shown++;
    });
    count.textContent = `${shown} of ${rows.length} lists`;
  };
  filter.addEventListener('input', applyFilter);
  applyFilter();
}

void render();
