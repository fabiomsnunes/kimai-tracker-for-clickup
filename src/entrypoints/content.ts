/**
 * ClickUp task view: a Track button next to the task ID. It starts the timer at
 * once when the task's list is known, and asks for the project once when it is
 * not (Alt+click always asks). While this task's timer runs, it shows Stop.
 */

import { isTaskRunning, readTask, SELECTORS } from '~/lib/clickup';
import type { ClickUpTask } from '~/lib/clickup';
import { send } from '~/lib/messages';
import type { Lookups } from '~/lib/messages';
import { activeTimesheet } from '~/lib/storage';
import { projectPicker, tagPicker } from '~/ui/pickers';
import type { ProjectChoice } from '~/ui/pickers';
import { THEME, esc } from '~/ui/theme';

const BUTTON_STYLES = `
  :host {
    --accent: #16a34a; --accent-soft: #e8f6ec; --stop: #dc2626; --on: #fff;
  }
  @media (prefers-color-scheme: dark) {
    :host { --accent: #22c55e; --accent-soft: #163222; --stop: #ef4444; --on: #07130b; }
  }
  button { display: inline-flex; align-items: center; gap: 5px; height: 24px; margin-left: 6px; padding: 0 10px 0 8px;
    border: 1px solid var(--accent); border-radius: 999px; background: transparent; color: var(--accent);
    font: 600 12px/1 system-ui, -apple-system, sans-serif; cursor: pointer; vertical-align: middle; }
  button:hover { background: var(--accent-soft); }
  button.running { border-color: var(--stop); background: var(--stop); color: #fff; }
  button:disabled { opacity: .6; cursor: default; }
  svg { flex: none; }
  .dot { width: 7px; height: 7px; border-radius: 2px; background: currentColor; }
`;

const DIALOG_STYLES = `
  .overlay { position: fixed; inset: 0; z-index: 2147483646; display: grid; place-items: start center; padding-top: 12vh; background: rgba(0, 0, 0, .35); }
  .dialog { width: 420px; background: var(--kt-bg); border: 1px solid var(--kt-line); border-radius: 14px; box-shadow: var(--kt-shadow); }
  .dialog-head { display: flex; gap: 10px; align-items: center; padding: 14px 16px 6px; }
  .dialog-head img { width: 22px; height: 22px; }
  .dialog-head b { display: block; font-weight: 650; }
  .dialog-head span { display: block; color: var(--kt-soft); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dialog-head div { min-width: 0; }
  .dialog-body { display: grid; gap: 10px; padding: 10px 16px 14px; }
  .dialog-foot { display: flex; justify-content: flex-end; align-items: center; gap: 6px; padding: 0 16px 14px; }
  .error { padding: 8px 12px; background: var(--kt-stop-soft); color: var(--kt-stop); border-radius: 8px; font-size: 13px; }
`;

const HOST_ID = 'kimai-tracker-track';

