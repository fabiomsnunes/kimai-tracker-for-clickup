/**
 * Project and tag pickers: a field that opens a searchable list.
 * Projects are grouped by client; a project with tasks of its own lists them
 * under it. Used by the popup and by the Track dialog on ClickUp.
 */

import type { Lookups } from '~/lib/messages';
import { generalActivity, tasksOf } from '~/lib/tracker';
import type { TrackerProject } from '~/lib/tracker';

import { colorOf, esc } from './theme';

export interface ProjectChoice {
  projectId: number;
  activityId: number;
}

interface Picker<T> {
  el: HTMLElement;
  value: T;
  open(): void;
  set(value: T): void;
}

/** Opens and closes a menu under a field; closes on a click outside or Escape. */
function dropdown(wrapper: HTMLElement, buildMenu: (menu: HTMLElement) => void) {
  let menu: HTMLElement | null = null;
  const close = () => {
    menu?.remove();
    menu = null;
  };
  const onOutside = (ev: Event) => {
    // A re-rendered popup or a closed dialog drops the picker: stop listening then.
    if (!wrapper.isConnected) return document.removeEventListener('mousedown', onOutside, true);
    if (menu && !ev.composedPath().includes(wrapper)) close();
  };
  document.addEventListener('mousedown', onOutside, true);
  return {
    open() {
      close();
      menu = document.createElement('div');
      menu.className = 'kt-menu';
      menu.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          close();
        }
      });
      wrapper.appendChild(menu);
      buildMenu(menu);
    },
    toggle() {
      if (menu) close();
      else this.open();
    },
    close,
  };
}

/** Every word of the query appears in the text ("wplus tasks" finds Tasks - WPlus). */
const matches = (text: string, query: string) => {
  const haystack = text.toLowerCase();
  return query
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
};

export function projectLabel(lookups: Lookups, choice: ProjectChoice | null): string {
  if (!choice) return '<span class="kt-placeholder">Project</span>';
  const project = lookups.projects.find((p) => p.id === choice.projectId);
  if (!project) return '<span class="kt-placeholder">Project</span>';
  const activity = lookups.activities.find((a) => a.id === choice.activityId);
  const task = activity && activity.project !== null ? ` / ${esc(activity.name)}` : '';
  return `<span class="kt-dot" style="background:${esc(colorOf(project.color))}"></span>${esc(project.name)}${task} <span class="kt-placeholder">· ${esc(project.customerName)}</span>`;
}

/** The task a project starts on when only the project is picked. */
function defaultTask(lookups: Lookups, projectId: number): number | null {
  const tasks = tasksOf(lookups.activities, projectId);
  const general = generalActivity(lookups.activities);
  if (general && tasks.some((t) => t.id === general.id)) return general.id;
  return tasks[0]?.id ?? null;
}

export function projectPicker(
  lookups: Lookups,
  initial: ProjectChoice | null,
  onChange: (choice: ProjectChoice) => void,
): Picker<ProjectChoice | null> {
  const el = document.createElement('div');
  el.className = 'kt-picker';
  el.innerHTML =
    '<button type="button" class="kt-field"><span class="kt-value"></span><span class="kt-caret"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></button>';
  const field = el.querySelector<HTMLButtonElement>('.kt-field')!;
  const picker: Picker<ProjectChoice | null> = {
    el,
    value: initial,
    open: () => menu.open(),
    set(value) {
      picker.value = value;
      field.querySelector('.kt-value')!.innerHTML = projectLabel(lookups, value);
    },
  };
  const expanded = new Set<number>();

  const menu = dropdown(el, (box) => {
    box.innerHTML =
      '<input class="kt-input kt-search" placeholder="Find project or client..." autocomplete="off"><div class="kt-options"></div>';
    const search = box.querySelector<HTMLInputElement>('.kt-search')!;
    const options = box.querySelector<HTMLElement>('.kt-options')!;

    const render = () => {
      const query = search.value.trim().toLowerCase();
      const byClient = new Map<string, TrackerProject[]>();
      for (const p of lookups.projects) {
        const ownTasks = lookups.activities.filter((a) => a.project === p.id);
        const projectText = `${p.name} ${p.customerName}`;
        const hit =
          !query ||
          matches(projectText, query) ||
          ownTasks.some((t) => matches(`${t.name} ${projectText}`, query));
        if (!hit) continue;
        const list = byClient.get(p.customerName) ?? [];
        list.push(p);
        byClient.set(p.customerName, list);
      }
      const html: string[] = [];
      [...byClient.keys()]
        .sort((a, b) => a.localeCompare(b))
        .forEach((client) => {
          html.push(`<div class="kt-group">${esc(client)}</div>`);
          byClient
            .get(client)!
            .sort((a, b) => a.name.localeCompare(b.name))
            .forEach((p) => {
              const ownTasks = lookups.activities
                .filter((a) => a.project === p.id)
                .sort((a, b) => a.name.localeCompare(b.name));
              const projectText = `${p.name} ${p.customerName}`;
              const taskHit =
                !!query &&
                !matches(projectText, query) &&
                ownTasks.some((t) => matches(`${t.name} ${projectText}`, query));
              const showTasks = expanded.has(p.id) || taskHit;
              html.push(
                `<button type="button" class="kt-option" data-project="${p.id}"><span class="kt-dot" style="background:${esc(colorOf(p.color))}"></span><span class="kt-name">${esc(p.name)}</span>${ownTasks.length ? `<span class="kt-count" data-expand="${p.id}">${ownTasks.length} ${ownTasks.length === 1 ? 'task' : 'tasks'} ${showTasks ? '&#9652;' : '&#9662;'}</span>` : ''}</button>`,
              );
              if (showTasks) {
                ownTasks
                  .filter((t) => !taskHit || matches(`${t.name} ${projectText}`, query))
                  .forEach((t) =>
                    html.push(
                      `<button type="button" class="kt-option kt-task" data-project="${p.id}" data-task="${t.id}"><span class="kt-name">${esc(t.name)}</span></button>`,
                    ),
                  );
              }
            });
        });
      options.innerHTML = html.join('') || '<div class="kt-empty">No project found</div>';
      options.querySelector('.kt-option')?.classList.add('kt-active');
    };

    const choose = (option: HTMLElement) => {
      const projectId = Number(option.dataset['project']);
      const activityId = option.dataset['task']
        ? Number(option.dataset['task'])
        : defaultTask(lookups, projectId);
      if (activityId === null) return;
      picker.set({ projectId, activityId });
      menu.close();
      onChange({ projectId, activityId });
    };

    options.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;
      const expand = target.closest<HTMLElement>('[data-expand]');
      if (expand) {
        const id = Number(expand.dataset['expand']);
        if (expanded.has(id)) expanded.delete(id);
        else expanded.add(id);
        return render();
      }
      const option = target.closest<HTMLElement>('.kt-option');
      if (option) choose(option);
    });
    search.addEventListener('input', render);
    search.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const first = options.querySelector<HTMLElement>('.kt-option');
      if (first) choose(first);
    });
    render();
    search.focus();
  });

  field.addEventListener('click', () => menu.toggle());
  picker.set(initial);
  return picker;
}

