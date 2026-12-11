/**
 * Toolbar popup, after Clockify's extension. The list view shows the timer
 * (start one, or the running one: click it to edit, click the clock to stop)
 * and the entries by day; a click on an entry opens the edit view.
 */

import { api, send } from '~/lib/messages';
import type { Lookups } from '~/lib/messages';
import { kimaiBaseUrl } from '~/lib/storage';
import {
  addDays,
  dayTitle,
  editedTimes,
  entrySeconds,
  groupByDay,
  hm,
  hms,
  localStamp,
  ymd,
} from '~/lib/tracker';
import type { TrackerEntry } from '~/lib/tracker';
import { projectPicker, tagPicker } from '~/ui/pickers';
import type { ProjectChoice } from '~/ui/pickers';
import { ICONS, THEME, colorOf, esc } from '~/ui/theme';

const STYLES = `
  .kt { background: var(--kt-bg); min-height: 120px; }
  .head { display: flex; align-items: center; gap: 4px; padding: 10px 14px; background: #fff; border-bottom: 1px dashed var(--kt-line); }
  .logo { flex: 1; font-size: 19px; font-weight: 500; color: var(--kt-blue); letter-spacing: -.01em; }
  .icon { width: 32px; height: 32px; border: 0; border-radius: 50%; background: none; color: #78909c; cursor: pointer; font-size: 17px; display: grid; place-items: center; }
  .icon:hover { background: var(--kt-bg); color: var(--kt-text); }
  .timer { margin: 14px; background: #fff; border: 1px solid var(--kt-line); }
  .timer-row { display: flex; align-items: stretch; }
  .timer-row .kt-input { border: 0; padding: 14px 12px; }
  .timer-row .kt-btn { margin: 6px; }
  .timer-extra { display: flex; gap: 8px; padding: 0 6px 6px; }
  .timer-extra .kt-picker:first-child { flex: 1.6; }
  .timer-extra .kt-picker:last-child { flex: 1; }
  .timer-extra .kt-field { min-height: 34px; padding: 5px 10px; font-size: 13px; border-color: var(--kt-line-soft); }
  .running-desc { flex: 1; min-width: 0; padding: 10px 12px; cursor: pointer; }
  .running-desc .text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .running-desc .proj { font-size: 12px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .clock { margin: 6px; padding: 0 16px; border: 0; border-radius: 2px; background: var(--kt-red); color: #fff; font-size: 17px; font-variant-numeric: tabular-nums; cursor: pointer; min-width: 112px; }
  .clock:hover { filter: brightness(.93); }
  .error { margin: 0 14px 10px; padding: 8px 12px; background: #fdecea; color: #b71c1c; border-radius: 2px; font-size: 13px; }
  .days { padding: 0 14px 14px; border-top: 1px dashed var(--kt-line); padding-top: 14px; }
  .day { background: #fff; border: 1px solid var(--kt-line); margin-bottom: 12px; }
  .day-head { display: flex; justify-content: space-between; align-items: baseline; padding: 10px 14px; background: #e4eaee; color: #555; font-size: 13px; }
  .day-head b { color: var(--kt-text); font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; }
  .entry { display: flex; align-items: center; gap: 8px; padding: 10px 6px 10px 14px; border-top: 1px solid var(--kt-line-soft); cursor: pointer; }
  .entry:hover { background: #f7fafb; }
  .entry-main { flex: 1; min-width: 0; }
  .entry-desc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .entry-desc.none { color: var(--kt-muted); }
  .entry-proj { font-size: 12px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .entry-proj .client { color: var(--kt-muted); }
  .entry-dur { color: #666; font-size: 13px; font-variant-numeric: tabular-nums; }
  .entry.is-running .entry-dur { color: var(--kt-red); }
  .play { width: 34px; height: 34px; border: 0; border-radius: 50%; background: none; color: #90a4ae; cursor: pointer; display: grid; place-items: center; }
  .play:hover { background: var(--kt-bg); color: var(--kt-blue); }
  .more { display: block; margin: 0 auto; }
  .empty, .loading { padding: 28px 14px; text-align: center; color: var(--kt-muted); }

  /* Edit view */
  .edit { padding: 14px; display: grid; gap: 12px; }
  .times { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: #fff; border: 1px solid var(--kt-line); }
  .times-fields { flex: 1; display: grid; gap: 6px; }
  .times label { display: flex; align-items: center; gap: 8px; color: var(--kt-muted); font-size: 13px; }
  .times label span { width: 38px; }
  .times input { border: 1px solid transparent; border-radius: 2px; padding: 3px 4px; background: none; color: var(--kt-text); font: inherit; }
  .times input:hover, .times input:focus { border-color: var(--kt-line); outline: none; }
  .times .dur { font-size: 22px; font-variant-numeric: tabular-nums; padding-left: 12px; border-left: 1px dashed var(--kt-line); }
  textarea.kt-input { resize: none; height: 76px; }
  .actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .actions .right { display: flex; align-items: center; gap: 8px; }
`;

