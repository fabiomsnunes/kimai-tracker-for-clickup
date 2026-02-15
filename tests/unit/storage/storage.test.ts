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
  kimaiApiToken,
  cachedCustomers,
  cachedProjects,
  cachedActivities,
  activeTimesheet,
  widgetVisible,
} from '~/lib/storage';

describe('Storage definitions', () => {
  it('should define kimaiBaseUrl with empty string default', async () => {
    const value = await kimaiBaseUrl.getValue();
    expect(value).toBe('');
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
});
