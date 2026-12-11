/**
 * Tracker popup: the Clockify-style timer bar, then the entries of this week and
 * the last one, by day, each editable in place (description, project and task,
 * tags, billable, times, date), with continue, duplicate and delete.
 *
 * Every call goes through the background (`TrackerRequest`), which also keeps
 * the active timer the Track buttons read in step.
 */

import { sendMessage } from '~/lib/messages';
import type { TrackerRequestMessage } from '~/lib/messages';
import { kimaiBaseUrl } from '~/lib/storage';
import {
  addDays,
  dayTitle,
  editedTimes,
  entrySeconds,
  generalActivity,
  groupByDay,
  hm,
  hms,
  localStamp,
  projectLabels,
  tagString,
  tasksOf,
  ymd,
} from '~/lib/tracker';
import type { TrackerActivity, TrackerEntry, TrackerProject } from '~/lib/tracker';

const STYLES = `
  :host { display: block; font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1e293b; }
  * { box-sizing: border-box; }
  input, select, button { font: inherit; color: inherit; }
  .head { display: flex; align-items: center; gap: 12px; padding: 10px 12px; background: #1e293b; color: #fff; }
  .head b { flex: 1; font-size: 14px; }
  .head a { color: #cbd5e1; text-decoration: none; font-size: 12px; cursor: pointer; }
  .head a:hover { color: #fff; }
  .bar { display: grid; gap: 6px; padding: 10px 12px; background: #fff; border-bottom: 1px solid #e2e8f0; }
  .bar.running { background: #f0fdf4; }
  .line { display: flex; gap: 6px; align-items: center; min-width: 0; }
  .field { flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; }
  .field:focus { outline: 2px solid #3b82f6; outline-offset: -1px; border-color: transparent; }
  select.field { flex: 0 0 38%; }
  .clock { font-variant-numeric: tabular-nums; font-weight: 600; min-width: 64px; text-align: right; }
  .go { padding: 6px 14px; border: 0; border-radius: 4px; background: #2563eb; color: #fff; font-weight: 600; cursor: pointer; }
  .go.stop { background: #dc2626; }
  .bill { width: 28px; height: 28px; flex: none; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; color: #94a3b8; font-weight: 700; cursor: pointer; }
  .bill.on { color: #16a34a; border-color: #16a34a; }
  .msg { padding: 6px 12px; background: #fef2f2; color: #b91c1c; font-size: 12px; }
  .msg[hidden] { display: none; }
  .list { max-height: 440px; overflow-y: auto; background: #f1f5f9; padding: 8px; }
  .day { background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 8px; }
  .day-head { display: flex; justify-content: space-between; padding: 6px 10px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 12px; border-radius: 6px 6px 0 0; }
  .row { position: relative; padding: 6px 10px; border-bottom: 1px solid #f1f5f9; display: grid; gap: 3px; }
  .row:last-child { border-bottom: 0; }
  .row.running { background: #f0fdf4; }
  .desc { flex: 1; min-width: 0; border: 1px solid transparent; border-radius: 3px; padding: 2px 4px; background: transparent; font-weight: 500; }
  .desc:hover, .desc:focus { border-color: #cbd5e1; background: #fff; }
  .dur { font-variant-numeric: tabular-nums; font-weight: 600; }
  .chip { min-width: 0; max-width: 100%; border: 0; background: none; padding: 2px 4px; border-radius: 3px; cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; }
  .chip:hover { background: #f1f5f9; }
  .project { flex: 1; color: var(--c, #64748b); }
  .project .cust { color: #94a3b8; }
  .tags { color: #64748b; flex: none; max-width: 30%; }
  .tags .none { color: #cbd5e1; }
  .meta { font-size: 12px; color: #64748b; }
  .time { width: 82px; border: 1px solid transparent; border-radius: 3px; background: transparent; padding: 1px 2px; font-size: 12px; }
  .date { width: 124px; }
  .time:hover, .time:focus { border-color: #cbd5e1; background: #fff; }
  .icon { flex: none; width: 24px; height: 24px; border: 0; border-radius: 3px; background: none; color: #64748b; cursor: pointer; font-size: 13px; }
  .icon:hover { background: #e2e8f0; color: #0f172a; }
  .icon.danger { color: #dc2626; width: auto; padding: 0 6px; font-size: 12px; font-weight: 600; }
  .pop { position: absolute; z-index: 5; left: 6px; right: 6px; top: 100%; margin-top: -4px; display: grid; gap: 6px; padding: 8px; background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; box-shadow: 0 6px 16px rgba(15, 23, 42, .15); }
  .pop .actions { display: flex; gap: 6px; justify-content: flex-end; }
  .btn { padding: 4px 10px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; cursor: pointer; }
  .btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
  .empty, .loading { padding: 16px; text-align: center; color: #94a3b8; }
  .more { display: block; margin: 4px auto 0; }
`;

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const mondayOf = (d: Date): Date => {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
};

