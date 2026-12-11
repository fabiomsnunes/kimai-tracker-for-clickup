import { describe, expect, it } from 'vitest';
import {
  contextKeys,
  editedMeta,
  findByMeta,
  listIdOf,
  listLinks,
  matchTags,
  metaHolds,
  pickActivity,
} from '~/lib/resolve';
import type { Activity, Project } from '~/lib/api';
import type { RecentTimesheet } from '~/lib/resolve';

const LIST = 'https://app.clickup.com/9000001/v/li/12345678';
const project = (
  id: number,
  meta?: string,
): Project & { metaFields: { name: string; value: string | null }[] } => ({
  id,
  name: `P${id}`,
  customer: 1,
  color: null,
  metaFields: meta === undefined ? [] : [{ name: 'clickup_lists', value: meta }],
});
const activity = (id: number, projectId: number | null, meta?: string) => ({
  id,
  name: `A${id}`,
  project: projectId,
  color: null,
  metaFields: meta === undefined ? [] : [{ name: 'clickup_lists', value: meta }],
});
// Shaped like Kimai's /api/timesheets/recent, which nests project and activity.
const entry = (projectId: number, activityId: number): RecentTimesheet => ({
  id: 1,
  begin: '',
  end: null,
  description: null,
  project: { id: projectId },
  activity: { id: activityId },
  tags: [],
});

describe('contextKeys', () => {
  it('gives the URL and its last segment', () => {
    expect(contextKeys(LIST)).toEqual([LIST, '12345678']);
  });
  it('keeps plain text as is', () => {
    expect(contextKeys('Website')).toEqual(['Website']);
  });
});

describe('metaHolds', () => {
  it('finds an ID among several separated values', () => {
    expect(
      metaHolds([{ name: 'clickup_lists', value: '1, 12345678\n99' }], 'clickup_lists', [
        '12345678',
      ]),
    ).toBe(true);
  });
  it('does not match a partial ID', () => {
    expect(
      metaHolds([{ name: 'clickup_lists', value: '123456780' }], 'clickup_lists', ['12345678']),
    ).toBe(false);
  });
});

describe('findByMeta', () => {
  it('prefers an activity listing the context over its project', () => {
    const match = findByMeta(
      [project(61, '12345678')],
      [activity(28, 61, '12345678')],
      'clickup_lists',
      LIST,
    );
    expect(match).toEqual({ projectId: 61, activityId: 28 });
  });
  it('falls back to the project with no activity', () => {
    expect(findByMeta([project(10, '12345678')], [], 'clickup_lists', LIST)).toEqual({
      projectId: 10,
      activityId: null,
    });
  });
  it('returns null when nothing lists the context', () => {
    expect(findByMeta([project(10, '1')], [], 'clickup_lists', LIST)).toBeNull();
  });
});

describe('pickActivity', () => {
  const acts: Activity[] = [activity(43, null), activity(28, 61)];
  it('uses the activity last used on the project', () => {
    expect(pickActivity(acts, [entry(5, 1), entry(61, 28)], 61)).toBe(28);
  });
  it('uses the only activity there is', () => {
    expect(pickActivity([activity(43, null)], [], 10)).toBe(43);
  });
  it('leaves a real choice to the user', () => {
    expect(pickActivity(acts, [], 61)).toBeNull();
  });
});

describe('matchTags', () => {
  it('keeps the tags Kimai has, in its spelling', () => {
    expect(matchTags(['Bug', 'client-review', 'internal'], ['bug', 'internal', 'dev'])).toEqual([
      'bug',
      'internal',
    ]);
  });
});

describe('list links', () => {
  const meta = (value: string) => [{ name: 'clickup_lists', value }];
  const projects = [
    {
      id: 1,
      name: 'Plano mensal',
      customer: 1,
      metaFields: meta('111, https://app.clickup.com/9/v/li/222'),
    },
    { id: 2, name: 'Tasks', customer: 2, metaFields: meta('333') },
  ] as Project[];
  const activities = [
    { id: 10, name: 'Reqwest', project: 1, metaFields: meta('444,333') },
    { id: 11, name: 'Geral', project: null, metaFields: meta('555') },
  ] as Activity[];

  it('reads list IDs from URLs and bare IDs', () => {
    expect(listIdOf('https://app.clickup.com/2450702/v/li/6201045')).toBe('6201045');
    expect(listIdOf(' 6201045 ')).toBe('6201045');
    expect(listIdOf('https://app.clickup.com/t/86abc')).toBeNull();
  });

  it('lists every link once, a task link before its project, never a shared task', () => {
    expect(listLinks(projects, activities, 'clickup_lists')).toEqual([
      { listId: '444', projectId: 1, activityId: 10 },
      { listId: '333', projectId: 1, activityId: 10 },
      { listId: '111', projectId: 1, activityId: null },
      { listId: '222', projectId: 1, activityId: null },
    ]);
  });

  it('adds and removes a list, and says when nothing changes', () => {
    expect(editedMeta(meta('111,222'), 'clickup_lists', '333', true)).toBe('111,222,333');
    expect(
      editedMeta(meta('111, https://app.clickup.com/9/v/li/222'), 'clickup_lists', '222', false),
    ).toBe('111');
    expect(editedMeta(meta('111'), 'clickup_lists', '222', false)).toBeNull();
    expect(editedMeta(undefined, 'clickup_lists', '9', true)).toBe('9');
  });
});
