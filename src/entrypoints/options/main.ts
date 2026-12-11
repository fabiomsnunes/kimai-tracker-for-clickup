/**
 * Settings, in a browser tab: the Kimai connection, the meta field that maps
 * ClickUp lists to projects, and the lists that remember a project.
 */

import { send } from '~/lib/messages';
import type { Lookups } from '~/lib/messages';
import {
  DEFAULT_META_FIELD,
  kimaiApiToken,
  kimaiBaseUrl,
  kimaiMetaField,
  listChoices,
} from '~/lib/storage';
import { THEME, colorOf, esc } from '~/ui/theme';

const STYLES = `
  html, body { margin: 0; background: var(--kt-bg); }
  body.kt { min-height: 100vh; }
  .page { max-width: 680px; margin: 0 auto; padding: 40px 20px 60px; }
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
  table { width: 100%; border-collapse: collapse; }
  td { padding: 9px 4px; border-top: 1px solid var(--kt-line-soft); vertical-align: middle; }
  td.list { color: var(--kt-soft); font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.list a { color: inherit; }
  td.act { text-align: right; width: 1%; white-space: nowrap; }
  .muted { color: var(--kt-muted); }
  kbd { padding: 1px 6px; border: 1px solid var(--kt-line); border-bottom-width: 2px; border-radius: 5px; font: 12px ui-monospace, monospace; }
  ul { margin: 0; padding-left: 18px; color: var(--kt-soft); display: grid; gap: 6px; }
`;

document.body.classList.add('kt');
const app = document.getElementById('app')!;
const style = document.createElement('style');
style.textContent = THEME + STYLES;
document.head.appendChild(style);

const listId = (url: string) => /\/li\/(\d+)/.exec(url)?.[1] ?? url;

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
      <h2>ClickUp lists</h2>
      <p class="lead">Each list starts its tasks on the project picked for it, or on the one Kimai lists it in.</p>
      <div class="fields">
        <label>Kimai meta field with ClickUp list IDs<input class="kt-input" data-f="field" value="${esc(field === DEFAULT_META_FIELD ? '' : field)}" placeholder="${DEFAULT_META_FIELD}">
          <span class="hint">On projects and activities. Empty means ${DEFAULT_META_FIELD}. Saved with the connection.</span></label>
        <div data-lists><span class="muted">Loading remembered lists...</span></div>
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

async function renderLists(fresh: boolean): Promise<void> {
  const box = app.querySelector<HTMLElement>('[data-lists]')!;
  const choices = await listChoices.getValue();
  if (!choices.length) {
    box.innerHTML = '<span class="muted">No list remembers a project yet.</span>';
    return;
  }
  const result = await send({ type: 'Lookups', fresh });
  const lookups: Lookups | null = result.error === undefined ? result.data : null;
  const rows = choices
    .map((c, i) => {
      const project = lookups?.projects.find((p) => p.id === c.settings.projectId);
      const task = lookups?.activities.find((a) => a.id === c.settings.activityId);
      const name = project
        ? `<span class="kt-dot" style="background:${esc(colorOf(project.color))}"></span>${esc(project.name)}${task ? ` / ${esc(task.name)}` : ''} <span class="muted">· ${esc(project.customerName)}</span>`
        : `<span class="muted">Project ${c.settings.projectId}</span>`;
      const tags = c.settings.tags?.length
        ? ` <span class="hint">${esc(c.settings.tags.join(', '))}</span>`
        : '';
      return `<tr><td class="list"><a href="${esc(c.pattern)}" target="_blank" rel="noopener">List ${esc(listId(c.pattern))}</a></td><td>${name}${tags}</td>
        <td class="act"><button class="kt-link danger" data-forget="${i}">Forget</button></td></tr>`;
    })
    .join('');
  box.innerHTML = `<table>${rows}</table>`;
  box.querySelectorAll<HTMLElement>('[data-forget]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const keep = choices.filter((_, i) => i !== Number(btn.dataset['forget']));
      await listChoices.setValue(keep);
      await renderLists(false);
    }),
  );
}

void render();