export function tagPicker(
  lookups: Lookups,
  initial: string[],
  onChange: (tags: string[]) => void,
): Picker<string[]> {
  const el = document.createElement('div');
  el.className = 'kt-picker kt-right';
  el.innerHTML =
    '<button type="button" class="kt-field" title="Tags"><span class="kt-value"></span><span class="kt-caret"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></button>';
  const field = el.querySelector<HTMLButtonElement>('.kt-field')!;
  const known = new Set(lookups.tags);
  const picker: Picker<string[]> = {
    el,
    value: initial,
    open: () => menu.open(),
    set(value) {
      picker.value = value;
      field.querySelector('.kt-value')!.innerHTML = value.length
        ? esc(value.join(', '))
        : '<span class="kt-placeholder">Tags</span>';
    },
  };

  const menu = dropdown(el, (box) => {
    box.innerHTML =
      '<input class="kt-input kt-search" placeholder="Find or add tag..." autocomplete="off"><div class="kt-options"></div>';
    const search = box.querySelector<HTMLInputElement>('.kt-search')!;
    const options = box.querySelector<HTMLElement>('.kt-options')!;
    const render = () => {
      const query = search.value.trim();
      const all = [...new Set([...picker.value, ...known])].sort((a, b) => a.localeCompare(b));
      const shown = all.filter((t) => !query || matches(t, query.toLowerCase()));
      const html = shown.map(
        (t) =>
          `<button type="button" class="kt-option" data-tag="${esc(t)}"><span class="kt-check">${picker.value.includes(t) ? '&#10003;' : ''}</span><span class="kt-name">${esc(t)}</span></button>`,
      );
      if (query && !all.some((t) => t.toLowerCase() === query.toLowerCase())) {
        html.push(
          `<button type="button" class="kt-option" data-tag="${esc(query)}"><span class="kt-check">+</span><span class="kt-name">Add "${esc(query)}"</span></button>`,
        );
      }
      options.innerHTML = html.join('') || '<div class="kt-empty">No tags</div>';
    };
    const toggle = (tag: string) => {
      const next = picker.value.includes(tag)
        ? picker.value.filter((t) => t !== tag)
        : [...picker.value, tag];
      known.add(tag);
      picker.set(next);
      onChange(next);
      search.value = '';
      render();
      search.focus();
    };
    options.addEventListener('click', (ev) => {
      const option = (ev.target as HTMLElement).closest<HTMLElement>('[data-tag]');
      if (option) toggle(option.dataset['tag']!);
    });
    search.addEventListener('input', render);
    search.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const first = options.querySelector<HTMLElement>('[data-tag]');
      if (first) toggle(first.dataset['tag']!);
    });
    render();
    search.focus();
  });

  field.addEventListener('click', () => menu.toggle());
  picker.set(initial);
  return picker;
}
