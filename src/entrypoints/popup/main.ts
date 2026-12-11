/**
 * Toolbar popup. The list view shows the timer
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
  .kt { margin: 0; background: var(--kt-bg); min-height: 120px; }
  .head { display: flex; align-items: center; gap: 2px; padding: 10px 10px 10px 14px; }
  .brand { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; font-weight: 650; letter-spacing: -.01em; }
  .brand img { width: 20px; height: 20px; }
  .week { margin-right: 6px; padding: 3px 9px; border-radius: 999px; background: var(--kt-card); border: 1px solid var(--kt-line); color: var(--kt-soft); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .week b { color: var(--kt-text); font-weight: 600; }
  .icon { width: 32px; height: 32px; border: 0; border-radius: 8px; background: none; color: var(--kt-muted); cursor: pointer; display: grid; place-items: center; }
  .icon:hover { background: var(--kt-hover); color: var(--kt-text); }
  .round { flex: none; width: 40px; height: 40px; border: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer; transition: transform .1s, background .12s; }
  .round:active { transform: scale(.94); }
  .round.go { background: var(--kt-accent); color: var(--kt-on-accent); }
  .round.go:hover { background: var(--kt-accent-strong); }
  .round.halt { background: var(--kt-stop); color: #fff; }
  .round.halt:hover { filter: brightness(.92); }

  .timer { margin: 0 12px 12px; padding: 10px; background: var(--kt-card); border: 1px solid var(--kt-line); border-radius: 14px; }
  .timer-row { display: flex; align-items: center; gap: 8px; }
  .timer-row .kt-input, .timer-row .kt-input:focus { border: 0; padding: 8px 4px; font-size: 14.5px; background: none; box-shadow: none; outline: none; }
  .timer:focus-within:not(.live) { border-color: var(--kt-accent); box-shadow: 0 0 0 3px var(--kt-accent-soft); }
  .timer-extra { display: flex; gap: 6px; margin-top: 6px; }
  .timer-extra .kt-picker:first-child { flex: 1.6; }
  .timer-extra .kt-picker:last-child { flex: 1; }
  .timer-extra .kt-field { min-height: 32px; padding: 4px 10px; font-size: 12.5px; border-color: transparent; background: var(--kt-bg); }
  .timer-extra .kt-field:hover { border-color: var(--kt-line); }
  .timer.live { background: var(--kt-accent-soft); border-color: transparent; }
  .live-main { flex: 1; min-width: 0; padding: 2px 4px; cursor: pointer; border-radius: 8px; }
  .live-clock { display: flex; align-items: center; gap: 8px; font-size: 24px; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
  .pulse { width: 9px; height: 9px; border-radius: 50%; background: var(--kt-accent); animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .25; } }
  @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
  .live-desc { margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .live-main .entry-proj { margin-top: 1px; }

  .error { margin: 0 12px 10px; padding: 8px 12px; background: var(--kt-stop-soft); color: var(--kt-stop); border-radius: 8px; font-size: 13px; }
  .days { padding: 0 12px 12px; }
  .day { margin-bottom: 14px; }
  .day-head { display: flex; justify-content: space-between; align-items: baseline; padding: 0 4px 6px; color: var(--kt-muted); font-size: 12px; font-weight: 600; }
  .day-head b { color: var(--kt-soft); font-weight: 600; font-variant-numeric: tabular-nums; }
  .day-list { background: var(--kt-card); border: 1px solid var(--kt-line); border-radius: var(--kt-radius); overflow: hidden; }
  .entry { position: relative; display: flex; align-items: center; gap: 8px; padding: 9px 6px 9px 16px; cursor: pointer; }
  .entry + .entry { border-top: 1px solid var(--kt-line-soft); }
  .entry::before { content: ''; position: absolute; left: 0; top: 9px; bottom: 9px; width: 3px; border-radius: 0 3px 3px 0; background: var(--bar); }
  .entry:hover { background: var(--kt-hover); }
  .entry-main { flex: 1; min-width: 0; }
  .entry-desc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .entry-desc.none { color: var(--kt-muted); font-style: italic; }
  .entry-proj { font-size: 12px; color: var(--kt-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .entry-proj .client { color: var(--kt-muted); }
  .entry-dur { color: var(--kt-soft); font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .entry.is-running .entry-dur { color: var(--kt-accent); font-weight: 600; }
  .play { width: 30px; height: 30px; border: 0; border-radius: 50%; background: none; color: var(--kt-muted); cursor: pointer; display: grid; place-items: center; opacity: 0; transition: opacity .12s; }
  .entry:hover .play, .play:focus-visible { opacity: 1; }
  .play:hover { background: var(--kt-accent); color: var(--kt-on-accent); }
  .more { display: block; margin: 0 auto; }
  .empty, .loading { padding: 28px 14px; text-align: center; color: var(--kt-muted); }

  /* Edit view */
  .edit { padding: 0 12px 14px; display: grid; gap: 12px; }
  .edit-title { flex: 1; font-weight: 650; }
  .times { display: grid; grid-template-columns: 1fr 1fr auto; background: var(--kt-card); border: 1px solid var(--kt-line); border-radius: var(--kt-radius); }
  .cell { display: grid; gap: 2px; padding: 8px 10px; min-width: 0; }
  .cell + .cell { border-left: 1px solid var(--kt-line-soft); }
  .cell small { color: var(--kt-muted); font-size: 11px; font-weight: 600; }
  .cell input { width: 100%; border: 1px solid transparent; border-radius: 6px; padding: 2px 4px; margin-left: -4px; background: none; color: var(--kt-text); font: inherit; }
  .cell input[type=date] { color: var(--kt-soft); font-size: 12px; }
  .cell input:hover, .cell input:focus { border-color: var(--kt-line); outline: none; }
  .cell .dur { font-size: 17px; font-weight: 650; font-variant-numeric: tabular-nums; padding-top: 2px; }
  .field { display: grid; gap: 5px; }
  .field > small { color: var(--kt-muted); font-size: 11px; font-weight: 600; padding-left: 2px; }
  textarea.kt-input { resize: none; height: 68px; }
  .actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 2px; }
  .actions .right { display: flex; align-items: center; gap: 6px; }
  .actions .danger { display: inline-flex; align-items: center; gap: 5px; }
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

