/**
 * Tests for ~/lib/storage/validation — settings export/import validation.
 *
 * Focuses on the `maxRecentTrackings` optional field added for #38, plus
 * coverage of existing required-field handling to guard against regressions.
 */

import { describe, it, expect } from 'vitest';

import { validateExportData } from '~/lib/storage/validation';
import type { SettingsExportData } from '~/lib/storage/types';

// ---------------------------------------------------------------------------
// A minimal valid export payload — used as a base for negative tests.
// ---------------------------------------------------------------------------

function makeValidExport(overrides: Partial<SettingsExportData> = {}): SettingsExportData {
  return {
    exportVersion: 1,
    exportedAt: '2026-05-13T10:00:00.000Z',
    kimaiBaseUrl: 'https://kimai.example.com',
    profileRepositoryUrl: 'https://example.com/profiles',
    widgetVisible: true,
    debugMode: false,
    timerTemplates: [],
    installedProfiles: [],
    urlPatterns: [],
    lastUsedTags: [],
    debugProfileYaml: '',
    debugMatchDomain: '',
    ...overrides,
  };
}

describe('validateExportData', () => {
  it('accepts a minimal valid payload', () => {
    expect(validateExportData(makeValidExport())).toBeNull();
  });

  it('rejects non-objects', () => {
    expect(validateExportData(null)).toMatch(/valid JSON object/);
    expect(validateExportData('string')).toMatch(/valid JSON object/);
    expect(validateExportData(42)).toMatch(/valid JSON object/);
  });

  it('rejects wrong exportVersion', () => {
    const err = validateExportData({ ...makeValidExport(), exportVersion: 2 });
    expect(err).toMatch(/Unsupported export version/);
  });

  it('reports missing required field', () => {
    const obj = makeValidExport() as unknown as Record<string, unknown>;
    delete obj['kimaiBaseUrl'];
    expect(validateExportData(obj)).toMatch(/Missing required field: "kimaiBaseUrl"/);
  });

  // ─── maxRecentTrackings (new in #38) ────────────────────────────────

  it('accepts payload without maxRecentTrackings (backward compatibility)', () => {
    const obj = makeValidExport() as unknown as Record<string, unknown>;
    expect('maxRecentTrackings' in obj).toBe(false);
    expect(validateExportData(obj)).toBeNull();
  });

  it('accepts an integer maxRecentTrackings', () => {
    expect(validateExportData(makeValidExport({ maxRecentTrackings: 10 }))).toBeNull();
    expect(validateExportData(makeValidExport({ maxRecentTrackings: 3 }))).toBeNull();
    expect(validateExportData(makeValidExport({ maxRecentTrackings: 50 }))).toBeNull();
  });

  it('rejects non-number maxRecentTrackings', () => {
    const err = validateExportData({
      ...makeValidExport(),
      maxRecentTrackings: 'ten' as unknown as number,
    });
    expect(err).toMatch(/maxRecentTrackings/);
  });

  it('rejects non-finite maxRecentTrackings', () => {
    expect(validateExportData({ ...makeValidExport(), maxRecentTrackings: Number.NaN })).toMatch(
      /maxRecentTrackings/,
    );
    expect(
      validateExportData({
        ...makeValidExport(),
        maxRecentTrackings: Number.POSITIVE_INFINITY,
      }),
    ).toMatch(/maxRecentTrackings/);
  });
});
