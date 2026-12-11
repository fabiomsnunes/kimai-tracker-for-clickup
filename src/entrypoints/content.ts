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
  button { display: inline-flex; align-items: center; gap: 5px; height: 24px; margin-left: 6px; padding: 0 9px;
    border: 1px solid #03a9f4; border-radius: 4px; background: #fff; color: #0288d1;
    font: 500 12px/1 Roboto, system-ui, sans-serif; cursor: pointer; vertical-align: middle; }
  button:hover { background: #e1f5fe; }
  button.running { border-color: #f44336; background: #f44336; color: #fff; }
  button:disabled { opacity: .6; cursor: default; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
`;

const DIALOG_STYLES = `
  .overlay { position: fixed; inset: 0; z-index: 2147483646; display: grid; place-items: start center; padding-top: 12vh; background: rgba(0, 0, 0, .25); }
  .dialog { width: 420px; background: var(--kt-bg); border: 1px solid var(--kt-line); box-shadow: 0 12px 40px rgba(0, 0, 0, .25); }
  .dialog-head { padding: 12px 16px; background: #fff; border-bottom: 1px dashed var(--kt-line); }
  .dialog-head b { display: block; font-weight: 500; color: var(--kt-blue); }
  .dialog-head span { display: block; margin-top: 2px; color: #555; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dialog-body { display: grid; gap: 10px; padding: 14px 16px; }
  .dialog-foot { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 0 16px 14px; }
  .error { padding: 8px 12px; background: #fdecea; color: #b71c1c; font-size: 13px; }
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
      button.innerHTML = running ? '<span class="dot"></span>Stop' : '&#9654; Track';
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
          <div class="dialog-head"><b>Track time</b><span>${esc(task.title)} | #${esc(task.id)}</span></div>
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
