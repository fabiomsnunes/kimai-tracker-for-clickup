/**
 * Unit tests for storage definitions.
 *
 * Verifies that storage items are defined with correct keys and defaults.
 */

import { describe, it, expect, vi } from 'vitest';

// Mock @wxt-dev/storage
vi.mock('@wxt-dev/storage', () => {
  const items = new Map<string, unknown>();

  return {
    storage: {
      defineItem: <T>(key: string, options: { defaultValue: T }) => {
        items.set(key, options.defaultValue);
        return {
          key,
          defaultValue: options.defaultValue,
          getValue: vi.fn().mockResolvedValue(options.defaultValue),
          setValue: vi.fn().mockResolvedValue(undefined),
          watch: vi.fn().mockReturnValue(() => {}),
        };
      },
    },
  };
});

import {
  kimaiBaseUrl,
  kimaiMetaField,
  kimaiApiToken,
  cachedCustomers,
  cachedProjects,
  cachedActivities,
  activeTimesheet,
  widgetVisible,
  installedProfiles,
  profileRepositoryUrl,
  debugMode,
  debugProfileYaml,
  debugMatchDomain,
  descriptionTemplate,
  urlPatterns,
  lastUsedTags,
  timerTemplates,
  recentTrackings,
  pinBannerDismissed,
  templatesExpanded,
  recentExpanded,
} from '~/lib/storage';

describe('Storage definitions', () => {
  it('should define kimaiBaseUrl with empty string default', async () => {
    const value = await kimaiBaseUrl.getValue();
    expect(value).toBe('');
  });

  it('should default kimaiMetaField to clickup_lists', async () => {
    expect(await kimaiMetaField.getValue()).toBe('clickup_lists');
  });

  it('should define kimaiApiToken with empty string default', async () => {
    const value = await kimaiApiToken.getValue();
    expect(value).toBe('');
  });

  it('should define cachedCustomers with empty array default', async () => {
    const value = await cachedCustomers.getValue();
    expect(value).toEqual([]);
  });

  it('should define cachedProjects with empty array default', async () => {
    const value = await cachedProjects.getValue();
    expect(value).toEqual([]);
  });

  it('should define cachedActivities with empty array default', async () => {
    const value = await cachedActivities.getValue();
    expect(value).toEqual([]);
  });

  it('should define activeTimesheet with null default', async () => {
    const value = await activeTimesheet.getValue();
    expect(value).toBeNull();
  });

  it('should define widgetVisible with true default', async () => {
    const value = await widgetVisible.getValue();
    expect(value).toBe(true);
  });

  it('should define installedProfiles with empty array default', async () => {
    const value = await installedProfiles.getValue();
    expect(value).toEqual([]);
  });

  it('should default profileRepositoryUrl to the profiles in this repository', async () => {
    const value = await profileRepositoryUrl.getValue();
    expect(value).toContain('fabiomsnunes/kimai-tracker-for-clickup');
    expect(value).toContain('/profiles');
  });

  it('should define debugMode with false default', async () => {
    const value = await debugMode.getValue();
    expect(value).toBe(false);
  });

  it('should define debugProfileYaml with empty string default', async () => {
    const value = await debugProfileYaml.getValue();
    expect(value).toBe('');
  });

  it('should define debugMatchDomain with empty string default', async () => {
    const value = await debugMatchDomain.getValue();
    expect(value).toBe('');
  });

  it('should define descriptionTemplate with default template', async () => {
    const value = await descriptionTemplate.getValue();
    expect(value).toBe('{{ issueId }} {{ issueTitle }}');
  });

  it('should define urlPatterns with empty array default', async () => {
    const value = await urlPatterns.getValue();
    expect(value).toEqual([]);
  });

  it('should define lastUsedTags with empty array default', async () => {
    const value = await lastUsedTags.getValue();
    expect(value).toEqual([]);
  });

  it('should define timerTemplates with empty array default', async () => {
    const value = await timerTemplates.getValue();
    expect(value).toEqual([]);
  });

  it('should define recentTrackings with empty array default', async () => {
    const value = await recentTrackings.getValue();
    expect(value).toEqual([]);
  });

  it('should define pinBannerDismissed with false default', async () => {
    const value = await pinBannerDismissed.getValue();
    expect(value).toBe(false);
  });

  it('should define templatesExpanded with true default', async () => {
    const value = await templatesExpanded.getValue();
    expect(value).toBe(true);
  });

  it('should define recentExpanded with true default', async () => {
    const value = await recentExpanded.getValue();
    expect(value).toBe(true);
  });
});
