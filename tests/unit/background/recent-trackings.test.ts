/**
 * Tests for ~/lib/recent-trackings — pure logic extracted from background.ts.
 */

import { describe, it, expect } from 'vitest';

import {
  dedupeKey,
  buildRecentTracking,
  mergeRecentTracking,
  filterRecentTrackings,
  truncateRecentTrackings,
  clampMaxRecentTrackings,
} from '~/lib/recent-trackings';
import {
  DEFAULT_MAX_RECENT_TRACKINGS,
  MAX_RECENT_TRACKINGS_HARD_LIMIT,
  MIN_RECENT_TRACKINGS,
} from '~/lib/api/types';
import type { Activity, Project, RecentTracking, TimerTemplate } from '~/lib/api/types';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const PROJECTS: Project[] = [
  {
    id: 1,
    name: 'Website',
    customer: 10,
    comment: null,
    visible: true,
    globalActivities: true,
    color: null,
  },
  {
    id: 2,
    name: 'Mobile App',
    customer: 11,
    comment: null,
    visible: true,
    globalActivities: false,
    color: null,
  },
];

const ACTIVITIES: Activity[] = [
  { id: 100, name: 'Development', project: 1, comment: null, visible: true, color: null },
  { id: 200, name: 'Testing', project: 2, comment: null, visible: true, color: null },
];

