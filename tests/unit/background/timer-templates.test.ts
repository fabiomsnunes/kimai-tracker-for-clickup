/**
 * Tests for ~/lib/timer-templates — pure CRUD logic extracted from background.ts.
 */

import { describe, it, expect } from 'vitest';

import { upsertTimerTemplate, deleteTimerTemplate } from '~/lib/timer-templates';
import type { TimerTemplate } from '~/lib/api/types';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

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
// upsertTimerTemplate
// ---------------------------------------------------------------------------

describe('upsertTimerTemplate', () => {
  it('appends a new template to an empty list', () => {
    const tpl = makeTemplate();
    const result = upsertTimerTemplate([], tpl);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(tpl);
  });

  it('appends a new template to the end of existing list', () => {
    const existing = [makeTemplate({ id: 'a', name: 'First' })];
    const newTpl = makeTemplate({ id: 'b', name: 'Second' });

    const result = upsertTimerTemplate(existing, newTpl);

    expect(result).toHaveLength(2);
    expect(result[0]!.id).toBe('a');
    expect(result[1]!.id).toBe('b');
  });

  it('replaces an existing template with the same id (in-place update)', () => {
    const existing = [
      makeTemplate({ id: 'a', name: 'Old name' }),
      makeTemplate({ id: 'b', name: 'Other' }),
    ];
    const updated = makeTemplate({ id: 'a', name: 'New name' });

    const result = upsertTimerTemplate(existing, updated);

    expect(result).toHaveLength(2);
    expect(result[0]!.name).toBe('New name');
    expect(result[1]!.name).toBe('Other');
  });

  it('preserves the position of the updated template', () => {
    const existing = [
      makeTemplate({ id: 'a' }),
      makeTemplate({ id: 'b' }),
      makeTemplate({ id: 'c' }),
    ];
    const updated = makeTemplate({ id: 'b', name: 'Updated B' });

    const result = upsertTimerTemplate(existing, updated);

    expect(result).toHaveLength(3);
    expect(result[0]!.id).toBe('a');
    expect(result[1]!.id).toBe('b');
    expect(result[1]!.name).toBe('Updated B');
    expect(result[2]!.id).toBe('c');
  });

  it('does not mutate the original array', () => {
    const existing = [makeTemplate({ id: 'a', name: 'Original' })];
    const updated = makeTemplate({ id: 'a', name: 'Modified' });

    const result = upsertTimerTemplate(existing, updated);

    expect(result).not.toBe(existing);
    expect(existing[0]!.name).toBe('Original');
    expect(result[0]!.name).toBe('Modified');
  });

  it('does not mutate the original array when appending', () => {
    const existing = [makeTemplate({ id: 'a' })];
    const newTpl = makeTemplate({ id: 'b' });

    const result = upsertTimerTemplate(existing, newTpl);

    expect(result).not.toBe(existing);
    expect(existing).toHaveLength(1);
    expect(result).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// deleteTimerTemplate
// ---------------------------------------------------------------------------

describe('deleteTimerTemplate', () => {
  it('removes the template with the given id', () => {
    const existing = [
      makeTemplate({ id: 'a', name: 'First' }),
      makeTemplate({ id: 'b', name: 'Second' }),
    ];

    const result = deleteTimerTemplate(existing, 'a');

    expect(result).toHaveLength(1);
    expect(result[0]!.id).toBe('b');
  });

  it('returns an empty array when the only template is deleted', () => {
    const existing = [makeTemplate({ id: 'only' })];
    const result = deleteTimerTemplate(existing, 'only');
    expect(result).toHaveLength(0);
  });

  it('returns the same list (by value) when id is not found', () => {
    const existing = [makeTemplate({ id: 'a' }), makeTemplate({ id: 'b' })];
    const result = deleteTimerTemplate(existing, 'nonexistent');

    expect(result).toHaveLength(2);
    expect(result[0]!.id).toBe('a');
    expect(result[1]!.id).toBe('b');
  });

  it('returns empty array for empty input', () => {
    const result = deleteTimerTemplate([], 'any');
    expect(result).toHaveLength(0);
  });

  it('does not mutate the original array', () => {
    const existing = [makeTemplate({ id: 'a' }), makeTemplate({ id: 'b' })];
    const result = deleteTimerTemplate(existing, 'a');

    expect(result).not.toBe(existing);
    expect(existing).toHaveLength(2);
    expect(result).toHaveLength(1);
  });

  it('only removes the first matching id (ids should be unique, but verify filter removes all)', () => {
    // In practice IDs are unique, but filter removes all matches anyway
    const existing = [
      makeTemplate({ id: 'dup', name: 'First' }),
      makeTemplate({ id: 'dup', name: 'Second' }),
      makeTemplate({ id: 'other', name: 'Keep' }),
    ];

    const result = deleteTimerTemplate(existing, 'dup');

    expect(result).toHaveLength(1);
    expect(result[0]!.name).toBe('Keep');
  });
});