const app = document.getElementById('app')!;
const style = document.createElement('style');
style.textContent = THEME + STYLES;
document.head.appendChild(style);

const state = {
  lookups: null as Lookups | null,
  entries: [] as TrackerEntry[],
  from: addDays(mondayOf(new Date()), -7),
  draft: { description: '', project: null as ProjectChoice | null, tags: [] as string[] },
  error: '',
  tick: 0 as ReturnType<typeof setInterval> | 0,
};

function mondayOf(d: Date): Date {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

const running = () => state.entries.find((e) => e.end === null) ?? null;

async function loadEntries(): Promise<void> {
  state.entries = await api<TrackerEntry[]>('GET', '/timesheets', {
    full: 'true',
    begin: `${ymd(state.from)}T00:00:00`,
    end: `${ymd(addDays(new Date(), 1))}T00:00:00`,
    size: 500,
    orderBy: 'begin',
    order: 'DESC',
  });
}

/** Run a change against Kimai, keep its message if refused, and show the stored state again. */
async function change(action: () => Promise<unknown>): Promise<void> {
  state.error = '';
  try {
    await action();
  } catch (err: unknown) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  try {
    await loadEntries();
  } catch (err: unknown) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  renderList();
}

function header(extra = ''): string {
  return `<div class="head"><span class="logo">Kimai</span>${extra}
    <button class="icon" data-act="kimai" title="Open Kimai">${ICONS.external}</button>
    <button class="icon" data-act="settings" title="Settings">${ICONS.settings}</button></div>`;
}

function bindHeader(): void {
  app.querySelector('[data-act="settings"]')?.addEventListener('click', () => {
    void browser.runtime.openOptionsPage();
  });
  app.querySelector('[data-act="kimai"]')?.addEventListener('click', () => {
    void kimaiBaseUrl.getValue().then((url) => {
      if (url) void browser.tabs.create({ url: `${url.replace(/\/+$/, '')}/` });
    });
  });
}

function projectLine(e: TrackerEntry): string {
  const color = esc(colorOf(e.project.color));
  const task = e.activity.project !== null ? ` - ${esc(e.activity.name)}` : '';
  return `<span class="kt-dot" style="background:${color}"></span><span style="color:${color}">${esc(e.project.name)}</span>${task}<span class="client"> - ${esc(e.project.customer.name)}</span>`;
}

// ------------------------------------------------------------------ list view

function renderList(): void {
  clearInterval(state.tick);
  const active = running();
  const days = groupByDay(state.entries);

  const timer = active
    ? `<div class="timer"><div class="timer-row">
        <div class="running-desc" data-edit="${active.id}" title="Edit">
          <div class="text">${active.description ? esc(active.description) : '<span class="kt-placeholder">(no description)</span>'}</div>
          <div class="proj entry-proj">${projectLine(active)}</div>
        </div>
        <button class="clock" data-act="stop" title="Stop">${hms(entrySeconds(active))}</button>
      </div></div>`
    : `<div class="timer"><div class="timer-row">
        <input class="kt-input" data-draft="description" placeholder="What are you working on?" value="${esc(state.draft.description)}" autocomplete="off">
        <button class="kt-btn" data-act="start">Start</button>
      </div><div class="timer-extra" data-extra></div></div>`;

  const list = days.length
    ? days
        .map(
          (
            d,
          ) => `<div class="day"><div class="day-head"><span>${esc(dayTitle(d.day))}</span><span>Total: <b data-day-total="${d.day}">${hms(d.total)}</b></span></div>
          ${d.entries
            .map(
              (e) => `<div class="entry${e.end === null ? ' is-running' : ''}" data-edit="${e.id}">
                <div class="entry-main">
                  <div class="entry-desc${e.description ? '' : ' none'}">${e.description ? esc(e.description) : '(no description)'}</div>
                  <div class="entry-proj">${projectLine(e)}</div>
                </div>
                <span class="entry-dur" data-dur="${e.id}">${hms(entrySeconds(e))}</span>
                ${e.end === null ? '' : `<button class="play" data-continue="${e.id}" title="Start this again">${ICONS.play}</button>`}
              </div>`,
            )
            .join('')}</div>`,
        )
        .join('')
    : '<div class="empty">No time tracked these two weeks</div>';

  app.innerHTML = `${header()}${timer}${state.error ? `<div class="error">${esc(state.error)}</div>` : ''}
    <div class="days">${list}<button class="kt-link more" data-act="more">Load previous week</button></div>`;
  bindHeader();

  if (active) {
    state.tick = setInterval(() => {
      const seconds = hms(entrySeconds(active));
      app.querySelector('.clock')!.textContent = seconds;
      const row = app.querySelector(`[data-dur="${active.id}"]`);
      if (row) row.textContent = seconds;
      const today = groupByDay(state.entries).find((d) => d.entries.includes(active));
      const total = today && app.querySelector(`[data-day-total="${today.day}"]`);
      if (total) total.textContent = hms(today.total);
    }, 1000);
  } else if (state.lookups) {
    const extra = app.querySelector('[data-extra]')!;
    const project = projectPicker(state.lookups, state.draft.project, (choice) => {
      state.draft.project = choice;
    });
    const tags = tagPicker(state.lookups, state.draft.tags, (value) => {
      state.draft.tags = value;
    });
    extra.append(project.el, tags.el);
    const input = app.querySelector<HTMLInputElement>('[data-draft="description"]')!;
    input.addEventListener('input', () => (state.draft.description = input.value));
    input.addEventListener('keydown', (ev) => ev.key === 'Enter' && start(project.open));
    app.querySelector('[data-act="start"]')!.addEventListener('click', () => start(project.open));
    input.focus();
  }

  app.querySelector('[data-act="stop"]')?.addEventListener('click', () => {
    const entry = running();
    if (entry) void change(() => api('PATCH', `/timesheets/${entry.id}/stop`));
  });
  app.querySelector('[data-act="more"]')!.addEventListener('click', () => {
    state.from = addDays(state.from, -7);
    void change(() => Promise.resolve());
  });
  app.querySelectorAll<HTMLElement>('[data-edit]').forEach((row) =>
    row.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('[data-continue]')) return;
      const entry = state.entries.find((e) => e.id === Number(row.dataset['edit']));
      if (entry) renderEdit(entry);
    }),
  );
  app.querySelectorAll<HTMLElement>('[data-continue]').forEach((btn) =>
    btn.addEventListener('click', () =>
      change(() =>
        api('PATCH', `/timesheets/${btn.dataset['continue']}/restart`, undefined, {
          copy: 'all',
        }),
      ),
    ),
  );
}

