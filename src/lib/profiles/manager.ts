/**
 * Profile manager — handles downloading, installing, updating, and matching
 * platform profiles. Runs in the background service worker context.
 */

import {
  installedProfiles,
  profileRepositoryUrl,
  debugMode,
  debugProfileYaml,
  debugMatchDomain,
} from '~/lib/storage';

import { parseProfileYaml, parseRegistryYaml } from './parser';
import type { InstalledProfile, ProfileDefinition, ProfileRegistryEntry } from './types';

const LOG_PREFIX = '[kimai-bp:profiles]';
const FETCH_TIMEOUT_MS = 15_000;

// ---------------------------------------------------------------------------
// Fetch helpers
// ---------------------------------------------------------------------------

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${String(response.status)}: ${response.statusText}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timeoutId);
  }
}

// ---------------------------------------------------------------------------
// Registry operations
// ---------------------------------------------------------------------------

/** Fetch the profile registry from the repository. */
export async function fetchRegistry(): Promise<ProfileRegistryEntry[]> {
  const baseUrl = await profileRepositoryUrl.getValue();
  const registryUrl = `${baseUrl}/registry.yaml`;

  console.log(`${LOG_PREFIX} Fetching registry from ${registryUrl}`);
  const yamlContent = await fetchText(registryUrl);
  return parseRegistryYaml(yamlContent);
}

// ---------------------------------------------------------------------------
// Profile download / install
// ---------------------------------------------------------------------------

/** Download and install a profile from the repository by its registry entry. */
export async function downloadProfile(entry: ProfileRegistryEntry): Promise<InstalledProfile> {
  const baseUrl = await profileRepositoryUrl.getValue();
  const profileUrl = `${baseUrl}/${entry.filename}`;

  console.log(`${LOG_PREFIX} Downloading profile "${entry.id}" from ${profileUrl}`);
  const yamlContent = await fetchText(profileUrl);
  const definition = parseProfileYaml(yamlContent);

  // Verify the downloaded profile matches the registry entry
  if (definition.id !== entry.id) {
    throw new Error(
      `Profile ID mismatch: registry says "${entry.id}" but YAML contains "${definition.id}"`,
    );
  }

  const installed: InstalledProfile = {
    definition,
    enabled: true,
    customDomains: [],
    lastUpdated: new Date().toISOString(),
  };

  // Add to installed profiles (replace if already exists)
  const current = await installedProfiles.getValue();
  const filtered = current.filter((p) => p.definition.id !== definition.id);
  filtered.push(installed);
  await installedProfiles.setValue(filtered);

  console.log(`${LOG_PREFIX} Installed profile "${definition.id}" v${definition.profileVersion}`);
  return installed;
}

/** Install a profile from a raw ProfileDefinition (e.g., parsed locally). */
export async function installProfileFromDefinition(
  definition: ProfileDefinition,
): Promise<InstalledProfile> {
  const installed: InstalledProfile = {
    definition,
    enabled: true,
    customDomains: [],
    lastUpdated: new Date().toISOString(),
  };

  const current = await installedProfiles.getValue();
  const filtered = current.filter((p) => p.definition.id !== definition.id);
  filtered.push(installed);
  await installedProfiles.setValue(filtered);

  return installed;
}

// ---------------------------------------------------------------------------
// Profile update
// ---------------------------------------------------------------------------

