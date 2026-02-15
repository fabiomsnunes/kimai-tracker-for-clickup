/**
 * Unit tests for URL pattern matching logic.
 *
 * Tests the pattern generation, lookup, and save/update functionality
 * used to remember customer/project/activity settings per URL.
 */

import { describe, it, expect } from 'vitest';

import {
  generatePatterns,
  getSavePattern,
  findMatchingPattern,
  savePatternSettings,
} from '~/lib/patterns/matcher';
import type { UrlPatternEntry, TrackingSettings } from '~/lib/patterns/types';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const SAMPLE_SETTINGS: TrackingSettings = {
  customerId: 1,
  customerName: 'Acme Corp',
  projectId: 10,
  projectName: 'Website Redesign',
  activityId: 100,
  activityName: 'Development',
};

const SAMPLE_SETTINGS_2: TrackingSettings = {
  customerId: 2,
  customerName: 'Beta Inc',
  projectId: 20,
  projectName: 'Mobile App',
  activityId: 200,
  activityName: 'Testing',
};

// ---------------------------------------------------------------------------
// generatePatterns
// ---------------------------------------------------------------------------

describe('generatePatterns', () => {
  it('should generate patterns walking up the path for a deep URL', () => {
    const patterns = generatePatterns('https://gitlab.com/group/project/-/issues/42');
    expect(patterns).toEqual([
      'https://gitlab.com/group/project/-/issues',
      'https://gitlab.com/group/project/-',
      'https://gitlab.com/group/project',
      'https://gitlab.com/group',
      'https://gitlab.com',
    ]);
  });

  it('should handle URLs with only one path segment', () => {
    const patterns = generatePatterns('https://example.com/page');
    expect(patterns).toEqual(['https://example.com']);
  });

  it('should return only the origin for root URLs', () => {
    const patterns = generatePatterns('https://example.com/');
    expect(patterns).toEqual(['https://example.com']);
  });

  it('should return only the origin for URLs without a path', () => {
    const patterns = generatePatterns('https://example.com');
    expect(patterns).toEqual(['https://example.com']);
  });

  it('should strip trailing slashes', () => {
    const patterns = generatePatterns('https://example.com/a/b/');
    expect(patterns).toEqual(['https://example.com/a', 'https://example.com']);
  });

  it('should ignore query parameters and fragments', () => {
    const patterns = generatePatterns(
      'https://gitlab.com/group/project/-/issues/42?tab=activity#note_123',
    );
    expect(patterns).toEqual([
      'https://gitlab.com/group/project/-/issues',
      'https://gitlab.com/group/project/-',
      'https://gitlab.com/group/project',
      'https://gitlab.com/group',
      'https://gitlab.com',
    ]);
  });

  it('should return empty array for invalid URLs', () => {
    const patterns = generatePatterns('not-a-url');
    expect(patterns).toEqual([]);
  });

  it('should handle http URLs', () => {
    const patterns = generatePatterns('http://localhost:3000/app/tasks/5');
    expect(patterns).toEqual([
      'http://localhost:3000/app/tasks',
      'http://localhost:3000/app',
      'http://localhost:3000',
    ]);
  });
});

// ---------------------------------------------------------------------------
// getSavePattern
// ---------------------------------------------------------------------------

describe('getSavePattern', () => {
  it('should return the most specific pattern (last segment removed)', () => {
    expect(getSavePattern('https://gitlab.com/group/project/-/issues/42')).toBe(
      'https://gitlab.com/group/project/-/issues',
    );
  });

  it('should return origin for single-segment paths', () => {
    expect(getSavePattern('https://example.com/page')).toBe('https://example.com');
  });

  it('should return origin for root URLs', () => {
    expect(getSavePattern('https://example.com/')).toBe('https://example.com');
  });
});

// ---------------------------------------------------------------------------
// findMatchingPattern
// ---------------------------------------------------------------------------

