/**
 * YAML profile parser — validates and parses platform profile YAML files
 * into typed ProfileDefinition objects.
 */

import yaml from 'js-yaml';

import type { ProfileDefinition, ProfileRegistryEntry, ProfileSelectors } from './types';

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function requireString(obj: Record<string, unknown>, key: string, context: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${context}: "${key}" must be a non-empty string`);
  }
  return value.trim();
}

function optionalString(obj: Record<string, unknown>, key: string): string | undefined {
  const value = obj[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  return value.trim() || undefined;
}

// ---------------------------------------------------------------------------
// Version range parsing — backward-compatible with legacy `platformVersion`
// ---------------------------------------------------------------------------

/**
 * Parse platform version range from a YAML object.
 *
 * Supports two formats:
 * - **New**: `platformVersionMin` (required) + `platformVersionMax` (optional)
 * - **Legacy**: `platformVersion` → mapped to `platformVersionMin`
 *
 * At least one of `platformVersionMin` or `platformVersion` must be present.
 */
function parseVersionRange(
  raw: Record<string, unknown>,
  context: string,
): { platformVersionMin: string; platformVersionMax: string | undefined } {
  const versionMin = optionalString(raw, 'platformVersionMin');
  const versionMax = optionalString(raw, 'platformVersionMax');
  const legacyVersion = optionalString(raw, 'platformVersion');

  if (versionMin) {
    return { platformVersionMin: versionMin, platformVersionMax: versionMax };
  }

  if (legacyVersion) {
    // Legacy format: single platformVersion → treat as minimum
    return { platformVersionMin: legacyVersion, platformVersionMax: versionMax };
  }

  throw new Error(
    `${context}: either "platformVersionMin" or "platformVersion" must be a non-empty string`,
  );
}

// ---------------------------------------------------------------------------
// Parse selectors
// ---------------------------------------------------------------------------

function parseSingleSelectorSet(raw: unknown, profileId: string, index?: number): ProfileSelectors {
  const label = index !== undefined ? `selectors[${String(index)}]` : 'selectors';
  const ctx = `Profile "${profileId}" ${label}`;

  if (!isRecord(raw)) {
    throw new Error(`${ctx}: must be an object`);
  }

  return {
    context: optionalString(raw, 'context'),
    platformVersion: optionalString(raw, 'platformVersion'),
    isSupported: requireString(raw, 'isSupported', ctx),
    issueId: requireString(raw, 'issueId', ctx),
    issueTitle: requireString(raw, 'issueTitle', ctx),
    itemContainer: optionalString(raw, 'itemContainer'),
    widgetAnchor: optionalString(raw, 'widgetAnchor'),
    contextUrl: optionalString(raw, 'contextUrl'),
    tags: optionalString(raw, 'tags'),
  };
}

/**
 * Parse the `selectors` field from a profile YAML.
 *
 * Accepts two formats:
 * - **Object** (legacy): a single selector set → wrapped in an array
 * - **Array**: multiple selector sets, one per page context
 */
function parseSelectors(raw: unknown, profileId: string): ProfileSelectors[] {
  if (raw === undefined || raw === null) {
    throw new Error(`Profile "${profileId}": "selectors" must be an object or array`);
  }

  if (Array.isArray(raw)) {
    if (raw.length === 0) {
      throw new Error(`Profile "${profileId}": "selectors" array must not be empty`);
    }
    return raw.map((entry: unknown, i: number) => parseSingleSelectorSet(entry, profileId, i));
  }

  // Legacy single-object format — wrap in array
  return [parseSingleSelectorSet(raw, profileId)];
}

// ---------------------------------------------------------------------------
// Parse a single profile definition from YAML content
// ---------------------------------------------------------------------------

/** Parse a YAML string into a validated ProfileDefinition. */
export function parseProfileYaml(yamlContent: string): ProfileDefinition {
  const raw = yaml.load(yamlContent);

  if (!isRecord(raw)) {
    throw new Error('Profile YAML must be a mapping (object) at the top level');
  }

  const id = requireString(raw, 'id', 'Profile');
  const name = requireString(raw, 'name', `Profile "${id}"`);
  const platform = requireString(raw, 'platform', `Profile "${id}"`);
  const profileVersion = requireString(raw, 'profileVersion', `Profile "${id}"`);
  const description = requireString(raw, 'description', `Profile "${id}"`);

  // Version range: new schema uses platformVersionMin/platformVersionMax,
  // legacy schema uses a single platformVersion (mapped to platformVersionMin).
  const { platformVersionMin, platformVersionMax } = parseVersionRange(raw, `Profile "${id}"`);

  if (!isStringArray(raw['domains'])) {
    throw new Error(`Profile "${id}": "domains" must be an array of strings`);
  }
  const domains = raw['domains'];

  if (domains.length === 0) {
    throw new Error(`Profile "${id}": "domains" must contain at least one domain`);
  }

  const selectors = parseSelectors(raw['selectors'], id);

  return {
    id,
    name,
    platform,
    platformVersionMin,
    platformVersionMax,
    profileVersion,
    description,
    domains,
    selectors,
  };
}

// ---------------------------------------------------------------------------
// Parse the profile registry YAML
// ---------------------------------------------------------------------------

/** Parse the registry.yaml file into an array of ProfileRegistryEntry objects. */
export function parseRegistryYaml(yamlContent: string): ProfileRegistryEntry[] {
  const raw = yaml.load(yamlContent);

  if (!isRecord(raw)) {
    throw new Error('Registry YAML must be a mapping (object) at the top level');
  }

  const profiles = raw['profiles'];
  if (!Array.isArray(profiles)) {
    throw new Error('Registry YAML must contain a "profiles" array');
  }

  return profiles.map((entry: unknown, index: number) => {
    if (!isRecord(entry)) {
      throw new Error(`Registry entry ${String(index)} must be an object`);
    }

    const id = requireString(entry, 'id', `Registry entry ${String(index)}`);
    const { platformVersionMin, platformVersionMax } = parseVersionRange(
      entry,
      `Registry entry "${id}"`,
    );

    return {
      id,
      name: requireString(entry, 'name', `Registry entry "${id}"`),
      description: requireString(entry, 'description', `Registry entry "${id}"`),
      profileVersion: requireString(entry, 'profileVersion', `Registry entry "${id}"`),
      platform: requireString(entry, 'platform', `Registry entry "${id}"`),
      platformVersionMin,
      platformVersionMax,
      domains: isStringArray(entry['domains']) ? entry['domains'] : [],
      filename: requireString(entry, 'filename', `Registry entry "${id}"`),
    };
  });
}