/** Check for and apply updates to all installed profiles. Returns IDs of updated profiles. */
export async function checkForUpdates(): Promise<string[]> {
  const registry = await fetchRegistry();
  const current = await installedProfiles.getValue();
  const updatedIds: string[] = [];

  for (const installed of current) {
    const registryEntry = registry.find((r) => r.id === installed.definition.id);
    if (!registryEntry) {
      // Profile no longer in registry — skip
      continue;
    }

    if (registryEntry.profileVersion !== installed.definition.profileVersion) {
      console.log(
        `${LOG_PREFIX} Update available for "${installed.definition.id}": ` +
          `v${installed.definition.profileVersion} -> v${registryEntry.profileVersion}`,
      );

      try {
        const baseUrl = await profileRepositoryUrl.getValue();
        const profileUrl = `${baseUrl}/${registryEntry.filename}`;
        const yamlContent = await fetchText(profileUrl);
        const newDefinition = parseProfileYaml(yamlContent);

        // Preserve user customizations (enabled state, custom domains)
        installed.definition = newDefinition;
        installed.lastUpdated = new Date().toISOString();
        updatedIds.push(installed.definition.id);

        console.log(
          `${LOG_PREFIX} Updated profile "${installed.definition.id}" to v${newDefinition.profileVersion}`,
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          `${LOG_PREFIX} Failed to update profile "${installed.definition.id}": ${message}`,
        );
      }
    }
  }

  if (updatedIds.length > 0) {
    await installedProfiles.setValue(current);
  }

  return updatedIds;
}

// ---------------------------------------------------------------------------
// Profile removal
// ---------------------------------------------------------------------------

/** Remove an installed profile by its ID. */
export async function removeProfile(profileId: string): Promise<void> {
  const current = await installedProfiles.getValue();
  const filtered = current.filter((p) => p.definition.id !== profileId);

  if (filtered.length === current.length) {
    throw new Error(`Profile "${profileId}" is not installed`);
  }

  await installedProfiles.setValue(filtered);
  console.log(`${LOG_PREFIX} Removed profile "${profileId}"`);
}

// ---------------------------------------------------------------------------
// Profile enable/disable
// ---------------------------------------------------------------------------

/** Toggle the enabled state of an installed profile. */
export async function toggleProfile(profileId: string, enabled: boolean): Promise<void> {
  const current = await installedProfiles.getValue();
  const profile = current.find((p) => p.definition.id === profileId);

  if (!profile) {
    throw new Error(`Profile "${profileId}" is not installed`);
  }

  profile.enabled = enabled;
  await installedProfiles.setValue(current);
  console.log(`${LOG_PREFIX} Profile "${profileId}" ${enabled ? 'enabled' : 'disabled'}`);
}

// ---------------------------------------------------------------------------
// Custom domain management
// ---------------------------------------------------------------------------

/** Add a custom domain to an installed profile. */
export async function addCustomDomain(profileId: string, domain: string): Promise<void> {
  const current = await installedProfiles.getValue();
  const profile = current.find((p) => p.definition.id === profileId);

  if (!profile) {
    throw new Error(`Profile "${profileId}" is not installed`);
  }

  const normalizedDomain = domain.toLowerCase().trim();
  if (!normalizedDomain) {
    throw new Error('Domain cannot be empty');
  }

  if (profile.customDomains.includes(normalizedDomain)) {
    return; // Already added
  }

  profile.customDomains.push(normalizedDomain);
  await installedProfiles.setValue(current);
  console.log(`${LOG_PREFIX} Added custom domain "${normalizedDomain}" to profile "${profileId}"`);
}

/** Remove a custom domain from an installed profile. */
export async function removeCustomDomain(profileId: string, domain: string): Promise<void> {
  const current = await installedProfiles.getValue();
  const profile = current.find((p) => p.definition.id === profileId);

  if (!profile) {
    throw new Error(`Profile "${profileId}" is not installed`);
  }

  const normalizedDomain = domain.toLowerCase().trim();
  profile.customDomains = profile.customDomains.filter((d) => d !== normalizedDomain);
  await installedProfiles.setValue(current);
  console.log(
    `${LOG_PREFIX} Removed custom domain "${normalizedDomain}" from profile "${profileId}"`,
  );
}

// ---------------------------------------------------------------------------
// Domain matching — find the profile for a given hostname
// ---------------------------------------------------------------------------

/**
 * Find the installed profile that matches a given hostname.
 * Checks both built-in domains and user-added custom domains.
 * Only returns enabled profiles.
 */
