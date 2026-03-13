/**
 * Tests for ~/lib/recent-trackings — pure logic extracted from background.ts.
 */

import { describe, it, expect } from 'vitest';

import {
  dedupeKey,
  buildRecentTracking,
  mergeRecentTracking,
  filterRecentTrackings,
} from '~/lib/recent-trackings';
import { MAX_RECENT_TRACKINGS } from '~/lib/api/types';
import type { Activity, Project, RecentTracking, TimerTemplate } from '~/lib/api/types';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const PROJECTS: Project[] = [
  { id: 1, name: 'Website', customer: 10, comment: null, visible: true, globalActivities: true, color: null },
  { id: 2, name: 'Mobile App', customer: 11, comment: null, visible: true, globalActivities: false, color: null },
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
    const result = mergeRecentTracking(tracking, []);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(tracking);
  });

  it('prepends a new entry (most-recent-first)', () => {
    const existing = [makeTracking({ description: 'old' })];
    const newEntry = makeTracking({ description: 'new' });
    const result = mergeRecentTracking(newEntry, existing);

    expect(result).toHaveLength(2);
    expect(result[0]!.description).toBe('new');
    expect(result[1]!.description).toBe('old');
  });

  it('deduplicates by project+activity+description, replacing old entry', () => {
    const old = makeTracking({ lastUsed: '2026-01-01T00:00:00.000Z' });
    const updated = makeTracking({ lastUsed: '2026-03-13T12:00:00.000Z' });

    const result = mergeRecentTracking(updated, [old]);

    expect(result).toHaveLength(1);
    expect(result[0]!.lastUsed).toBe('2026-03-13T12:00:00.000Z');
  });

  it('does not deduplicate entries with different descriptions', () => {
    const existing = [makeTracking({ description: 'task A' })];
    const newEntry = makeTracking({ description: 'task B' });

    const result = mergeRecentTracking(newEntry, existing);
    expect(result).toHaveLength(2);
  });

  it('caps the list at MAX_RECENT_TRACKINGS', () => {
    const existing: RecentTracking[] = [];
    for (let i = 0; i < MAX_RECENT_TRACKINGS; i++) {
      existing.push(makeTracking({ description: `task-${i}`, activityId: i }));
    }

    const newEntry = makeTracking({ description: 'overflow', activityId: 999 });
    const result = mergeRecentTracking(newEntry, existing);

    expect(result).toHaveLength(MAX_RECENT_TRACKINGS);
    expect(result[0]!.description).toBe('overflow');
    // Last entry from the old list should be dropped
    expect(result.find((t) => t.description === `task-${MAX_RECENT_TRACKINGS - 1}`)).toBeUndefined();
  });

  it('when deduplicating + capping, the deduplicated entry moves to front', () => {
    const existing = [
      makeTracking({ description: 'A', activityId: 1 }),
      makeTracking({ description: 'B', activityId: 2 }),
      makeTracking({ description: 'C', activityId: 3 }),
    ];
    // Re-use "C" — it should move to front
    const updated = makeTracking({ description: 'C', activityId: 3, lastUsed: '2099-01-01T00:00:00.000Z' });

    const result = mergeRecentTracking(updated, existing);

    expect(result).toHaveLength(3);
    expect(result[0]!.description).toBe('C');
    expect(result[0]!.lastUsed).toBe('2099-01-01T00:00:00.000Z');
    expect(result[1]!.description).toBe('A');
    expect(result[2]!.description).toBe('B');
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
    const templates = [
      makeTemplate({ projectId: 1, activityId: 100, description: 'standup' }),
    ];

    const result = filterRecentTrackings(trackings, templates);
    expect(result).toHaveLength(1);
    expect(result[0]!.description).toBe('code review');
  });

  it('does not exclude entries with same project+activity but different description', () => {
    const trackings = [
      makeTracking({ projectId: 1, activityId: 100, description: 'different' }),
    ];
    const templates = [
      makeTemplate({ projectId: 1, activityId: 100, description: 'standup' }),
    ];

    const result = filterRecentTrackings(trackings, templates);
    expect(result).toHaveLength(1);
  });

  it('treats template with undefined description as empty string for matching', () => {
    const trackings = [
      makeTracking({ projectId: 1, activityId: 100, description: '' }),
    ];
    const templates = [
      makeTemplate({ projectId: 1, activityId: 100, description: undefined }),
    ];

    const result = filterRecentTrackings(trackings, templates);
    // description: undefined ?? '' === '', so tracking description '' matches
    expect(result).toHaveLength(0);
  });

  it('returns empty array when all are excluded', () => {
    const trackings = [
      makeTracking({ origin: 'issue' }),
    ];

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
    const templates = [
      makeTemplate({ projectId: 1, activityId: 100, description: 'standup' }),
    ];

    const result = filterRecentTrackings(trackings, templates);
    expect(result).toHaveLength(1);
    expect(result[0]!.description).toBe('good one');
  });
});