describe('findMatchingPattern', () => {
  const storedPatterns: UrlPatternEntry[] = [
    {
      pattern: 'https://gitlab.com/group/project/-/issues',
      settings: SAMPLE_SETTINGS,
      lastUsed: '2026-01-01T00:00:00.000Z',
    },
    {
      pattern: 'https://gitlab.com/group',
      settings: SAMPLE_SETTINGS_2,
      lastUsed: '2026-01-01T00:00:00.000Z',
    },
  ];

  it('should find the most specific matching pattern', () => {
    const result = findMatchingPattern(
      'https://gitlab.com/group/project/-/issues/42',
      storedPatterns,
    );
    expect(result).not.toBeNull();
    expect(result!.pattern).toBe('https://gitlab.com/group/project/-/issues');
    expect(result!.settings).toEqual(SAMPLE_SETTINGS);
  });

  it('should fall back to a less specific pattern when exact prefix is not stored', () => {
    // URL: /group/project/-/merge_requests/7 → first candidate is /group/project/-/merge_requests
    // That's not stored. Next is /group/project/-. Not stored. Then /group/project. Not stored.
    // Then /group — that IS stored.
    const result = findMatchingPattern(
      'https://gitlab.com/group/project/-/merge_requests/7',
      storedPatterns,
    );
    expect(result).not.toBeNull();
    expect(result!.pattern).toBe('https://gitlab.com/group');
    expect(result!.settings).toEqual(SAMPLE_SETTINGS_2);
  });

  it('should return null when no patterns match', () => {
    const result = findMatchingPattern('https://other-site.com/tasks/1', storedPatterns);
    expect(result).toBeNull();
  });

  it('should return null for empty stored patterns', () => {
    const result = findMatchingPattern('https://gitlab.com/group/project/-/issues/42', []);
    expect(result).toBeNull();
  });

  it('should match domain-level patterns', () => {
    const patterns: UrlPatternEntry[] = [
      {
        pattern: 'https://gitlab.com',
        settings: SAMPLE_SETTINGS,
        lastUsed: '2026-01-01T00:00:00.000Z',
      },
    ];
    const result = findMatchingPattern('https://gitlab.com/anything/deep/path/42', patterns);
    expect(result).not.toBeNull();
    expect(result!.pattern).toBe('https://gitlab.com');
  });
});

// ---------------------------------------------------------------------------
// savePatternSettings
// ---------------------------------------------------------------------------

describe('savePatternSettings', () => {
  it('should add a new pattern to an empty list', () => {
    const result = savePatternSettings([], 'https://example.com/issues', SAMPLE_SETTINGS);
    expect(result).toHaveLength(1);
    expect(result[0]!.pattern).toBe('https://example.com/issues');
    expect(result[0]!.settings).toEqual(SAMPLE_SETTINGS);
    expect(result[0]!.lastUsed).toBeTruthy();
  });

  it('should replace an existing pattern with the same key', () => {
    const existing: UrlPatternEntry[] = [
      {
        pattern: 'https://example.com/issues',
        settings: SAMPLE_SETTINGS,
        lastUsed: '2026-01-01T00:00:00.000Z',
      },
    ];

    const result = savePatternSettings(existing, 'https://example.com/issues', SAMPLE_SETTINGS_2);
    expect(result).toHaveLength(1);
    expect(result[0]!.settings).toEqual(SAMPLE_SETTINGS_2);
  });

  it('should not remove other patterns when adding a new one', () => {
    const existing: UrlPatternEntry[] = [
      {
        pattern: 'https://example.com/project-a',
        settings: SAMPLE_SETTINGS,
        lastUsed: '2026-01-01T00:00:00.000Z',
      },
    ];

    const result = savePatternSettings(
      existing,
      'https://example.com/project-b',
      SAMPLE_SETTINGS_2,
    );
    expect(result).toHaveLength(2);
    expect(result.find((p) => p.pattern === 'https://example.com/project-a')).toBeTruthy();
    expect(result.find((p) => p.pattern === 'https://example.com/project-b')).toBeTruthy();
  });

  it('should set a valid ISO timestamp as lastUsed', () => {
    const result = savePatternSettings([], 'https://example.com/test', SAMPLE_SETTINGS);
    const date = new Date(result[0]!.lastUsed);
    expect(date.getTime()).not.toBeNaN();
  });
});