export async function findProfileForDomain(
  hostname: string,
): Promise<InstalledProfile | undefined> {
  const current = await installedProfiles.getValue();
  const normalizedHostname = hostname.toLowerCase();

  return current.find((profile) => {
    if (!profile.enabled) return false;

    const allDomains = [...profile.definition.domains, ...profile.customDomains];
    return allDomains.some((domain) => {
      const normalizedDomain = domain.toLowerCase();
      // Match exact hostname or hostname ending with .domain
      return (
        normalizedHostname === normalizedDomain ||
        normalizedHostname.endsWith(`.${normalizedDomain}`)
      );
    });
  });
}

/**
 * Get all installed profiles. Used for the management UI.
 */
export async function getInstalledProfiles(): Promise<InstalledProfile[]> {
  return installedProfiles.getValue();
}

// ---------------------------------------------------------------------------
// Debug profile
// ---------------------------------------------------------------------------

/** Check whether debug mode is currently enabled. */
export async function isDebugMode(): Promise<boolean> {
  return debugMode.getValue();
}

/** Toggle debug mode on or off. */
export async function setDebugMode(enabled: boolean): Promise<void> {
  await debugMode.setValue(enabled);
  console.log(`${LOG_PREFIX} Debug mode ${enabled ? 'enabled' : 'disabled'}`);
}

/** Save the debug profile YAML content. */
export async function saveDebugProfileYaml(yaml: string): Promise<void> {
  await debugProfileYaml.setValue(yaml);
}

/** Get the debug profile YAML content. */
export async function getDebugProfileYaml(): Promise<string> {
  return debugProfileYaml.getValue();
}

/** Save the debug match domain. */
export async function saveDebugMatchDomain(domain: string): Promise<void> {
  await debugMatchDomain.setValue(domain.toLowerCase().trim());
}

/** Get the debug match domain. */
export async function getDebugMatchDomain(): Promise<string> {
  return debugMatchDomain.getValue();
}

/**
 * Parse the saved debug profile YAML into an InstalledProfile.
 * Returns null if debug mode is off, the YAML is empty, or parsing fails.
 * When an error occurs, returns the error message instead.
 */
export async function getDebugProfile(): Promise<
  { profile: InstalledProfile; error?: undefined } | { profile?: undefined; error: string } | null
> {
  const enabled = await debugMode.getValue();
  if (!enabled) return null;

  const yaml = await debugProfileYaml.getValue();
  if (!yaml.trim()) return null;

  try {
    const definition = parseProfileYaml(yaml);
    const domain = await debugMatchDomain.getValue();

    // Override the profile's domains with the debug match domain if set
    if (domain) {
      definition.domains = [domain, ...definition.domains];
    }

    return {
      profile: {
        definition,
        enabled: true,
        customDomains: [],
        lastUpdated: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to parse debug profile' };
  }
}

/**
 * Find the profile for a domain, checking the debug profile first.
 * The debug profile takes priority over all installed profiles when debug mode is active.
 */
export async function findProfileForDomainWithDebug(
  hostname: string,
): Promise<{ profile: InstalledProfile | undefined; isDebug: boolean }> {
  // Check debug profile first
  const debugResult = await getDebugProfile();
  if (debugResult && 'profile' in debugResult && debugResult.profile) {
    const debugProfile = debugResult.profile;
    const normalizedHostname = hostname.toLowerCase();
    const allDomains = debugProfile.definition.domains;

    const matches = allDomains.some((domain) => {
      const normalizedDomain = domain.toLowerCase();
      return (
        normalizedHostname === normalizedDomain ||
        normalizedHostname.endsWith(`.${normalizedDomain}`)
      );
    });

    if (matches) {
      console.log(`${LOG_PREFIX} Debug profile matched for "${hostname}"`);
      return { profile: debugProfile, isDebug: true };
    }
  }

  // Fall back to installed profiles
  const profile = await findProfileForDomain(hostname);
  return { profile, isDebug: false };
}
