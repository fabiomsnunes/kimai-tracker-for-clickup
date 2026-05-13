/**
 * Validation utilities for settings export/import data.
 *
 * Extracted into a standalone module so it can be unit-tested without
 * depending on DOM or browser extension APIs.
 */

import type { SettingsExportData } from './types';

// ---------------------------------------------------------------------------
// Required top-level keys
// ---------------------------------------------------------------------------

const REQUIRED_KEYS: ReadonlyArray<keyof SettingsExportData> = [
  'exportVersion',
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

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validate that a parsed JSON value looks like a valid {@link SettingsExportData}.
 *
 * @returns An error description string if the data is invalid, or `null` if
 *   validation passes.
 */
export function validateExportData(data: unknown): string | null {
  if (data === null || typeof data !== 'object') {
    return 'File does not contain a valid JSON object.';
  }

  const obj = data as Record<string, unknown>;

  if (obj['exportVersion'] !== 1) {
    return `Unsupported export version: ${String(obj['exportVersion'] ?? 'missing')}`;
  }

  for (const key of REQUIRED_KEYS) {
    if (!(key in obj)) {
      return `Missing required field: "${key}"`;
    }
  }

  if (typeof obj['exportedAt'] !== 'string') {
    return 'Invalid "exportedAt": expected a string.';
  }
  if (typeof obj['kimaiBaseUrl'] !== 'string') {
    return 'Invalid "kimaiBaseUrl": expected a string.';
  }
  if (typeof obj['profileRepositoryUrl'] !== 'string') {
    return 'Invalid "profileRepositoryUrl": expected a string.';
  }
  if (typeof obj['widgetVisible'] !== 'boolean') {
    return 'Invalid "widgetVisible": expected a boolean.';
  }
  if (typeof obj['debugMode'] !== 'boolean') {
    return 'Invalid "debugMode": expected a boolean.';
  }
  if (!Array.isArray(obj['timerTemplates'])) {
    return 'Invalid "timerTemplates": expected an array.';
  }
  if (!Array.isArray(obj['installedProfiles'])) {
    return 'Invalid "installedProfiles": expected an array.';
  }
  if (!Array.isArray(obj['urlPatterns'])) {
    return 'Invalid "urlPatterns": expected an array.';
  }
  if (!Array.isArray(obj['lastUsedTags'])) {
    return 'Invalid "lastUsedTags": expected an array.';
  }
  if (typeof obj['debugProfileYaml'] !== 'string') {
    return 'Invalid "debugProfileYaml": expected a string.';
  }
  if (typeof obj['debugMatchDomain'] !== 'string') {
    return 'Invalid "debugMatchDomain": expected a string.';
  }
  if ('descriptionTemplate' in obj && typeof obj['descriptionTemplate'] !== 'string') {
    return 'Invalid "descriptionTemplate": expected a string.';
  }
  if ('recentTrackings' in obj && !Array.isArray(obj['recentTrackings'])) {
    return 'Invalid "recentTrackings": expected an array.';
  }
  if ('maxRecentTrackings' in obj) {
    const value = obj['maxRecentTrackings'];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return 'Invalid "maxRecentTrackings": expected a finite number.';
    }
  }

  return null;
}