function start(openProject: () => void): void {
  const { description, project, tags } = state.draft;
  if (!project) {
    openProject();
    return;
  }
  void change(async () => {
    await api('POST', '/timesheets', undefined, {
      begin: localStamp(new Date()),
      project: project.projectId,
      activity: project.activityId,
      description,
      tags: tags.join(','),
    });
    state.draft = { description: '', project: null, tags: [] };
  });
}

// ------------------------------------------------------------------ edit view

function renderEdit(entry: TrackerEntry): void {
  clearInterval(state.tick);
  if (!state.lookups) return;
  const isRunning = entry.end === null;
  const begin = new Date(entry.begin);
  const end = entry.end ? new Date(entry.end) : null;
  const edited = {
    description: entry.description ?? '',
    project: { projectId: entry.project.id, activityId: entry.activity.id } as ProjectChoice,
    tags: [...entry.tags],
  };

  app.innerHTML = `${header('<button class="kt-link" data-act="back">&#8249; Back</button>')}
    <div class="edit">
      <div class="times">
        <div class="times-fields">
          <label><span>Start</span><input type="time" data-t="begin" value="${hm(begin)}"><input type="date" data-t="date" value="${ymd(begin)}"></label>
          ${isRunning ? '' : `<label><span>End</span><input type="time" data-t="end" value="${end ? hm(end) : ''}"></label>`}
        </div>
        <span class="dur" data-dur>${hms(entrySeconds(entry))}</span>
      </div>
      <textarea class="kt-input" data-f="description" placeholder="Description">${esc(edited.description)}</textarea>
      <div data-f="project"></div>
      <div data-f="tags"></div>
      ${state.error ? `<div class="error" style="margin:0">${esc(state.error)}</div>` : ''}
      <div class="actions">
        <button class="kt-link danger" data-act="delete">Delete</button>
        <div class="right"><button class="kt-link" data-act="back">Cancel</button><button class="kt-btn" data-act="done">Done</button></div>
      </div>
    </div>`;
  bindHeader();

  app
    .querySelector('[data-f="project"]')!
    .append(projectPicker(state.lookups, edited.project, (choice) => (edited.project = choice)).el);
  app
    .querySelector('[data-f="tags"]')!
    .append(tagPicker(state.lookups, edited.tags, (tags) => (edited.tags = tags)).el);
  const textarea = app.querySelector<HTMLTextAreaElement>('[data-f="description"]')!;
  textarea.addEventListener('input', () => (edited.description = textarea.value));
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);

  const timeValue = (name: string) =>
    app.querySelector<HTMLInputElement>(`[data-t="${name}"]`)?.value ?? null;
  const showDuration = () => {
    const times = editedTimes(
      timeValue('date')!,
      timeValue('begin')!,
      isRunning ? null : timeValue('end'),
    );
    const seconds = times.end
      ? (new Date(times.end).getTime() - new Date(times.begin).getTime()) / 1000
      : (Date.now() - new Date(times.begin).getTime()) / 1000;
    app.querySelector('[data-dur]')!.textContent = hms(seconds);
  };
  app
    .querySelectorAll('[data-t]')
    .forEach((input) => input.addEventListener('input', showDuration));
  if (isRunning) state.tick = setInterval(showDuration, 1000);

  app.querySelectorAll('[data-act="back"]').forEach((b) =>
    b.addEventListener('click', () => {
      state.error = '';
      renderList();
    }),
  );
  // The boxes show minutes only: send the times only when one was changed, so the seconds stay.
  const timeFields = () => ['date', 'begin', 'end'].map((field) => timeValue(field)).join();
  const timesShown = timeFields();
  app.querySelector('[data-act="done"]')!.addEventListener('click', () => {
    const times =
      timeFields() === timesShown
        ? {}
        : editedTimes(timeValue('date')!, timeValue('begin')!, isRunning ? null : timeValue('end'));
    void change(() =>
      api('PATCH', `/timesheets/${entry.id}`, undefined, {
        ...times,
        description: edited.description,
        project: edited.project.projectId,
        activity: edited.project.activityId,
        tags: edited.tags.join(','),
      }),
    ).then(() => {
      if (state.error) renderEdit(state.entries.find((e) => e.id === entry.id) ?? entry);
    });
  });
  const del = app.querySelector<HTMLButtonElement>('[data-act="delete"]')!;
  del.addEventListener('click', () => {
    // A second click confirms: no dialog in a popup.
    if (!del.dataset['armed']) {
      del.dataset['armed'] = '1';
      del.textContent = 'Click again to delete';
      return;
    }
    void change(() => api('DELETE', `/timesheets/${entry.id}`));
  });
}

// ------------------------------------------------------------------ start

async function init(): Promise<void> {
  if (!(await kimaiBaseUrl.getValue())) {
    app.innerHTML = `${header()}<div class="empty">Open the settings and enter your Kimai URL and API token.</div>`;
    bindHeader();
    return;
  }
  app.innerHTML = `${header()}<div class="loading">Loading...</div>`;
  bindHeader();
  const lookups = await send({ type: 'Lookups' });
  if (lookups.error !== undefined) {
    app.innerHTML = `${header()}<div class="error" style="margin:14px">${esc(lookups.error)}</div>`;
    bindHeader();
    return;
  }
  state.lookups = lookups.data;
  await change(() => Promise.resolve());
}

void init();