function header(left?: string): string {
  const brand = `<span class="brand"><img class="kt-logo" src="/icon-32.png" alt="">Kimai Tracker</span>`;
  return `<div class="head">${left ?? brand}
    ${left ? '' : `<span class="week" title="Tracked since Monday">This week <b data-week>${hms(weekSeconds())}</b></span>`}
    <button class="icon" data-act="kimai" title="Open Kimai">${ICONS.external}</button>
    <button class="icon" data-act="settings" title="Settings">${ICONS.settings}</button></div>`;
}

function weekSeconds(): number {
  const monday = mondayOf(new Date()).getTime();
  return state.entries
    .filter((e) => new Date(e.begin).getTime() >= monday)
    .reduce((sum, e) => sum + entrySeconds(e), 0);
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
  const task = e.activity.project !== null ? ` / ${esc(e.activity.name)}` : '';
  return `${esc(e.project.name)}${task}<span class="client"> · ${esc(e.project.customer.name)}</span>`;
}

// ------------------------------------------------------------------ list view

function renderList(): void {
  clearInterval(state.tick);
  const active = running();
  const days = groupByDay(state.entries);

  const timer = active
    ? `<div class="timer live"><div class="timer-row">
        <div class="live-main" data-edit="${active.id}" title="Edit">
          <div class="live-clock"><span class="pulse"></span><span class="clock">${hms(entrySeconds(active))}</span></div>
          <div class="live-desc">${active.description ? esc(active.description) : '<span class="kt-placeholder">(no description)</span>'}</div>
          <div class="entry-proj">${projectLine(active)}</div>
        </div>
        <button class="round halt" data-act="stop" title="Stop" aria-label="Stop">${ICONS.stop}</button>
      </div></div>`
    : `<div class="timer"><div class="timer-row">
        <input class="kt-input" data-draft="description" placeholder="What are you working on?" value="${esc(state.draft.description)}" autocomplete="off">
        <button class="round go" data-act="start" title="Start" aria-label="Start">${ICONS.play}</button>
      </div><div class="timer-extra" data-extra></div></div>`;

  const list = days.length
    ? days
        .map(
          (
            d,
          ) => `<div class="day"><div class="day-head"><span>${esc(dayTitle(d.day))}</span><b data-day-total="${d.day}">${hms(d.total)}</b></div><div class="day-list">
          ${d.entries
            .map(
              (
                e,
              ) => `<div class="entry${e.end === null ? ' is-running' : ''}" data-edit="${e.id}" style="--bar:${esc(colorOf(e.project.color))}">
                <div class="entry-main">
                  <div class="entry-desc${e.description ? '' : ' none'}">${e.description ? esc(e.description) : '(no description)'}</div>
                  <div class="entry-proj">${projectLine(e)}</div>
                </div>
                <span class="entry-dur" data-dur="${e.id}">${hms(entrySeconds(e))}</span>
                ${e.end === null ? '' : `<button class="play" data-continue="${e.id}" title="Start this again">${ICONS.play}</button>`}
              </div>`,
            )
            .join('')}</div></div>`,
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
      const week = app.querySelector('[data-week]');
      if (week) week.textContent = hms(weekSeconds());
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

  app.innerHTML = `${header(`<button class="icon" data-act="back" title="Back" aria-label="Back">${ICONS.back}</button><span class="edit-title">${isRunning ? 'Running entry' : 'Edit entry'}</span>`)}
    <div class="edit">
      <div class="times">
        <label class="cell"><small>Start</small><input type="time" data-t="begin" value="${hm(begin)}"><input type="date" data-t="date" value="${ymd(begin)}"></label>
        <label class="cell"><small>End</small>${isRunning ? '<span class="entry-proj" style="padding-top:3px">Running</span>' : `<input type="time" data-t="end" value="${end ? hm(end) : ''}">`}</label>
        <div class="cell"><small>Duration</small><span class="dur" data-dur>${hms(entrySeconds(entry))}</span></div>
      </div>
      <label class="field"><small>Description</small><textarea class="kt-input" data-f="description" placeholder="What did you work on?">${esc(edited.description)}</textarea></label>
      <div class="field"><small>Project</small><div data-f="project"></div></div>
      <div class="field"><small>Tags</small><div data-f="tags"></div></div>
      ${state.error ? `<div class="error" style="margin:0">${esc(state.error)}</div>` : ''}
      <div class="actions">
        <button class="kt-link danger" data-act="delete">${ICONS.trash}<span>Delete</span></button>
        <div class="right"><button class="kt-link" data-act="back">Cancel</button><button class="kt-btn" data-act="done">Save</button></div>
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
      del.querySelector('span')!.textContent = 'Click again to delete';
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