export default defineContentScript({
  matches: ['https://app.clickup.com/*'],
  main() {
    let current: ClickUpTask | null = null;
    let button: HTMLButtonElement | null = null;
    let lookups: Lookups | null = null;

    const paint = async () => {
      if (!button || !current) return;
      const active = await activeTimesheet.getValue();
      const running = isTaskRunning(active?.description, current.id);
      button.classList.toggle('running', running);
      button.innerHTML = running
        ? '<span class="dot"></span>Stop'
        : '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>Track';
      button.title = running
        ? 'Stop the timer'
        : 'Start a Kimai timer for this task (Alt+click to choose the project)';
    };

    const inject = () => {
      const task = readTask(document);
      const anchor = document.querySelector(SELECTORS.anchor);
      const existing = document.getElementById(HOST_ID);
      if (!task || !anchor) return;
      if (
        existing &&
        existing.dataset['taskId'] === task.id &&
        existing.previousElementSibling === anchor
      ) {
        current = task;
        return;
      }
      existing?.remove();
      const host = document.createElement('span');
      host.id = HOST_ID;
      host.dataset['taskId'] = task.id;
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>${BUTTON_STYLES}</style><button type="button"></button>`;
      button = shadow.querySelector('button');
      button!.addEventListener('click', (ev) => void onClick(ev.altKey));
      anchor.after(host);
      current = task;
      void paint();
    };

    const onClick = async (askFirst: boolean) => {
      // Read again: tags and lists change without the task changing.
      const task = readTask(document) ?? current;
      if (!button || !task) return;
      button.disabled = true;
      try {
        const active = await activeTimesheet.getValue();
        if (isTaskRunning(active?.description, task.id)) {
          await send({ type: 'StopActive' });
          return;
        }
        const resolved = await send({
          type: 'ResolveTask',
          listUrl: task.listUrl,
          tags: task.tags,
        });
        if (resolved.error !== undefined) return alertError(resolved.error);
        const { projectId, activityId, tags, complete } = resolved.data;
        if (complete && !askFirst) {
          const started = await send({
            type: 'StartTask',
            task: {
              taskId: task.id,
              title: task.title,
              listUrl: task.listUrl,
              projectId: projectId!,
              activityId: activityId!,
              tags,
            },
          });
          if (started.error !== undefined) alertError(started.error);
          return;
        }
        await openDialog(
          task,
          projectId !== null && activityId !== null ? { projectId, activityId } : null,
          tags,
        );
      } finally {
        button.disabled = false;
        void paint();
      }
    };

    const alertError = (message: string) => window.alert(`Kimai: ${message}`);

    const openDialog = async (task: ClickUpTask, choice: ProjectChoice | null, tags: string[]) => {
      if (!lookups) {
        const result = await send({ type: 'Lookups' });
        if (result.error !== undefined) return alertError(result.error);
        lookups = result.data;
      }
      const host = document.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>${THEME}${DIALOG_STYLES}</style>
        <div class="kt overlay"><div class="dialog" role="dialog" aria-label="Track time">
          <div class="dialog-head"><img class="kt-logo" src="${browser.runtime.getURL('/icon-48.png')}" alt=""><div><b>Track time</b><span>${esc(task.title)} | #${esc(task.id)}</span></div></div>
          <div class="dialog-body"><div data-project></div><div data-tags></div><div class="error" hidden></div></div>
          <div class="dialog-foot"><button class="kt-link" data-cancel>Cancel</button><button class="kt-btn" data-start>Start</button></div>
        </div></div>`;
      document.body.appendChild(host);
      const close = () => host.remove();

      let picked = choice;
      let pickedTags = tags;
      const project = projectPicker(lookups, choice, (value) => (picked = value));
      shadow.querySelector('[data-project]')!.append(project.el);
      shadow
        .querySelector('[data-tags]')!
        .append(tagPicker(lookups, tags, (value) => (pickedTags = value)).el);

      const start = async () => {
        if (!picked) return project.open();
        const started = await send({
          type: 'StartTask',
          task: {
            taskId: task.id,
            title: task.title,
            listUrl: task.listUrl,
            ...picked,
            tags: pickedTags,
            listTags: pickedTags,
            linkList: true,
          },
        });
        if (started.error !== undefined) {
          const box = shadow.querySelector<HTMLElement>('.error')!;
          box.hidden = false;
          box.textContent = started.error;
          return;
        }
        close();
      };
      shadow.querySelector('[data-cancel]')!.addEventListener('click', close);
      shadow.querySelector('[data-start]')!.addEventListener('click', () => void start());
      shadow.querySelector('.overlay')!.addEventListener('mousedown', (ev) => {
        if (ev.target === ev.currentTarget) close();
      });
      shadow.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Escape') close();
      });
      if (!choice) project.open();
    };

    // ClickUp is a single-page app: the task view comes and goes without a page load.
    let scheduled = 0;
    new MutationObserver(() => {
      if (scheduled) return;
      scheduled = window.setTimeout(() => {
        scheduled = 0;
        inject();
      }, 300);
    }).observe(document.body, { childList: true, subtree: true });
    inject();
    activeTimesheet.watch(() => void paint());
  },
});
