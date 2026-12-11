/**
 * Background service worker: the only place that talks to Kimai. Keeps the
 * running timer in storage (the Track buttons and the toolbar icon follow it)
 * and caches the projects, tasks and tags the pickers list.
 */

import { ALLOWED_PATHS, request } from '~/lib/api';
import type { Activity, ApiResult, Project, Timesheet } from '~/lib/api';
import type { Lookups, Message, Resolved, Responses, TaskStart } from '~/lib/messages';
import { findByMeta, matchTags, pickActivity } from '~/lib/resolve';
import type { RecentTimesheet } from '~/lib/resolve';
import { DEFAULT_META_FIELD, activeTimesheet, kimaiMetaField, listChoices } from '~/lib/storage';
import { localStamp, taskDescription } from '~/lib/tracker';

const LOOKUPS_TTL_MS = 5 * 60_000;

export default defineBackground(() => {
  let lookupsCache: {
    at: number;
    data: Lookups;
    projects: Project[];
    activities: Activity[];
  } | null = null;

  async function refreshActive(): Promise<void> {
    const result = await request<Timesheet[]>('GET', '/timesheets/active');
    if (result.data) await activeTimesheet.setValue(result.data[0] ?? null);
  }

  async function loadLookups(fresh = false) {
    if (!fresh && lookupsCache && Date.now() - lookupsCache.at < LOOKUPS_TTL_MS)
      return lookupsCache;
    const [projects, activities, tags] = await Promise.all([
      request<Project[]>('GET', '/projects', { visible: 1 }),
      request<Activity[]>('GET', '/activities', { visible: 1 }),
      request<(string | { name: string })[]>('GET', '/tags'),
    ]);
    const error = projects.error ?? activities.error ?? tags.error;
    if (error !== undefined) throw new Error(error);
    lookupsCache = {
      at: Date.now(),
      projects: projects.data!,
      activities: activities.data!,
      data: {
        projects: projects.data!.map((p) => ({
          id: p.id,
          name: p.name,
          customerName: p.parentTitle ?? '',
          color: p.color,
        })),
        activities: activities.data!.map((a) => ({ id: a.id, name: a.name, project: a.project })),
        tags: tags.data!.map((t) => (typeof t === 'string' ? t : t.name)).sort(),
      },
    };
    return lookupsCache;
  }

  /** Project and task for a ClickUp list: what was picked for it before, else the Kimai meta field. */
  async function resolveTask(listUrl: string | null, pageTags: string[]): Promise<Resolved> {
    const lookups = await loadLookups();
    let tags = matchTags(pageTags, lookups.data.tags);
    let projectId: number | null = null;
    let activityId: number | null = null;

    const remembered = listUrl
      ? (await listChoices.getValue()).find((c) => c.pattern === listUrl)
      : undefined;
    if (remembered && lookups.projects.some((p) => p.id === remembered.settings.projectId)) {
      projectId = remembered.settings.projectId;
      activityId = remembered.settings.activityId;
      // The task's own tags describe the work better; the list's are the fallback.
      if (!tags.length) tags = matchTags(remembered.settings.tags ?? [], lookups.data.tags);
    } else if (listUrl) {
      const field = (await kimaiMetaField.getValue()).trim() || DEFAULT_META_FIELD;
      const match = findByMeta(lookups.projects, lookups.activities, field, listUrl);
      if (match) {
        projectId = match.projectId;
        activityId = match.activityId;
        if (activityId === null) {
          const recent = await request<RecentTimesheet[]>('GET', '/timesheets', {
            size: 50,
            orderBy: 'begin',
            order: 'DESC',
          });
          const usable = lookups.activities.filter(
            (a) => a.project === null || a.project === match.projectId,
          );
          activityId = pickActivity(usable, recent.data ?? [], match.projectId);
        }
      }
    }
    return { projectId, activityId, tags, complete: projectId !== null && activityId !== null };
  }

  async function startTask(task: TaskStart): Promise<ApiResult<Timesheet>> {
    const result = await request<Timesheet>('POST', '/timesheets', undefined, {
      begin: localStamp(new Date()),
      project: task.projectId,
      activity: task.activityId,
      description: taskDescription(task.title, task.taskId),
      tags: task.tags.join(','),
    });
    if (result.data) {
      await activeTimesheet.setValue(result.data);
      if (task.listUrl) {
        const choices = await listChoices.getValue();
        const previous = choices.find((c) => c.pattern === task.listUrl);
        const listTags = task.listTags ?? previous?.settings.tags;
        await listChoices.setValue([
          ...choices.filter((c) => c !== previous),
          {
            pattern: task.listUrl,
            settings: {
              projectId: task.projectId,
              activityId: task.activityId,
              ...(listTags ? { tags: listTags } : {}),
            },
          },
        ]);
      }
    }
    return result;
  }

  async function handle(message: Message): Promise<Responses[Message['type']]> {
    try {
      switch (message.type) {
        case 'Api': {
          const writesLookup = message.method !== 'GET' && !message.path.startsWith('/timesheets');
          if (!ALLOWED_PATHS.test(message.path) || writesLookup) {
            return { error: `Not allowed: ${message.method} ${message.path}` };
          }
          const result = await request(message.method, message.path, message.params, message.body);
          if (message.method !== 'GET') await refreshActive();
          return result;
        }
        case 'Lookups':
          return { data: (await loadLookups(message.fresh)).data };
        case 'ResolveTask':
          return { data: await resolveTask(message.listUrl, message.tags) };
        case 'StartTask':
          return await startTask(message.task);
        case 'StopActive': {
          const active = await activeTimesheet.getValue();
          if (active) await request('PATCH', `/timesheets/${active.id}/stop`);
          await refreshActive();
          return { data: null };
        }
        case 'TestConnection': {
          const result = await request<{ version?: string }>('GET', '/ping');
          return result.error !== undefined ? result : { data: 'Connected' };
        }
      }
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Something went wrong' };
    }
  }

  browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    void handle(message).then(sendResponse);
    return true;
  });

  const setIcon = (running: boolean) => {
    const prefix = running ? 'icon-active' : 'icon';
    void browser.action.setIcon({
      path: Object.fromEntries([16, 32, 48, 128].map((size) => [size, `/${prefix}-${size}.png`])),
    });
  };
  activeTimesheet.watch((entry) => setIcon(entry !== null));
  void activeTimesheet.getValue().then((entry) => setIcon(entry !== null));

  // A timer started or stopped in Kimai itself shows up within a minute.
  browser.alarms.create('refreshActive', { periodInMinutes: 1 });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'refreshActive') void refreshActive();
  });
  void refreshActive();
});
