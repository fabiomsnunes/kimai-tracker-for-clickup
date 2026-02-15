/**
 * Unit tests for the profile manager.
 *
 * Tests domain matching, profile installation, removal, and custom domain management.
 * Uses mocked storage to avoid browser API dependencies.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { InstalledProfile, ProfileDefinition } from '~/lib/profiles/types';

// Mock storage
const mockInstalledProfiles: InstalledProfile[] = [];
let mockDebugMode = false;
let mockDebugProfileYaml = '';
let mockDebugMatchDomain = '';

vi.mock('~/lib/storage', () => ({
  installedProfiles: {
    getValue: vi.fn(() => Promise.resolve([...mockInstalledProfiles])),
    setValue: vi.fn((value: InstalledProfile[]) => {
      mockInstalledProfiles.length = 0;
      mockInstalledProfiles.push(...value);
      return Promise.resolve();
    }),
  },
  profileRepositoryUrl: {
    getValue: vi.fn(() => Promise.resolve('https://example.com/profiles')),
  },
  debugMode: {
    getValue: vi.fn(() => Promise.resolve(mockDebugMode)),
    setValue: vi.fn((value: boolean) => {
      mockDebugMode = value;
      return Promise.resolve();
    }),
  },
  debugProfileYaml: {
    getValue: vi.fn(() => Promise.resolve(mockDebugProfileYaml)),
    setValue: vi.fn((value: string) => {
      mockDebugProfileYaml = value;
      return Promise.resolve();
    }),
  },
  debugMatchDomain: {
    getValue: vi.fn(() => Promise.resolve(mockDebugMatchDomain)),
    setValue: vi.fn((value: string) => {
      mockDebugMatchDomain = value;
      return Promise.resolve();
    }),
  },
}));

import {
  findProfileForDomain,
  installProfileFromDefinition,
  removeProfile,
  toggleProfile,
  addCustomDomain,
  removeCustomDomain,
  getInstalledProfiles,
  isDebugMode,
  setDebugMode,
  saveDebugProfileYaml,
  getDebugProfileYaml,
  saveDebugMatchDomain,
  getDebugMatchDomain,
  getDebugProfile,
  findProfileForDomainWithDebug,
} from '~/lib/profiles/manager';

function makeDefinition(overrides: Partial<ProfileDefinition> = {}): ProfileDefinition {
  return {
    id: 'test-profile',
    name: 'Test Profile',
    platform: 'Test',
    platformVersionMin: '1.0',
    profileVersion: '1.0.0',
    description: 'A test profile.',
    domains: ['test.com'],
    selectors: [
      {
        isSupported: '.item',
        issueId: '.id',
        issueTitle: '.title',
      },
    ],
    ...overrides,
  };
}

describe('Profile Manager', () => {
  beforeEach(() => {
    mockInstalledProfiles.length = 0;
    mockDebugMode = false;
    mockDebugProfileYaml = '';
    mockDebugMatchDomain = '';
    vi.clearAllMocks();
  });

  describe('installProfileFromDefinition', () => {
    it('should install a profile from a definition', async () => {
      const definition = makeDefinition();
      const installed = await installProfileFromDefinition(definition);

      expect(installed.definition.id).toBe('test-profile');
      expect(installed.enabled).toBe(true);
      expect(installed.customDomains).toEqual([]);
      expect(installed.lastUpdated).toBeTruthy();
      expect(mockInstalledProfiles).toHaveLength(1);
    });

    it('should replace an existing profile with the same ID', async () => {
      const v1 = makeDefinition({ profileVersion: '1.0.0' });
      await installProfileFromDefinition(v1);

      const v2 = makeDefinition({ profileVersion: '2.0.0' });
      await installProfileFromDefinition(v2);

      expect(mockInstalledProfiles).toHaveLength(1);
      expect(mockInstalledProfiles[0]?.definition.profileVersion).toBe('2.0.0');
    });

    it('should allow installing multiple different profiles', async () => {
      await installProfileFromDefinition(makeDefinition({ id: 'gitlab' }));
      await installProfileFromDefinition(makeDefinition({ id: 'github' }));

      expect(mockInstalledProfiles).toHaveLength(2);
    });
  });

  describe('removeProfile', () => {
    it('should remove an installed profile', async () => {
      await installProfileFromDefinition(makeDefinition({ id: 'to-remove' }));
      expect(mockInstalledProfiles).toHaveLength(1);

      await removeProfile('to-remove');
      expect(mockInstalledProfiles).toHaveLength(0);
    });

    it('should throw when removing a non-existent profile', async () => {
      await expect(removeProfile('nonexistent')).rejects.toThrow('is not installed');
    });
  });

  describe('toggleProfile', () => {
    it('should disable an enabled profile', async () => {
      await installProfileFromDefinition(makeDefinition());
      expect(mockInstalledProfiles[0]?.enabled).toBe(true);

      await toggleProfile('test-profile', false);
      expect(mockInstalledProfiles[0]?.enabled).toBe(false);
    });

    it('should enable a disabled profile', async () => {
      await installProfileFromDefinition(makeDefinition());
      await toggleProfile('test-profile', false);
      await toggleProfile('test-profile', true);

      expect(mockInstalledProfiles[0]?.enabled).toBe(true);
    });

    it('should throw when toggling a non-existent profile', async () => {
      await expect(toggleProfile('nonexistent', true)).rejects.toThrow('is not installed');
    });
  });

  describe('addCustomDomain', () => {
    it('should add a custom domain to a profile', async () => {
      await installProfileFromDefinition(makeDefinition());
      await addCustomDomain('test-profile', 'custom.example.com');

      expect(mockInstalledProfiles[0]?.customDomains).toContain('custom.example.com');
    });

    it('should normalize domain to lowercase', async () => {
      await installProfileFromDefinition(makeDefinition());
      await addCustomDomain('test-profile', 'Custom.EXAMPLE.Com');

      expect(mockInstalledProfiles[0]?.customDomains).toContain('custom.example.com');
    });

    it('should not add a duplicate domain', async () => {
      await installProfileFromDefinition(makeDefinition());
      await addCustomDomain('test-profile', 'custom.com');
      await addCustomDomain('test-profile', 'custom.com');

      expect(mockInstalledProfiles[0]?.customDomains).toHaveLength(1);
    });

    it('should throw on empty domain', async () => {
      await installProfileFromDefinition(makeDefinition());
      await expect(addCustomDomain('test-profile', '  ')).rejects.toThrow('Domain cannot be empty');
    });

    it('should throw for non-existent profile', async () => {
      await expect(addCustomDomain('nonexistent', 'example.com')).rejects.toThrow(
        'is not installed',
      );
    });
  });

  describe('removeCustomDomain', () => {
    it('should remove a custom domain', async () => {
      await installProfileFromDefinition(makeDefinition());
      await addCustomDomain('test-profile', 'custom.com');
      await removeCustomDomain('test-profile', 'custom.com');

      expect(mockInstalledProfiles[0]?.customDomains).toHaveLength(0);
    });
  });

  describe('findProfileForDomain', () => {
    it('should find a profile matching an exact domain', async () => {
      await installProfileFromDefinition(makeDefinition({ domains: ['gitlab.com'] }));

      const profile = await findProfileForDomain('gitlab.com');
      expect(profile).toBeDefined();
      expect(profile?.definition.id).toBe('test-profile');
    });

    it('should find a profile matching a subdomain', async () => {
      await installProfileFromDefinition(makeDefinition({ domains: ['gitlab.com'] }));

      const profile = await findProfileForDomain('my-company.gitlab.com');
      expect(profile).toBeDefined();
    });

    it('should match custom domains', async () => {
      await installProfileFromDefinition(makeDefinition({ id: 'gitlab', domains: ['gitlab.com'] }));
      await addCustomDomain('gitlab', 'gitlab.internal.com');

      const profile = await findProfileForDomain('gitlab.internal.com');
      expect(profile).toBeDefined();
      expect(profile?.definition.id).toBe('gitlab');
    });

    it('should not match disabled profiles', async () => {
      await installProfileFromDefinition(makeDefinition({ domains: ['gitlab.com'] }));
      await toggleProfile('test-profile', false);

      const profile = await findProfileForDomain('gitlab.com');
      expect(profile).toBeUndefined();
    });

    it('should return undefined for unmatched domains', async () => {
      await installProfileFromDefinition(makeDefinition({ domains: ['gitlab.com'] }));

      const profile = await findProfileForDomain('github.com');
      expect(profile).toBeUndefined();
    });

    it('should not match partial hostname overlaps', async () => {
      await installProfileFromDefinition(makeDefinition({ domains: ['lab.com'] }));

      // "gitlab.com" ends with "lab.com" but not ".lab.com"
      const profile = await findProfileForDomain('gitlab.com');
      expect(profile).toBeUndefined();
    });

    it('should be case-insensitive', async () => {
      await installProfileFromDefinition(makeDefinition({ domains: ['GitLab.COM'] }));

      const profile = await findProfileForDomain('GITLAB.com');
      expect(profile).toBeDefined();
    });
  });

  describe('getInstalledProfiles', () => {
    it('should return empty array when no profiles installed', async () => {
      const profiles = await getInstalledProfiles();
      expect(profiles).toEqual([]);
    });

    it('should return all installed profiles', async () => {
      await installProfileFromDefinition(makeDefinition({ id: 'a' }));
      await installProfileFromDefinition(makeDefinition({ id: 'b' }));

      const profiles = await getInstalledProfiles();
      expect(profiles).toHaveLength(2);
    });
  });

  // -------------------------------------------------------------------------
  // Debug mode
  // -------------------------------------------------------------------------

  describe('isDebugMode / setDebugMode', () => {
    it('should return false by default', async () => {
      expect(await isDebugMode()).toBe(false);
    });

    it('should enable debug mode', async () => {
      await setDebugMode(true);
      expect(mockDebugMode).toBe(true);
    });

    it('should disable debug mode', async () => {
      mockDebugMode = true;
      await setDebugMode(false);
      expect(mockDebugMode).toBe(false);
    });
  });

  describe('saveDebugProfileYaml / getDebugProfileYaml', () => {
    it('should save and retrieve debug profile YAML', async () => {
      await saveDebugProfileYaml('id: test\nname: Test');
      expect(await getDebugProfileYaml()).toBe('id: test\nname: Test');
    });

    it('should return empty string by default', async () => {
      expect(await getDebugProfileYaml()).toBe('');
    });
  });

  describe('saveDebugMatchDomain / getDebugMatchDomain', () => {
    it('should save and retrieve debug match domain', async () => {
      await saveDebugMatchDomain('gitlab.example.com');
      expect(await getDebugMatchDomain()).toBe('gitlab.example.com');
    });

    it('should normalize to lowercase', async () => {
      await saveDebugMatchDomain('  GITLAB.Example.COM  ');
      expect(await getDebugMatchDomain()).toBe('gitlab.example.com');
    });
  });

  describe('getDebugProfile', () => {
    const validDebugYaml = `
id: debug
name: Debug Profile
platform: Custom
platformVersion: "1.0"
profileVersion: "1.0.0"
description: Test debug profile.
domains:
  - example.com
selectors:
  isSupported: ".issue"
  issueId: ".id"
  issueTitle: ".title"
`;

    it('should return null when debug mode is off', async () => {
      mockDebugMode = false;
      mockDebugProfileYaml = validDebugYaml;
      expect(await getDebugProfile()).toBeNull();
    });

    it('should return null when YAML is empty', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = '';
      expect(await getDebugProfile()).toBeNull();
    });

    it('should return parsed profile when valid', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = validDebugYaml;

      const result = await getDebugProfile();
      expect(result).not.toBeNull();
      expect(result?.profile).toBeDefined();
      expect(result?.profile?.definition.id).toBe('debug');
      expect(result?.profile?.enabled).toBe(true);
    });

    it('should prepend debug match domain to profile domains', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = validDebugYaml;
      mockDebugMatchDomain = 'custom.example.com';

      const result = await getDebugProfile();
      expect(result?.profile?.definition.domains).toContain('custom.example.com');
      expect(result?.profile?.definition.domains[0]).toBe('custom.example.com');
    });

    it('should return error for invalid YAML', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = 'id: test\n  invalid: yaml: stuff';

      const result = await getDebugProfile();
      expect(result).not.toBeNull();
      expect(result?.error).toBeDefined();
    });
  });

  describe('findProfileForDomainWithDebug', () => {
    const validDebugYaml = `
id: debug
name: Debug Profile
platform: Custom
platformVersion: "1.0"
profileVersion: "1.0.0"
description: Test debug profile.
domains:
  - debug.example.com
selectors:
  isSupported: ".issue"
  issueId: ".id"
  issueTitle: ".title"
`;

    it('should return debug profile when it matches the domain', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = validDebugYaml;

      const result = await findProfileForDomainWithDebug('debug.example.com');
      expect(result.isDebug).toBe(true);
      expect(result.profile?.definition.id).toBe('debug');
    });

    it('should use debug match domain override', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = validDebugYaml;
      mockDebugMatchDomain = 'mysite.com';

      const result = await findProfileForDomainWithDebug('mysite.com');
      expect(result.isDebug).toBe(true);
      expect(result.profile?.definition.id).toBe('debug');
    });

    it('should fall back to installed profiles when debug does not match', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = validDebugYaml; // matches debug.example.com only

      await installProfileFromDefinition(makeDefinition({ id: 'gitlab', domains: ['gitlab.com'] }));

      const result = await findProfileForDomainWithDebug('gitlab.com');
      expect(result.isDebug).toBe(false);
      expect(result.profile?.definition.id).toBe('gitlab');
    });

    it('should prioritize debug profile over installed profile for same domain', async () => {
      mockDebugMode = true;
      mockDebugProfileYaml = validDebugYaml;
      mockDebugMatchDomain = 'gitlab.com';

      await installProfileFromDefinition(makeDefinition({ id: 'gitlab', domains: ['gitlab.com'] }));

      const result = await findProfileForDomainWithDebug('gitlab.com');
      expect(result.isDebug).toBe(true);
      expect(result.profile?.definition.id).toBe('debug');
    });

    it('should fall back to installed profiles when debug mode is off', async () => {
      mockDebugMode = false;
      mockDebugProfileYaml = validDebugYaml;

      await installProfileFromDefinition(
        makeDefinition({ id: 'gitlab', domains: ['debug.example.com'] }),
      );

      const result = await findProfileForDomainWithDebug('debug.example.com');
      expect(result.isDebug).toBe(false);
      expect(result.profile?.definition.id).toBe('gitlab');
    });

    it('should return undefined profile when nothing matches', async () => {
      mockDebugMode = false;
      const result = await findProfileForDomainWithDebug('unknown.com');
      expect(result.isDebug).toBe(false);
      expect(result.profile).toBeUndefined();
    });
  });
});