// ---------------------------------------------------------------------------
// deletePattern (simulates DeleteUrlPattern background handler logic)
// ---------------------------------------------------------------------------

describe('deletePattern', () => {
  const stored: UrlPatternEntry[] = [
    {
      pattern: 'https://example.com/group/project',
      settings: SAMPLE_SETTINGS,
      lastUsed: '2026-01-01T00:00:00.000Z',
    },
    {
      pattern: 'https://example.com/group',
      settings: SAMPLE_SETTINGS_2,
      lastUsed: '2026-01-02T00:00:00.000Z',
    },
  ];

  it('should remove a pattern by key', () => {
    const result = stored.filter((e) => e.pattern !== 'https://example.com/group/project');
    expect(result).toHaveLength(1);
    expect(result[0]!.pattern).toBe('https://example.com/group');
  });

  it('should leave other patterns intact', () => {
    const result = stored.filter((e) => e.pattern !== 'https://example.com/group');
    expect(result).toHaveLength(1);
    expect(result[0]!.pattern).toBe('https://example.com/group/project');
    expect(result[0]!.settings).toEqual(SAMPLE_SETTINGS);
  });

  it('should return all patterns when key does not match', () => {
    const result = stored.filter((e) => e.pattern !== 'https://nonexistent.com');
    expect(result).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// copyUpstream (simulates CopyUrlPatternUp background handler logic)
// ---------------------------------------------------------------------------

describe('copyUpstream', () => {
  const stored: UrlPatternEntry[] = [
    {
      pattern: 'https://example.com/customer/project/issues',
      settings: SAMPLE_SETTINGS,
      lastUsed: '2026-01-01T00:00:00.000Z',
    },
  ];

  it('should copy settings from a specific pattern to a less specific one', () => {
    const source = stored.find((e) => e.pattern === 'https://example.com/customer/project/issues');
    expect(source).toBeTruthy();

    const result = savePatternSettings(stored, 'https://example.com/customer', source!.settings);
    expect(result).toHaveLength(2);

    const copied = result.find((e) => e.pattern === 'https://example.com/customer');
    expect(copied).toBeTruthy();
    expect(copied!.settings).toEqual(SAMPLE_SETTINGS);
  });

  it('should overwrite an existing target pattern', () => {
    const withExisting: UrlPatternEntry[] = [
      ...stored,
      {
        pattern: 'https://example.com/customer',
        settings: SAMPLE_SETTINGS_2,
        lastUsed: '2026-01-01T00:00:00.000Z',
      },
    ];

    const source = withExisting.find(
      (e) => e.pattern === 'https://example.com/customer/project/issues',
    );
    const result = savePatternSettings(
      withExisting,
      'https://example.com/customer',
      source!.settings,
    );

    // Should still have 2 entries (source + overwritten target), not 3
    expect(result).toHaveLength(2);

    const target = result.find((e) => e.pattern === 'https://example.com/customer');
    expect(target!.settings).toEqual(SAMPLE_SETTINGS); // overwritten with source settings
  });

  it('should generate correct upstream targets using generatePatterns', () => {
    // Given a stored pattern, generatePatterns produces valid parent patterns
    const targets = generatePatterns('https://example.com/customer/project/issues');
    expect(targets).toEqual([
      'https://example.com/customer/project',
      'https://example.com/customer',
      'https://example.com',
    ]);
  });

  it('should return no upstream targets for domain-root patterns', () => {
    // A domain-root pattern has no parents
    const targets = generatePatterns('https://example.com');
    expect(targets).toEqual(['https://example.com']);
    // The only "target" is itself, which is not a valid upstream
  });
});
