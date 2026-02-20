/**
 * Unit tests for settings export/import validation.
 *
 * Tests the validateExportData function that checks whether a parsed
 * JSON object conforms to the SettingsExportData schema.
 */

import { describe, it, expect } from 'vitest';

import { validateExportData } from '~/lib/storage/validation';

import type { SettingsExportData } from '~/lib/storage/types';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** A minimal valid export data object. */
function makeValidExport(overrides?: Partial<SettingsExportData>): SettingsExportData {
  return {
    exportVersion: 1,
    exportedAt: '2026-02-20T10:00:00.000Z',
    kimaiBaseUrl: 'https://kimai.example.com',
    profileRepositoryUrl: 'https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/raw/main/profiles',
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('validateExportData', () => {
  it('should accept a valid export data object', () => {
    const data = makeValidExport();
    expect(validateExportData(data)).toBeNull();
  });

  it('should accept valid data with populated arrays', () => {
    const data = makeValidExport({
      timerTemplates: [
        {
          id: 'abc-123',
          name: 'Stand-up',
          customerId: 1,
          customerName: 'ACME',
          projectId: 2,
          projectName: 'Internal',
          activityId: 3,
          activityName: 'Meeting',
          description: 'Daily stand-up',
          tags: 'internal,meeting',
        },
      ],
      lastUsedTags: ['internal', 'meeting'],
      debugProfileYaml: 'id: test\nname: Test',
      debugMatchDomain: 'example.com',
    });
    expect(validateExportData(data)).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // Null / non-object
  // ---------------------------------------------------------------------------

  it('should reject null', () => {
    expect(validateExportData(null)).toBe('File does not contain a valid JSON object.');
  });

  it('should reject a string', () => {
    expect(validateExportData('hello')).toBe('File does not contain a valid JSON object.');
  });

  it('should reject a number', () => {
    expect(validateExportData(42)).toBe('File does not contain a valid JSON object.');
  });

  it('should reject undefined', () => {
    expect(validateExportData(undefined)).toBe('File does not contain a valid JSON object.');
  });

  it('should reject an array', () => {
    expect(validateExportData([])).toContain('Unsupported export version');
  });

  // ---------------------------------------------------------------------------
  // Export version
  // ---------------------------------------------------------------------------

  it('should reject missing exportVersion', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    delete data['exportVersion'];
    expect(validateExportData(data)).toContain('Unsupported export version');
  });

  it('should reject exportVersion !== 1', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['exportVersion'] = 2;
    expect(validateExportData(data)).toContain('Unsupported export version: 2');
  });

  it('should reject exportVersion of wrong type', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['exportVersion'] = '1';
    expect(validateExportData(data)).toContain('Unsupported export version');
  });

  // ---------------------------------------------------------------------------
  // Missing required fields
  // ---------------------------------------------------------------------------

  const requiredFields: Array<keyof SettingsExportData> = [
    'exportedAt',
    'kimaiBaseUrl',
    'profileRepositoryUrl',
    'widgetVisible',
    'debugMode',
    'timerTemplates',
    'installedProfiles',
    'urlPatterns',
    'lastUsedTags',
    'debugProfileYaml',
    'debugMatchDomain',
  ];

  for (const field of requiredFields) {
    it(`should reject when "${field}" is missing`, () => {
      const data = makeValidExport() as unknown as Record<string, unknown>;
      delete data[field];
      const error = validateExportData(data);
      expect(error).not.toBeNull();
      expect(error).toContain(field);
    });
  }

  // ---------------------------------------------------------------------------
  // Wrong types
  // ---------------------------------------------------------------------------

  it('should reject kimaiBaseUrl as number', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['kimaiBaseUrl'] = 123;
    expect(validateExportData(data)).toContain('"kimaiBaseUrl"');
  });

  it('should reject profileRepositoryUrl as boolean', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['profileRepositoryUrl'] = true;
    expect(validateExportData(data)).toContain('"profileRepositoryUrl"');
  });

  it('should reject widgetVisible as string', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['widgetVisible'] = 'true';
    expect(validateExportData(data)).toContain('"widgetVisible"');
  });

  it('should reject debugMode as number', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['debugMode'] = 0;
    expect(validateExportData(data)).toContain('"debugMode"');
  });

  it('should reject timerTemplates as string', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['timerTemplates'] = '[]';
    expect(validateExportData(data)).toContain('"timerTemplates"');
  });

  it('should reject installedProfiles as object', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['installedProfiles'] = {};
    expect(validateExportData(data)).toContain('"installedProfiles"');
  });

  it('should reject urlPatterns as null', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['urlPatterns'] = null;
    expect(validateExportData(data)).toContain('"urlPatterns"');
  });

  it('should reject lastUsedTags as string', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['lastUsedTags'] = 'tag1,tag2';
    expect(validateExportData(data)).toContain('"lastUsedTags"');
  });

  it('should reject debugProfileYaml as number', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['debugProfileYaml'] = 42;
    expect(validateExportData(data)).toContain('"debugProfileYaml"');
  });

  it('should reject debugMatchDomain as boolean', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['debugMatchDomain'] = false;
    expect(validateExportData(data)).toContain('"debugMatchDomain"');
  });

  it('should reject exportedAt as number', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['exportedAt'] = Date.now();
    expect(validateExportData(data)).toContain('"exportedAt"');
  });

  // ---------------------------------------------------------------------------
  // Edge cases
  // ---------------------------------------------------------------------------

  it('should accept empty strings for string fields', () => {
    const data = makeValidExport({
      kimaiBaseUrl: '',
      profileRepositoryUrl: '',
      debugProfileYaml: '',
      debugMatchDomain: '',
      exportedAt: '',
    });
    expect(validateExportData(data)).toBeNull();
  });

  it('should accept extra unknown fields (forward-compatible)', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['futureField'] = 'something new';
    data['anotherNewThing'] = 42;
    expect(validateExportData(data)).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // Recent trackings (optional field)
  // ---------------------------------------------------------------------------

  it('should accept valid data with recentTrackings array', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['recentTrackings'] = [
      {
        projectId: 1,
        projectName: 'Internal',
        activityId: 2,
        activityName: 'Meeting',
        description: 'Stand-up',
        tags: 'internal',
        origin: 'manual',
        lastUsed: '2026-02-20T10:00:00.000Z',
      },
    ];
    expect(validateExportData(data)).toBeNull();
  });

  it('should accept valid data without recentTrackings (backward compat)', () => {
    const data = makeValidExport();
    expect(validateExportData(data)).toBeNull();
  });

  it('should reject recentTrackings when not an array', () => {
    const data = makeValidExport() as unknown as Record<string, unknown>;
    data['recentTrackings'] = 'not-an-array';
    expect(validateExportData(data)).toContain('"recentTrackings"');
  });
});