interface RawProject {
  id: number;
  name: string;
  parentTitle?: string;
  billable?: boolean;
}

export class KimaiTracker extends HTMLElement {
  private projects: TrackerProject[] = [];
  private labels = new Map<number, string>();
  private byLabel = new Map<string, TrackerProject>();
  private activities: TrackerActivity[] = [];
  private tags: string[] = [];
  private entries: TrackerEntry[] = [];
  private from = addDays(mondayOf(new Date()), -7);
  private tick: ReturnType<typeof setInterval> | null = null;
  private root!: ShadowRoot;

  private get running(): TrackerEntry | null {
    return this.entries.find((e) => e.end === null) ?? null;
  }

  async connectedCallback(): Promise<void> {
    this.root = this.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>${STYLES}</style>
      <div class="head"><b>Kimai</b><a data-open-kimai>Open Kimai</a><a data-settings>Settings</a></div>
      <div class="bar" data-bar>
        <div class="line"><input class="field" data-b="desc" placeholder="What are you working on?" autocomplete="off"></div>
        <div class="line">
          <input class="field" data-b="project" list="projects" placeholder="Project" autocomplete="off">
          <select class="field" data-b="task" title="Task"></select>
        </div>
        <div class="line">
          <input class="field" data-b="tags" list="taglist" placeholder="Tags" autocomplete="off" title="Tags separated by commas">
          <button type="button" class="bill" data-b="billable" title="Counts toward the plan">$</button>
          <span class="clock" data-b="clock">0:00:00</span>
          <button type="button" class="go" data-b="go">START</button>
        </div>
      </div>
      <div class="msg" data-msg hidden></div>
      <div class="list" data-list><div class="loading">Loading...</div></div>
      <datalist id="projects"></datalist><datalist id="taglist"></datalist>`;

    this.bindBar();
    this.bindList();
    this.root.querySelector('[data-settings]')!.addEventListener('click', () => {
      void browser.runtime.openOptionsPage();
    });
    this.root.querySelector('[data-open-kimai]')!.addEventListener('click', () => {
      void kimaiBaseUrl.getValue().then((url) => {
        if (url) void browser.tabs.create({ url: url.replace(/\/+$/, '') + '/' });
      });
    });

    if (!(await kimaiBaseUrl.getValue())) {
      this.list().innerHTML =
        '<div class="empty">Not configured yet: open Settings and enter your Kimai URL and API token.</div>';
      return;
    }
    try {
      await this.loadLookups();
      await this.reload();
    } catch (err: unknown) {
      this.list().innerHTML = '';
      this.showError(err);
    }
  }

  disconnectedCallback(): void {
    if (this.tick) clearInterval(this.tick);
  }

  // ---------------------------------------------------------------- data

  private async call<T>(
    method: TrackerRequestMessage['method'],
    path: string,
    params?: TrackerRequestMessage['params'],
    body?: unknown,
  ): Promise<T> {
    const result = await sendMessage({ type: 'TrackerRequest', method, path, params, body });
    if (result.error) throw new Error(result.error);
    return result.data as T;
  }

  private async loadLookups(): Promise<void> {
    const [projects, activities, tags] = await Promise.all([
      this.call<RawProject[]>('GET', '/projects', { visible: 1 }),
      this.call<TrackerActivity[]>('GET', '/activities', { visible: 1 }),
      this.call<(string | { name: string })[]>('GET', '/tags'),
    ]);
    this.projects = projects.map((p) => ({
      id: p.id,
      name: p.name,
      customerName: p.parentTitle ?? '',
      billable: p.billable ?? true,
    }));
    this.labels = projectLabels(this.projects);
    this.byLabel = new Map(this.projects.map((p) => [this.labels.get(p.id)!, p]));
    this.activities = activities.map((a) => ({ id: a.id, name: a.name, project: a.project }));
    this.tags = tags.map((t) => (typeof t === 'string' ? t : t.name));
    this.root.querySelector('#projects')!.innerHTML = [...this.labels.values()]
      .sort()
      .map((l) => `<option value="${esc(l)}">`)
      .join('');
    this.root.querySelector('#taglist')!.innerHTML = this.tags
      .map((t) => `<option value="${esc(t)}">`)
      .join('');
    this.fillTasks(this.barField<HTMLSelectElement>('task'), null);
  }

  private async reload(keepBar = false): Promise<void> {
    const wasRunning = this.running;
    this.entries = await this.call<TrackerEntry[]>('GET', '/timesheets', {
      full: 'true',
      begin: `${ymd(this.from)}T00:00:00`,
      end: `${ymd(addDays(new Date(), 1))}T00:00:00`,
      size: 500,
      orderBy: 'begin',
      order: 'DESC',
    });
    if (wasRunning && !this.running && !keepBar) {
      this.barField<HTMLInputElement>('desc').value = '';
      this.barField<HTMLInputElement>('tags').value = '';
    }
    this.showRunning();
    this.render();
  }

  /** Run a change, show what Kimai refused, and always reload so the list shows the stored values. */
  private async change(action: () => Promise<unknown>, keepBar = true): Promise<void> {
    this.showError(null);
    try {
      await action();
    } catch (err: unknown) {
      this.showError(err);
    }
    try {
      await this.reload(keepBar);
    } catch (err: unknown) {
      this.showError(err);
    }
  }

  private showError(err: unknown): void {
    const box = this.root.querySelector<HTMLElement>('[data-msg]')!;
    box.hidden = !err;
    box.textContent = err instanceof Error ? err.message.replace(/^API error \d+: /, '') : '';
  }

  // ---------------------------------------------------------------- bar

  private barField<T extends HTMLElement>(name: string): T {
    return this.root.querySelector<T>(`[data-b="${name}"]`)!;
  }

  private projectFrom(input: HTMLInputElement): TrackerProject | null {
    return this.byLabel.get(input.value.trim()) ?? null;
  }

  private fillTasks(select: HTMLSelectElement, projectId: number | null, current?: number): void {
    const tasks = tasksOf(this.activities, projectId);
    select.innerHTML = tasks.length
      ? tasks
          .map(
            (a) =>
              `<option value="${a.id}"${a.id === current ? ' selected' : ''}>${esc(a.project === null ? `(${a.name})` : a.name)}</option>`,
          )
          .join('')
      : '<option value="">Task</option>';
    const general = generalActivity(this.activities);
    if (current === undefined && general && tasks.some((a) => a.id === general.id)) {
      select.value = String(general.id);
    }
    select.disabled = !tasks.length;
  }

  private setBillable(on: boolean): void {
    const btn = this.barField<HTMLButtonElement>('billable');
    btn.classList.toggle('on', on);
    btn.dataset['on'] = on ? '1' : '';
  }

  private bindBar(): void {
    const desc = this.barField<HTMLInputElement>('desc');
    const project = this.barField<HTMLInputElement>('project');
    const task = this.barField<HTMLSelectElement>('task');
    const tags = this.barField<HTMLInputElement>('tags');
    const billable = this.barField<HTMLButtonElement>('billable');
    const patchRunning = (body: Record<string, unknown>) => {
      const running = this.running;
      if (running)
        void this.change(() => this.call('PATCH', `/timesheets/${running.id}`, undefined, body));
    };

    billable.addEventListener('click', () => {
      this.setBillable(!billable.dataset['on']);
      patchRunning({ billable: !!billable.dataset['on'] });
    });
    project.addEventListener('change', () => {
      const p = this.projectFrom(project);
      this.fillTasks(task, p?.id ?? null);
      if (p) this.setBillable(p.billable);
      if (p)
        patchRunning({
          project: p.id,
          activity: Number(task.value),
          billable: !!billable.dataset['on'],
        });
    });
    task.addEventListener('change', () => patchRunning({ activity: Number(task.value) }));
    desc.addEventListener('change', () => patchRunning({ description: desc.value }));
    tags.addEventListener('change', () => patchRunning({ tags: tagString(tags.value) }));
    desc.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !this.running) void this.go();
    });
    this.barField('go').addEventListener('click', () => void this.go());
  }

  private async go(): Promise<void> {
    const running = this.running;
    if (running) {
      return this.change(() => this.call('PATCH', `/timesheets/${running.id}/stop`), false);
    }
    const project = this.projectFrom(this.barField<HTMLInputElement>('project'));
    if (!project) {
      this.barField('project').focus();
      return this.showError(new Error('Choose a project'));
    }
    const activity =
      Number(this.barField<HTMLSelectElement>('task').value) ||
      generalActivity(this.activities)?.id;
    return this.change(() =>
      this.call('POST', '/timesheets', undefined, {
        begin: localStamp(new Date()),
        project: project.id,
        activity,
        description: this.barField<HTMLInputElement>('desc').value,
        tags: tagString(this.barField<HTMLInputElement>('tags').value),
        billable: !!this.barField('billable').dataset['on'],
      }),
    );
  }

  private showRunning(): void {
    if (this.tick) clearInterval(this.tick);
    const r = this.running;
    const go = this.barField<HTMLButtonElement>('go');
    const clock = this.barField('clock');
    go.textContent = r ? 'STOP' : 'START';
    go.classList.toggle('stop', !!r);
    this.root.querySelector('[data-bar]')!.classList.toggle('running', !!r);
    if (!r) {
      clock.textContent = '0:00:00';
      return;
    }
    const desc = this.barField<HTMLInputElement>('desc');
    if (this.root.activeElement !== desc) desc.value = r.description ?? '';
    this.barField<HTMLInputElement>('project').value = this.labels.get(r.project.id) ?? '';
    this.fillTasks(this.barField<HTMLSelectElement>('task'), r.project.id, r.activity.id);
    this.barField<HTMLInputElement>('tags').value = r.tags.join(', ');
    this.setBillable(r.billable);
    const paint = () => {
      clock.textContent = hms(entrySeconds(r));
      const row = this.root.querySelector(`.row[data-id="${r.id}"] .dur`);
      if (row) row.textContent = hms(entrySeconds(r));
    };
    paint();
    this.tick = setInterval(paint, 1000);
  }

  // ---------------------------------------------------------------- list

  private list(): HTMLElement {
    return this.root.querySelector<HTMLElement>('[data-list]')!;
  }

  private render(): void {
    const days = groupByDay(this.entries);
    const html = days.map(
      (
        d,
      ) => `<div class="day"><div class="day-head"><span>${esc(dayTitle(d.day))}</span><span>Total: <b>${hms(d.total)}</b></span></div>
        ${d.entries.map((e) => this.row(e)).join('')}</div>`,
    );
    if (!days.length) html.push('<div class="empty">No entries</div>');
    html.push('<button type="button" class="btn more" data-more>Load previous week</button>');
    this.list().innerHTML = html.join('');
  }

  private row(e: TrackerEntry): string {
    const running = e.end === null;
    const color = e.project.color ?? e.project['color-safe'] ?? '#64748b';
    const task = e.activity.project === null ? '' : `: ${esc(e.activity.name)}`;
    const tags = e.tags.length ? esc(e.tags.join(', ')) : '<span class="none">no tags</span>';
    const begin = new Date(e.begin);
    return `<div class="row${running ? ' running' : ''}" data-id="${e.id}">
      <div class="line">
        <input class="desc" value="${esc(e.description)}" placeholder="Add description" data-field="description">
        <span class="dur">${hms(entrySeconds(e))}</span>
        <button type="button" class="icon" data-act="restart" title="Continue this entry">&#9654;</button>
        <button type="button" class="icon" data-act="duplicate" title="Duplicate">&#10697;</button>
        <button type="button" class="icon" data-act="delete" title="Delete">&#128465;</button>
      </div>
      <div class="line">
        <button type="button" class="chip project" data-act="project" style="--c:${esc(color)}" title="Project and task">${esc(e.project.name)}${task} <span class="cust">- ${esc(e.project.customer.name)}</span></button>
        <button type="button" class="chip tags" data-act="tags" title="Tags">${tags}</button>
      </div>
      <div class="line meta">
        <button type="button" class="bill${e.billable ? ' on' : ''}" data-act="billable" title="${e.billable ? 'Counts toward the plan' : 'Given to the client, not deducted'}">$</button>
        <input class="time" type="time" value="${hm(begin)}" data-field="begin">
        ${running ? '<span>now</span>' : `<span>-</span><input class="time" type="time" value="${e.end ? hm(new Date(e.end)) : ''}" data-field="end">`}
        <input class="time date" type="date" value="${ymd(begin)}" data-field="date" title="Date">
      </div>
    </div>`;
  }

  private entryOf(el: Element): TrackerEntry | undefined {
    const id = el.closest<HTMLElement>('.row')?.dataset['id'];
    return this.entries.find((e) => String(e.id) === id);
  }

  private patch(id: number, body: Record<string, unknown>): Promise<void> {
    return this.change(() => this.call('PATCH', `/timesheets/${id}`, undefined, body));
  }

  private bindList(): void {
    const list = this.list();

    list.addEventListener('change', (ev) => {
      const target = ev.target as HTMLInputElement;
      const field = target.dataset['field'];
      const entry = field ? this.entryOf(target) : undefined;
      if (!field || !entry) return;
      if (field === 'description') return void this.patch(entry.id, { description: target.value });
      const row = target.closest('.row')!;
      const value = (name: string) =>
        row.querySelector<HTMLInputElement>(`[data-field="${name}"]`)?.value ?? null;
      const times = editedTimes(
        value('date') ?? '',
        value('begin') ?? '',
        entry.end === null ? null : value('end'),
      );
      void this.patch(entry.id, times);
    });
    list.addEventListener('keydown', (ev) => {
      const target = ev.target as HTMLElement;
      if (ev.key === 'Enter' && target.matches('input')) target.blur();
    });

    list.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;
      if (target.closest('[data-more]')) {
        this.from = addDays(this.from, -7);
        return void this.change(() => Promise.resolve());
      }
      const btn = target.closest<HTMLElement>('[data-act]');
      const entry = btn ? this.entryOf(btn) : undefined;
      if (!btn || !entry) return;
      switch (btn.dataset['act']) {
        case 'restart':
          return void this.change(
            () => this.call('PATCH', `/timesheets/${entry.id}/restart`, undefined, { copy: 'all' }),
            false,
          );
        case 'duplicate':
          return void this.change(() => this.call('PATCH', `/timesheets/${entry.id}/duplicate`));
        case 'delete':
          // First click arms the button, the second deletes: no dialog in the popup.
          if (btn.dataset['armed']) {
            return void this.change(() => this.call('DELETE', `/timesheets/${entry.id}`), false);
          }
          btn.dataset['armed'] = '1';
          btn.classList.add('danger');
          btn.textContent = 'Delete?';
          return;
        case 'billable':
          return void this.patch(entry.id, { billable: !entry.billable });
        case 'project':
          return this.openProjectEditor(btn, entry);
        case 'tags':
          return this.openTagEditor(btn, entry);
      }
    });

    this.root.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;
      if (!target.closest('.pop') && !target.closest('[data-act="project"],[data-act="tags"]')) {
        this.root.querySelectorAll('.pop').forEach((p) => p.remove());
      }
      if (!target.closest('[data-act="delete"]')) {
        this.root.querySelectorAll<HTMLElement>('[data-act="delete"][data-armed]').forEach((b) => {
          delete b.dataset['armed'];
          b.classList.remove('danger');
          b.innerHTML = '&#128465;';
        });
      }
    });
  }

  /** A small editor under the row, saved with Save or Enter, closed with Cancel or Escape. */
  private openPopover(
    anchor: HTMLElement,
    html: string,
    onSave: (box: HTMLElement) => Promise<void>,
  ): HTMLElement {
    this.root.querySelectorAll('.pop').forEach((p) => p.remove());
    const pop = document.createElement('div');
    pop.className = 'pop';
    pop.innerHTML = `${html}<div class="actions"><button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn primary" data-save>Save</button></div>`;
    anchor.closest('.row')!.appendChild(pop);
    const save = async () => {
      await onSave(pop);
      pop.remove();
    };
    pop.querySelector('[data-cancel]')!.addEventListener('click', () => pop.remove());
    pop.querySelector('[data-save]')!.addEventListener('click', () => void save());
    pop.addEventListener('keydown', (k) => {
      if (k.key === 'Enter') void save();
      if (k.key === 'Escape') pop.remove();
    });
    pop.querySelector<HTMLElement>('input,select')?.focus();
    return pop;
  }

