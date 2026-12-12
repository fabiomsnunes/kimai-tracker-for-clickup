import { describe, expect, it } from 'vitest';

import {
  dayTitle,
  editedTimes,
  entrySeconds,
  generalActivity,
  groupByDay,
  hms,
  localStamp,
  projectLabels,
  tagString,
  taskDescription,
  tasksOf,
} from '~/lib/tracker';
import type { TrackerActivity, TrackerEntry } from '~/lib/tracker';

const entry = (
  id: number,
  begin: string,
  end: string | null,
  duration: number | null = null,
): TrackerEntry => ({
  id,
  begin,
  end,
  duration,
  description: `entry ${id}`,
  tags: [],
  activity: { id: 1, name: 'Geral', project: null },
  project: { id: 1, name: 'Plano mensal', color: null, customer: { id: 1, name: '2iBi' } },
});

describe('hms', () => {
  it('formats seconds as H:MM:SS', () => {
    expect(hms(0)).toBe('0:00:00');
    expect(hms(3725)).toBe('1:02:05');
    expect(hms(-5)).toBe('0:00:00');
  });
});

describe('localStamp', () => {
  it('writes local time without an offset, as Kimai expects', () => {
    expect(localStamp(new Date(2026, 11, 11, 9, 5, 7))).toBe('2026-12-11T09:05:07');
  });
});

describe('entrySeconds', () => {
  it('uses the stored duration of a finished entry', () => {
    expect(entrySeconds(entry(1, '2026-12-11T09:00:00', '2026-12-11T10:00:00', 3600))).toBe(3600);
  });
  it('counts a running entry up to now', () => {
    const now = new Date(2026, 11, 11, 10, 30, 0);
    const begin = new Date(2026, 11, 11, 10, 0, 0).toISOString();
    expect(entrySeconds(entry(1, begin, null), now)).toBe(1800);
  });
});

describe('groupByDay', () => {
  it('groups by local day, newest day and entry first, with day totals', () => {
    const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
    const days = groupByDay([
      entry(1, at(10, 9), at(10, 10), 3600),
      entry(2, at(11, 9), at(11, 10), 3600),
      entry(3, at(11, 14), at(11, 14), 1800),
    ]);
    expect(days.map((d) => d.day)).toEqual(['2026-12-11', '2026-12-10']);
    expect(days[0]!.entries.map((e) => e.id)).toEqual([3, 2]);
    expect(days[0]!.total).toBe(5400);
  });
});

describe('dayTitle', () => {
  const now = new Date(2026, 11, 11, 12);
  it('names today and yesterday', () => {
    expect(dayTitle('2026-12-11', now)).toBe('Today');
    expect(dayTitle('2026-12-10', now)).toBe('Yesterday');
  });
  it('spells out older days', () => {
    expect(dayTitle('2026-12-08', now)).toBe('Tue, 8 Dec');
  });
});

describe('projectLabels', () => {
  it('adds the ID only where two projects read the same', () => {
    const labels = projectLabels([
      { id: 1, name: 'Plano mensal', customerName: '2iBi', color: null },
      { id: 2, name: 'Plano mensal', customerName: '2iBi', color: null },
      { id: 3, name: 'Tasks', customerName: 'WPlus', color: null },
    ]);
    expect(labels.get(1)).toBe('Plano mensal - 2iBi (#1)');
    expect(labels.get(3)).toBe('Tasks - WPlus');
  });
});

describe('tasksOf and generalActivity', () => {
  const activities: TrackerActivity[] = [
    { id: 1, name: 'Zeta', project: null },
    { id: 2, name: 'Geral', project: null },
    { id: 3, name: 'O2Cash', project: 7 },
    { id: 4, name: 'Other project task', project: 8 },
  ];
  it("lists the project's own tasks first, then the global ones", () => {
    expect(tasksOf(activities, 7).map((a) => a.id)).toEqual([3, 2, 1]);
    expect(tasksOf(activities, null)).toEqual([]);
  });
  it('falls back to the global Geral', () => {
    expect(generalActivity(activities)?.id).toBe(2);
  });
});

describe('tagString', () => {
  it('normalises a typed tag list', () => {
    expect(tagString(' dev, ,support ,')).toBe('dev,support');
  });
});

describe('editedTimes', () => {
  it('keeps begin and end on the chosen day', () => {
    expect(editedTimes('2026-12-11', '09:00', '10:30')).toEqual({
      begin: '2026-12-11T09:00:00',
      end: '2026-12-11T10:30:00',
    });
  });
  it('moves the end to the next day when it crosses midnight', () => {
    expect(editedTimes('2026-12-31', '23:30', '00:15').end).toBe('2027-01-01T00:15:00');
  });
  it('sends no end for a running entry', () => {
    expect(editedTimes('2026-12-11', '09:00', null)).toEqual({ begin: '2026-12-11T09:00:00' });
  });
});

describe('taskDescription', () => {
  it('matches the ClickUp tab title', () => {
    expect(taskDescription('Fix the checkout', '86c1abcd')).toBe('Fix the checkout | #86c1abcd');
  });
});