function makeTracking(overrides: Partial<RecentTracking> = {}): RecentTracking {
  return {
    projectId: 1,
    projectName: 'Website',
    activityId: 100,
    activityName: 'Development',
    description: 'doing stuff',
    tags: 'tag1,tag2',
    origin: 'manual',
    lastUsed: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<TimerTemplate> = {}): TimerTemplate {
  return {
    id: 'tpl-1',
    name: 'Daily standup',
    customerId: 10,
    customerName: 'Acme',
    projectId: 1,
    projectName: 'Website',
    activityId: 100,
    activityName: 'Development',
    description: 'standup',
    tags: '',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// dedupeKey
// ---------------------------------------------------------------------------

describe('dedupeKey', () => {
  it('returns projectId:activityId:description', () => {
    const t = makeTracking({ projectId: 5, activityId: 42, description: 'hello world' });
    expect(dedupeKey(t)).toBe('5:42:hello world');
  });

  it('handles empty description', () => {
    const t = makeTracking({ description: '' });
    expect(dedupeKey(t)).toBe('1:100:');
  });

  it('produces different keys for different descriptions', () => {
    const a = makeTracking({ description: 'foo' });
    const b = makeTracking({ description: 'bar' });
    expect(dedupeKey(a)).not.toBe(dedupeKey(b));
  });

  it('produces different keys for different projects', () => {
    const a = makeTracking({ projectId: 1 });
    const b = makeTracking({ projectId: 2 });
    expect(dedupeKey(a)).not.toBe(dedupeKey(b));
  });

  it('produces different keys for different activities', () => {
    const a = makeTracking({ activityId: 100 });
    const b = makeTracking({ activityId: 200 });
    expect(dedupeKey(a)).not.toBe(dedupeKey(b));
  });
});

// ---------------------------------------------------------------------------
// buildRecentTracking
// ---------------------------------------------------------------------------

describe('buildRecentTracking', () => {
  const NOW = new Date('2026-03-13T10:00:00.000Z');

  it('resolves project and activity names from cache', () => {
    const result = buildRecentTracking(
      { project: 1, activity: 100, description: 'work', tags: ['a', 'b'] },
      'manual',
      PROJECTS,
      ACTIVITIES,
      NOW,
    );

    expect(result.projectId).toBe(1);
    expect(result.projectName).toBe('Website');
    expect(result.activityId).toBe(100);
    expect(result.activityName).toBe('Development');
    expect(result.description).toBe('work');
    expect(result.tags).toBe('a,b');
    expect(result.origin).toBe('manual');
    expect(result.lastUsed).toBe('2026-03-13T10:00:00.000Z');
  });

  it('falls back to "Project #<id>" when project not in cache', () => {
    const result = buildRecentTracking(
      { project: 999, activity: 100, description: '', tags: [] },
      'template',
      PROJECTS,
      ACTIVITIES,
      NOW,
    );

    expect(result.projectName).toBe('Project #999');
  });

  it('falls back to "Activity #<id>" when activity not in cache', () => {
    const result = buildRecentTracking(
      { project: 1, activity: 777, description: '', tags: [] },
      'issue',
      PROJECTS,
      ACTIVITIES,
      NOW,
    );

    expect(result.activityName).toBe('Activity #777');
  });

  it('converts null description to empty string', () => {
    const result = buildRecentTracking(
      { project: 1, activity: 100, description: null, tags: [] },
      'manual',
      PROJECTS,
      ACTIVITIES,
      NOW,
    );

    expect(result.description).toBe('');
  });

  it('joins tags with comma', () => {
    const result = buildRecentTracking(
      { project: 1, activity: 100, description: '', tags: ['x', 'y', 'z'] },
      'manual',
      PROJECTS,
      ACTIVITIES,
      NOW,
    );

    expect(result.tags).toBe('x,y,z');
  });

  it('produces empty tags string for empty tags array', () => {
    const result = buildRecentTracking(
      { project: 1, activity: 100, description: '', tags: [] },
      'manual',
      PROJECTS,
      ACTIVITIES,
      NOW,
    );

    expect(result.tags).toBe('');
  });

  it('uses current time when no date is provided', () => {
    const before = new Date().toISOString();
    const result = buildRecentTracking(
      { project: 1, activity: 100, description: '', tags: [] },
      'manual',
      PROJECTS,
      ACTIVITIES,
    );
    const after = new Date().toISOString();

    expect(result.lastUsed >= before).toBe(true);
    expect(result.lastUsed <= after).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// mergeRecentTracking
// ---------------------------------------------------------------------------

describe('mergeRecentTracking', () => {
  it('prepends a new entry to an empty list', () => {
    const tracking = makeTracking();
    const result = mergeRecentTracking(tracking, [], DEFAULT_MAX_RECENT_TRACKINGS);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(tracking);
  });

  it('prepends a new entry (most-recent-first)', () => {
    const existing = [makeTracking({ description: 'old' })];
    const newEntry = makeTracking({ description: 'new' });
    const result = mergeRecentTracking(newEntry, existing, DEFAULT_MAX_RECENT_TRACKINGS);

    expect(result).toHaveLength(2);
    expect(result[0]!.description).toBe('new');
    expect(result[1]!.description).toBe('old');
  });

  it('deduplicates by project+activity+description, replacing old entry', () => {
    const old = makeTracking({ lastUsed: '2026-01-01T00:00:00.000Z' });
    const updated = makeTracking({ lastUsed: '2026-03-13T12:00:00.000Z' });

    const result = mergeRecentTracking(updated, [old], DEFAULT_MAX_RECENT_TRACKINGS);

    expect(result).toHaveLength(1);
    expect(result[0]!.lastUsed).toBe('2026-03-13T12:00:00.000Z');
  });

  it('does not deduplicate entries with different descriptions', () => {
    const existing = [makeTracking({ description: 'task A' })];
    const newEntry = makeTracking({ description: 'task B' });

    const result = mergeRecentTracking(newEntry, existing, DEFAULT_MAX_RECENT_TRACKINGS);
    expect(result).toHaveLength(2);
  });

  it('caps the list at the supplied max', () => {
    const max = 5;
    const existing: RecentTracking[] = [];
    for (let i = 0; i < max; i++) {
      existing.push(makeTracking({ description: `task-${i}`, activityId: i }));
    }

    const newEntry = makeTracking({ description: 'overflow', activityId: 999 });
    const result = mergeRecentTracking(newEntry, existing, max);

    expect(result).toHaveLength(max);
    expect(result[0]!.description).toBe('overflow');
    // Last entry from the old list should be dropped
    expect(result.find((t) => t.description === `task-${max - 1}`)).toBeUndefined();
  });

  it('honours a custom (larger) max', () => {
    const max = 12;
    const existing: RecentTracking[] = [];
    for (let i = 0; i < max; i++) {
      existing.push(makeTracking({ description: `task-${i}`, activityId: i }));
    }

    const newEntry = makeTracking({ description: 'overflow', activityId: 999 });
    const result = mergeRecentTracking(newEntry, existing, max);

    expect(result).toHaveLength(max);
    expect(result[0]!.description).toBe('overflow');
    // With max=12 we keep 11 of the old ones plus the new one
    expect(result.find((t) => t.description === 'task-0')).toBeDefined();
    expect(result.find((t) => t.description === `task-${max - 1}`)).toBeUndefined();
  });

  it('when deduplicating + capping, the deduplicated entry moves to front', () => {
    const existing = [
      makeTracking({ description: 'A', activityId: 1 }),
      makeTracking({ description: 'B', activityId: 2 }),
      makeTracking({ description: 'C', activityId: 3 }),
    ];
    // Re-use "C" — it should move to front
    const updated = makeTracking({
      description: 'C',
      activityId: 3,
      lastUsed: '2099-01-01T00:00:00.000Z',
    });

    const result = mergeRecentTracking(updated, existing, DEFAULT_MAX_RECENT_TRACKINGS);

    expect(result).toHaveLength(3);
    expect(result[0]!.description).toBe('C');
    expect(result[0]!.lastUsed).toBe('2099-01-01T00:00:00.000Z');
    expect(result[1]!.description).toBe('A');
    expect(result[2]!.description).toBe('B');
  });

  it('clamps invalid max values to the safe range', () => {
    const existing: RecentTracking[] = [];
    for (let i = 0; i < 5; i++) {
      existing.push(makeTracking({ description: `task-${i}`, activityId: i }));
    }
    const newEntry = makeTracking({ description: 'new', activityId: 999 });

    // 0 or negative max should fall back to the default
    const result = mergeRecentTracking(newEntry, existing, 0);
    expect(result.length).toBeLessThanOrEqual(DEFAULT_MAX_RECENT_TRACKINGS);
    expect(result[0]!.description).toBe('new');
  });
});

// ---------------------------------------------------------------------------
// truncateRecentTrackings
// ---------------------------------------------------------------------------

describe('truncateRecentTrackings', () => {
  it('returns the list unchanged when shorter than max', () => {
    const list = [makeTracking({ description: 'a' }), makeTracking({ description: 'b' })];
    const result = truncateRecentTrackings(list, 5);
    expect(result).toEqual(list);
  });

  it('truncates the tail when list exceeds max', () => {
    const list = [
      makeTracking({ description: 'a', activityId: 1 }),
      makeTracking({ description: 'b', activityId: 2 }),
      makeTracking({ description: 'c', activityId: 3 }),
      makeTracking({ description: 'd', activityId: 4 }),
      makeTracking({ description: 'e', activityId: 5 }),
    ];
    const result = truncateRecentTrackings(list, 3);
    expect(result).toHaveLength(3);
    expect(result[0]!.description).toBe('a');
    expect(result[1]!.description).toBe('b');
    expect(result[2]!.description).toBe('c');
  });

  it('returns the same array reference when no truncation needed', () => {
    const list = [makeTracking()];
    const result = truncateRecentTrackings(list, 10);
    expect(result).toBe(list);
  });

  it('falls back to the default cap for an out-of-range max', () => {
    // 0 is below MIN_RECENT_TRACKINGS → clamp returns DEFAULT_MAX_RECENT_TRACKINGS.
    // We build a list that exceeds the default so truncation is observable.
    const list: RecentTracking[] = [];
    for (let i = 0; i < DEFAULT_MAX_RECENT_TRACKINGS + 3; i++) {
      list.push(makeTracking({ description: `t-${i}`, activityId: i }));
    }
    const result = truncateRecentTrackings(list, 0);
    expect(result).toHaveLength(DEFAULT_MAX_RECENT_TRACKINGS);
  });

  it('clamps a too-large max to the hard limit', () => {
    const list: RecentTracking[] = [];
    for (let i = 0; i < MAX_RECENT_TRACKINGS_HARD_LIMIT + 10; i++) {
      list.push(makeTracking({ description: `t-${i}`, activityId: i }));
    }
    const result = truncateRecentTrackings(list, MAX_RECENT_TRACKINGS_HARD_LIMIT + 100);
    expect(result).toHaveLength(MAX_RECENT_TRACKINGS_HARD_LIMIT);
  });
});

// ---------------------------------------------------------------------------
// clampMaxRecentTrackings
// ---------------------------------------------------------------------------

describe('clampMaxRecentTrackings', () => {
  it('returns the value when within range', () => {
    expect(clampMaxRecentTrackings(10)).toBe(10);
    expect(clampMaxRecentTrackings(MIN_RECENT_TRACKINGS)).toBe(MIN_RECENT_TRACKINGS);
    expect(clampMaxRecentTrackings(MAX_RECENT_TRACKINGS_HARD_LIMIT)).toBe(
      MAX_RECENT_TRACKINGS_HARD_LIMIT,
    );
  });

  it('clamps below MIN to the default', () => {
    expect(clampMaxRecentTrackings(0)).toBe(DEFAULT_MAX_RECENT_TRACKINGS);
    expect(clampMaxRecentTrackings(-5)).toBe(DEFAULT_MAX_RECENT_TRACKINGS);
    expect(clampMaxRecentTrackings(MIN_RECENT_TRACKINGS - 1)).toBe(DEFAULT_MAX_RECENT_TRACKINGS);
  });

  it('clamps above the hard limit', () => {
    expect(clampMaxRecentTrackings(MAX_RECENT_TRACKINGS_HARD_LIMIT + 1)).toBe(
      MAX_RECENT_TRACKINGS_HARD_LIMIT,
    );
    expect(clampMaxRecentTrackings(1_000_000)).toBe(MAX_RECENT_TRACKINGS_HARD_LIMIT);
  });

  it('falls back to default for non-finite / non-integer values', () => {
    expect(clampMaxRecentTrackings(Number.NaN)).toBe(DEFAULT_MAX_RECENT_TRACKINGS);
    expect(clampMaxRecentTrackings(Number.POSITIVE_INFINITY)).toBe(DEFAULT_MAX_RECENT_TRACKINGS);
    expect(clampMaxRecentTrackings(7.5)).toBe(7); // floor non-integers
  });
});

// ---------------------------------------------------------------------------
// filterRecentTrackings
// ---------------------------------------------------------------------------

describe('filterRecentTrackings', () => {
  it('returns all entries when no templates and no issue-origin', () => {
    const trackings = [
      makeTracking({ origin: 'manual' }),
      makeTracking({ origin: 'template', description: 'other' }),
    ];

    const result = filterRecentTrackings(trackings, []);
    expect(result).toHaveLength(2);
  });

  it('excludes entries with origin "issue"', () => {
    const trackings = [
      makeTracking({ origin: 'manual', description: 'keep' }),
      makeTracking({ origin: 'issue', description: 'remove' }),
    ];

    const result = filterRecentTrackings(trackings, []);
    expect(result).toHaveLength(1);
    expect(result[0]!.description).toBe('keep');
  });

  it('excludes entries that match a template (same project + activity + description)', () => {
    const trackings = [
      makeTracking({ projectId: 1, activityId: 100, description: 'standup' }),
      makeTracking({ projectId: 2, activityId: 200, description: 'code review' }),
    ];
    const templates = [makeTemplate({ projectId: 1, activityId: 100, description: 'standup' })];

    const result = filterRecentTrackings(trackings, templates);
    expect(result).toHaveLength(1);
    expect(result[0]!.description).toBe('code review');
  });

  it('does not exclude entries with same project+activity but different description', () => {
    const trackings = [makeTracking({ projectId: 1, activityId: 100, description: 'different' })];
    const templates = [makeTemplate({ projectId: 1, activityId: 100, description: 'standup' })];

    const result = filterRecentTrackings(trackings, templates);
    expect(result).toHaveLength(1);
  });

  it('treats template with undefined description as empty string for matching', () => {
    const trackings = [makeTracking({ projectId: 1, activityId: 100, description: '' })];
    const templates = [makeTemplate({ projectId: 1, activityId: 100, description: undefined })];

    const result = filterRecentTrackings(trackings, templates);
    // description: undefined ?? '' === '', so tracking description '' matches
    expect(result).toHaveLength(0);
  });

  it('returns empty array when all are excluded', () => {
    const trackings = [makeTracking({ origin: 'issue' })];

    const result = filterRecentTrackings(trackings, []);
    expect(result).toHaveLength(0);
  });

  it('returns empty array for empty input', () => {
    const result = filterRecentTrackings([], []);
    expect(result).toHaveLength(0);
  });

  it('applies both filters simultaneously', () => {
    const trackings = [
      makeTracking({ origin: 'issue', description: 'issue-work' }),
      makeTracking({ origin: 'manual', projectId: 1, activityId: 100, description: 'standup' }),
      makeTracking({ origin: 'manual', projectId: 2, activityId: 200, description: 'good one' }),
    ];
    const templates = [makeTemplate({ projectId: 1, activityId: 100, description: 'standup' })];

    const result = filterRecentTrackings(trackings, templates);
    expect(result).toHaveLength(1);
    expect(result[0]!.description).toBe('good one');
  });
});