  private openProjectEditor(anchor: HTMLElement, entry: TrackerEntry): void {
    const pop = this.openPopover(
      anchor,
      `<input class="field" list="projects" value="${esc(this.labels.get(entry.project.id) ?? '')}" placeholder="Project"><select class="field"></select>`,
      async (box) => {
        const project = this.projectFrom(box.querySelector('input')!);
        if (!project) return this.showError(new Error('Unknown project'));
        await this.patch(entry.id, {
          project: project.id,
          activity: Number(box.querySelector('select')!.value),
        });
      },
    );
    const input = pop.querySelector('input')!;
    const select = pop.querySelector('select')!;
    this.fillTasks(select, entry.project.id, entry.activity.id);
    input.addEventListener('change', () =>
      this.fillTasks(select, this.projectFrom(input)?.id ?? null),
    );
    input.select();
  }

  private openTagEditor(anchor: HTMLElement, entry: TrackerEntry): void {
    this.openPopover(
      anchor,
      `<input class="field" list="taglist" value="${esc(entry.tags.join(', '))}" placeholder="tag1, tag2">`,
      (box) => this.patch(entry.id, { tags: tagString(box.querySelector('input')!.value) }),
    );
  }
}

if (!customElements.get('kimai-tracker')) {
  customElements.define('kimai-tracker', KimaiTracker);
}
