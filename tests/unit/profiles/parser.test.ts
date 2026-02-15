/**
 * Unit tests for the YAML profile parser.
 *
 * Tests parsing of profile definitions and the registry file.
 */

import { describe, it, expect } from 'vitest';
import { parseProfileYaml, parseRegistryYaml } from '~/lib/profiles/parser';

describe('Profile YAML parser', () => {
  describe('parseProfileYaml', () => {
    const validYaml = `
id: gitlab
name: GitLab
platform: GitLab
platformVersion: "17.0"
profileVersion: "1.0.0"
description: Detects issues on GitLab pages.
domains:
  - gitlab.com
  - gitlab.example.com
selectors:
  isSupported: ".issue-title"
  issueId: ".issuable-reference"
  issueTitle: ".issue-title-text a"
  itemContainer: ".issue"
  widgetAnchor: ".issuable-info-container"
`;

    it('should parse a valid profile YAML', () => {
      const profile = parseProfileYaml(validYaml);

      expect(profile.id).toBe('gitlab');
      expect(profile.name).toBe('GitLab');
      expect(profile.platform).toBe('GitLab');
      expect(profile.platformVersion).toBe('17.0');
      expect(profile.profileVersion).toBe('1.0.0');
      expect(profile.description).toBe('Detects issues on GitLab pages.');
      expect(profile.domains).toEqual(['gitlab.com', 'gitlab.example.com']);
      expect(profile.selectors).toHaveLength(1);
      expect(profile.selectors[0]?.isSupported).toBe('.issue-title');
      expect(profile.selectors[0]?.issueId).toBe('.issuable-reference');
      expect(profile.selectors[0]?.issueTitle).toBe('.issue-title-text a');
      expect(profile.selectors[0]?.itemContainer).toBe('.issue');
      expect(profile.selectors[0]?.widgetAnchor).toBe('.issuable-info-container');
    });

    it('should parse a profile without optional selector fields', () => {
      const yaml = `
id: minimal
name: Minimal
platform: Test
platformVersion: "1.0"
profileVersion: "1.0.0"
description: Minimal profile.
domains:
  - example.com
selectors:
  isSupported: ".item"
  issueId: ".id"
  issueTitle: ".title"
`;
      const profile = parseProfileYaml(yaml);

      expect(profile.selectors[0]?.itemContainer).toBeUndefined();
      expect(profile.selectors[0]?.widgetAnchor).toBeUndefined();
    });

    it('should throw on missing required field "id"', () => {
      const yaml = `
name: GitLab
platform: GitLab
platformVersion: "17.0"
profileVersion: "1.0.0"
description: Missing ID.
domains:
  - gitlab.com
selectors:
  isSupported: ".issue"
  issueId: ".id"
  issueTitle: ".title"
`;
      expect(() => parseProfileYaml(yaml)).toThrow('"id" must be a non-empty string');
    });

    it('should throw when domains is empty', () => {
      const yaml = `
id: empty-domains
name: Test
platform: Test
platformVersion: "1.0"
profileVersion: "1.0.0"
description: No domains.
domains: []
selectors:
  isSupported: ".item"
  issueId: ".id"
  issueTitle: ".title"
`;
      expect(() => parseProfileYaml(yaml)).toThrow('must contain at least one domain');
    });

    it('should throw when domains is not an array', () => {
      const yaml = `
id: bad-domains
name: Test
platform: Test
platformVersion: "1.0"
profileVersion: "1.0.0"
description: Bad domains.
domains: "not-an-array"
selectors:
  isSupported: ".item"
  issueId: ".id"
  issueTitle: ".title"
`;
      expect(() => parseProfileYaml(yaml)).toThrow('"domains" must be an array of strings');
    });

    it('should throw when selectors is missing', () => {
      const yaml = `
id: no-selectors
name: Test
platform: Test
platformVersion: "1.0"
profileVersion: "1.0.0"
description: No selectors.
domains:
  - example.com
`;
      expect(() => parseProfileYaml(yaml)).toThrow('"selectors" must be an object or array');
    });

    it('should throw when a required selector is missing', () => {
      const yaml = `
id: missing-selector
name: Test
platform: Test
platformVersion: "1.0"
profileVersion: "1.0.0"
description: Missing issueId selector.
domains:
  - example.com
selectors:
  isSupported: ".item"
  issueTitle: ".title"
`;
      expect(() => parseProfileYaml(yaml)).toThrow('"issueId" must be a non-empty string');
    });

    it('should throw on non-object YAML', () => {
      expect(() => parseProfileYaml('just a string')).toThrow('must be a mapping (object)');
    });

    it('should parse multi-context selectors array', () => {
      const yaml = `
id: gitlab
name: GitLab
platform: GitLab
platformVersion: "18.0"
profileVersion: "2.0.0"
description: Multi-context profile.
domains:
  - gitlab.com
selectors:
  - context: detail
    isSupported: ".detail-view"
    issueId: ".detail-id"
    issueTitle: ".detail-title"
    widgetAnchor: ".detail-title"
  - context: list
    isSupported: ".list-view"
    issueId: ".list-id"
    issueTitle: ".list-title"
    itemContainer: ".list-item"
`;
      const profile = parseProfileYaml(yaml);

      expect(profile.selectors).toHaveLength(2);
      expect(profile.selectors[0]?.context).toBe('detail');
      expect(profile.selectors[0]?.isSupported).toBe('.detail-view');
      expect(profile.selectors[0]?.issueId).toBe('.detail-id');
      expect(profile.selectors[0]?.widgetAnchor).toBe('.detail-title');
      expect(profile.selectors[0]?.itemContainer).toBeUndefined();
      expect(profile.selectors[1]?.context).toBe('list');
      expect(profile.selectors[1]?.isSupported).toBe('.list-view');
      expect(profile.selectors[1]?.itemContainer).toBe('.list-item');
    });

    it('should wrap legacy single-object selectors in an array', () => {
      const profile = parseProfileYaml(validYaml);
      expect(Array.isArray(profile.selectors)).toBe(true);
      expect(profile.selectors).toHaveLength(1);
      expect(profile.selectors[0]?.context).toBeUndefined();
    });

    it('should trim whitespace from string values', () => {
      const yaml = `
id: "  trimmed  "
name: "  GitLab  "
platform: "  GitLab  "
platformVersion: "  17.0  "
profileVersion: "  1.0.0  "
description: "  Trimmed description.  "
domains:
  - gitlab.com
selectors:
  isSupported: "  .item  "
  issueId: "  .id  "
  issueTitle: "  .title  "
`;
      const profile = parseProfileYaml(yaml);
      expect(profile.id).toBe('trimmed');
      expect(profile.name).toBe('GitLab');
      expect(profile.selectors[0]?.isSupported).toBe('.item');
    });
  });

  describe('parseRegistryYaml', () => {
    const validRegistry = `
profiles:
  - id: gitlab
    name: GitLab
    description: GitLab issues.
    profileVersion: "1.0.0"
    platform: GitLab
    platformVersion: "17.0"
    domains:
      - gitlab.com
    filename: gitlab.yaml
  - id: github
    name: GitHub
    description: GitHub issues.
    profileVersion: "1.0.0"
    platform: GitHub
    platformVersion: "2024.1"
    domains:
      - github.com
    filename: github.yaml
`;

    it('should parse a valid registry YAML', () => {
      const entries = parseRegistryYaml(validRegistry);

      expect(entries).toHaveLength(2);
      expect(entries[0]?.id).toBe('gitlab');
      expect(entries[0]?.name).toBe('GitLab');
      expect(entries[0]?.filename).toBe('gitlab.yaml');
      expect(entries[0]?.domains).toEqual(['gitlab.com']);
      expect(entries[1]?.id).toBe('github');
      expect(entries[1]?.filename).toBe('github.yaml');
    });

    it('should throw on missing profiles array', () => {
      expect(() => parseRegistryYaml('other: value')).toThrow('must contain a "profiles" array');
    });

    it('should throw on non-object top level', () => {
      expect(() => parseRegistryYaml('just a string')).toThrow('must be a mapping (object)');
    });

    it('should throw when a registry entry is missing required fields', () => {
      const yaml = `
profiles:
  - name: NoId
    description: Missing id.
    profileVersion: "1.0.0"
    platform: Test
    platformVersion: "1.0"
    filename: test.yaml
`;
      expect(() => parseRegistryYaml(yaml)).toThrow('"id" must be a non-empty string');
    });

    it('should handle entries with missing domains gracefully', () => {
      const yaml = `
profiles:
  - id: test
    name: Test
    description: No domains field.
    profileVersion: "1.0.0"
    platform: Test
    platformVersion: "1.0"
    filename: test.yaml
`;
      const entries = parseRegistryYaml(yaml);
      expect(entries[0]?.domains).toEqual([]);
    });
  });
});
