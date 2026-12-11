/**
 * Settings: the Kimai URL, the API token and the meta field that maps ClickUp
 * lists to projects, with a connection test.
 */

import { send } from '~/lib/messages';
import {
  DEFAULT_META_FIELD,
  kimaiApiToken,
  kimaiBaseUrl,
  kimaiMetaField,
  listChoices,
} from '~/lib/storage';
import { THEME, esc } from '~/ui/theme';

const STYLES = `
  .page { max-width: 520px; margin: 32px auto; padding: 0 16px; }
  h1 { margin: 0 0 18px; font-size: 22px; font-weight: 500; color: var(--kt-blue); }
  .card { display: grid; gap: 14px; padding: 18px; background: #fff; border: 1px solid var(--kt-line); }
  label { display: grid; gap: 5px; font-weight: 500; }
  .hint { color: var(--kt-muted); font-size: 12px; font-weight: 400; }
  .row { display: flex; align-items: center; gap: 12px; }
  .status { font-size: 13px; }
  .status.ok { color: #2e7d32; }
  .status.bad { color: var(--kt-red); }
`;

const app = document.getElementById('app')!;
const style = document.createElement('style');
style.textContent = THEME + STYLES;
document.head.appendChild(style);

async function render(): Promise<void> {
  const [url, token, field, choices] = await Promise.all([
    kimaiBaseUrl.getValue(),
    kimaiApiToken.getValue(),
    kimaiMetaField.getValue(),
    listChoices.getValue(),
  ]);
  app.innerHTML = `<div class="page"><h1>Kimai Tracker</h1><div class="card">
    <label>Kimai URL<input class="kt-input" data-f="url" value="${esc(url)}" placeholder="https://kimai.example.com"></label>
    <label>API token<input class="kt-input" data-f="token" type="password" value="${esc(token)}" placeholder="From your Kimai profile, API access">
      <span class="hint">Stays in this browser and is only sent to your Kimai.</span></label>
    <label>ClickUp lists meta field<input class="kt-input" data-f="field" value="${esc(field === DEFAULT_META_FIELD ? '' : field)}" placeholder="${DEFAULT_META_FIELD}">
      <span class="hint">The Kimai project/activity field that lists the ClickUp list IDs tracked there. Empty means ${DEFAULT_META_FIELD}.</span></label>
    <div class="row"><button class="kt-btn" data-save>Save</button><span class="status" data-status></span></div>
    <div class="row"><span class="hint">${choices.length} ClickUp ${choices.length === 1 ? 'list remembers' : 'lists remember'} the project picked for it.</span>
      ${choices.length ? '<button class="kt-link danger" data-forget>Forget them</button>' : ''}</div>
  </div></div>`;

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
  });
  app.querySelector('[data-forget]')?.addEventListener('click', async () => {
    await listChoices.setValue([]);
    await render();
  });
}

void render();
