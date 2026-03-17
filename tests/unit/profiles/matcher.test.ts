/**
 * Unit tests for the profile page matcher.
 *
 * Tests CSS selector matching, value extraction (text content vs attribute),
 * and multi-item / single-item detection modes.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { matchPage } from '~/lib/profiles/matcher';
import type { InstalledProfile } from '~/lib/profiles/types';

/** Helper to create a minimal InstalledProfile for testing. */
function makeProfile(
  selectors: {
    context?: string;
    isSupported: string;
    issueId: string;
    issueTitle: string;
    itemContainer?: string;
    widgetAnchor?: string;
  },
  id = 'test',
): InstalledProfile {
  return {
    definition: {
      id,
      name: 'Test',
      platform: 'Test',
      platformVersionMin: '1.0',
      profileVersion: '1.0.0',
      description: 'Test profile',
      domains: ['example.com'],
      selectors: [selectors],
    },
    enabled: true,
    customDomains: [],
    lastUpdated: new Date().toISOString(),
  };
}

/** Helper to create a profile with multiple selector contexts. */
function makeMultiContextProfile(
  contexts: Array<{
    context?: string;
    isSupported: string;
    issueId: string;
    issueTitle: string;
    itemContainer?: string;
    widgetAnchor?: string;
  }>,
  id = 'test',
): InstalledProfile {
  return {
    definition: {
      id,
      name: 'Test',
      platform: 'Test',
      platformVersionMin: '1.0',
      profileVersion: '1.0.0',
      description: 'Test profile',
      domains: ['example.com'],
      selectors: contexts,
    },
    enabled: true,
    customDomains: [],
    lastUpdated: new Date().toISOString(),
  };
}

describe('Profile page matcher', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // -------------------------------------------------------------------------
  // Gate check — isSupported
  // -------------------------------------------------------------------------

  describe('isSupported gate', () => {
    it('should return null when isSupported selector does not match', () => {
      document.body.innerHTML = '<div class="other">Content</div>';

      const profile = makeProfile({
        isSupported: '.issue-page',
        issueId: '.issue-id',
        issueTitle: '.issue-title',
      });

      expect(matchPage(profile)).toBeNull();
    });

    it('should proceed when isSupported selector matches', () => {
      document.body.innerHTML = `
        <div class="issue-page">
          <span class="issue-id">#42</span>
          <span class="issue-title">Fix the bug</span>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.issue-page',
        issueId: '.issue-id',
        issueTitle: '.issue-title',
      });

      const result = matchPage(profile);
      expect(result).not.toBeNull();
      expect(result?.items).toHaveLength(1);
    });
  });

  // -------------------------------------------------------------------------
  // Text content extraction (default behavior)
  // -------------------------------------------------------------------------

  describe('text content extraction', () => {
    it('should extract text content for class selectors', () => {
      document.body.innerHTML = `
        <div class="issue-page">
          <span class="issue-id">#42</span>
          <span class="issue-title">Fix the bug</span>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.issue-page',
        issueId: '.issue-id',
        issueTitle: '.issue-title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('#42');
      expect(result?.items[0]?.issueTitle).toBe('Fix the bug');
    });

    it('should trim whitespace from text content', () => {
      document.body.innerHTML = `
        <div class="issue-page">
          <span class="issue-id">  #42  </span>
          <span class="issue-title">  Fix the bug  </span>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.issue-page',
        issueId: '.issue-id',
        issueTitle: '.issue-title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('#42');
      expect(result?.items[0]?.issueTitle).toBe('Fix the bug');
    });
  });

  // -------------------------------------------------------------------------
  // Attribute value extraction (bare attribute selectors)
  // -------------------------------------------------------------------------

  describe('attribute value extraction', () => {
    it('should extract attribute value for bare attribute selectors', () => {
      document.body.innerHTML = `
        <div class="work-item-view">
          <div data-work-item-iid="42">Issue content</div>
          <h1 class="title">Fix the bug</h1>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.work-item-view',
        issueId: '[data-work-item-iid]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('42');
      expect(result?.items[0]?.issueTitle).toBe('Fix the bug');
    });

    it('should extract attribute value for issueTitle when using attribute selector', () => {
      document.body.innerHTML = `
        <div class="page">
          <span class="id">#7</span>
          <div data-issue-title="Refactor authentication module">Some other text</div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.page',
        issueId: '.id',
        issueTitle: '[data-issue-title]',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('#7');
      expect(result?.items[0]?.issueTitle).toBe('Refactor authentication module');
    });

    it('should extract attribute values for both issueId and issueTitle', () => {
      document.body.innerHTML = `
        <div class="tracker">
          <div data-task-id="PROJ-99" data-task-title="Deploy pipeline fix">Content</div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.tracker',
        issueId: '[data-task-id]',
        issueTitle: '[data-task-title]',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('PROJ-99');
      expect(result?.items[0]?.issueTitle).toBe('Deploy pipeline fix');
    });

    it('should trim attribute values', () => {
      document.body.innerHTML = `
        <div class="page">
          <div data-iid="  42  ">Content</div>
          <span class="title">Title</span>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.page',
        issueId: '[data-iid]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('42');
    });

    it('should return empty string when attribute has no value', () => {
      document.body.innerHTML = `
        <div class="page">
          <div data-iid>Content</div>
          <span class="title">Title</span>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.page',
        issueId: '[data-iid]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      // data-iid without a value is "" in the DOM
      expect(result?.items[0]?.issueId).toBe('');
      // But title is still present, so item is found
      expect(result?.items[0]?.issueTitle).toBe('Title');
    });

    it('should use text content for attribute selectors with value constraints', () => {
      document.body.innerHTML = `
        <div class="page">
          <div data-type="issue" data-iid="42">Visible text #7</div>
          <span class="title">Title</span>
        </div>
      `;

      // Selector with value constraint: [data-type="issue"]
      // This is NOT a bare attribute selector, so text content is used
      const profile = makeProfile({
        isSupported: '.page',
        issueId: '[data-type="issue"]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('Visible text #7');
    });

    it('should extract attribute value from compound selectors with bare attribute', () => {
      document.body.innerHTML = `
        <div class="page">
          <div class="item" data-iid="42">Text content</div>
          <span class="title">Title</span>
        </div>
      `;

      // Compound selector: .item[data-iid] — the bare [data-iid] part
      // signals that the attribute value should be extracted, not textContent.
      const profile = makeProfile({
        isSupported: '.page',
        issueId: '.item[data-iid]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('42');
    });

    it('should extract attribute from compound selector with value-constrained + bare attribute', () => {
      document.body.innerHTML = `
        <div class="page">
          <button data-testid="copy-ref" data-clipboard-text="project#42">Copy reference</button>
          <span class="title">Title</span>
        </div>
      `;

      // GitLab-style: [data-testid="copy-ref"][data-clipboard-text]
      // The value-constrained part targets the element, the bare part extracts the value
      const profile = makeProfile({
        isSupported: '.page',
        issueId: '[data-testid="copy-ref"][data-clipboard-text]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('project#42');
    });

    it('should try comma-separated selector alternatives in order', () => {
      document.body.innerHTML = `
        <div class="page">
          <span class="fallback-id">FB-99</span>
          <span class="title">Title</span>
        </div>
      `;

      // First alternative won't match, second will
      const profile = makeProfile({
        isSupported: '.page',
        issueId: '[data-testid="copy-ref"][data-clipboard-text], .fallback-id',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('FB-99');
    });

    it('should use first matching comma-separated alternative', () => {
      document.body.innerHTML = `
        <div class="page">
          <button data-testid="copy-ref" data-clipboard-text="project#42">Copy reference</button>
          <span class="fallback-id">FB-99</span>
          <span class="title">Title</span>
        </div>
      `;

      // Both alternatives match — first one wins
      const profile = makeProfile({
        isSupported: '.page',
        issueId: '[data-testid="copy-ref"][data-clipboard-text], .fallback-id',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.issueId).toBe('project#42');
    });
  });

  // -------------------------------------------------------------------------
  // Multi-item mode (with itemContainer)
  // -------------------------------------------------------------------------

  describe('multi-item mode', () => {
    it('should find multiple items within containers', () => {
      document.body.innerHTML = `
        <div class="issue-list">
          <div class="issue-row">
            <span class="iid">#1</span>
            <span class="title">First issue</span>
          </div>
          <div class="issue-row">
            <span class="iid">#2</span>
            <span class="title">Second issue</span>
          </div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.issue-list',
        issueId: '.iid',
        issueTitle: '.title',
        itemContainer: '.issue-row',
      });

      const result = matchPage(profile);
      expect(result?.items).toHaveLength(2);
      expect(result?.items[0]?.issueId).toBe('#1');
      expect(result?.items[0]?.issueTitle).toBe('First issue');
      expect(result?.items[1]?.issueId).toBe('#2');
      expect(result?.items[1]?.issueTitle).toBe('Second issue');
    });

    it('should extract attribute values in multi-item mode', () => {
      document.body.innerHTML = `
        <div class="work-items">
          <div class="item" data-work-item-iid="10">
            <h3 class="title">First task</h3>
          </div>
          <div class="item" data-work-item-iid="20">
            <h3 class="title">Second task</h3>
          </div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.work-items',
        issueId: '[data-work-item-iid]',
        issueTitle: '.title',
        itemContainer: '.item',
      });

      const result = matchPage(profile);
      expect(result?.items).toHaveLength(2);
      expect(result?.items[0]?.issueId).toBe('10');
      expect(result?.items[0]?.issueTitle).toBe('First task');
      expect(result?.items[1]?.issueId).toBe('20');
      expect(result?.items[1]?.issueTitle).toBe('Second task');
    });

    it('should skip items where neither issueId nor issueTitle is found', () => {
      document.body.innerHTML = `
        <div class="list">
          <div class="item">
            <span class="iid">#1</span>
            <span class="title">Valid</span>
          </div>
          <div class="item">
            <!-- No matching children -->
          </div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.list',
        issueId: '.iid',
        issueTitle: '.title',
        itemContainer: '.item',
      });

      const result = matchPage(profile);
      expect(result?.items).toHaveLength(1);
      expect(result?.items[0]?.issueId).toBe('#1');
    });

    it('should extract attribute value from ancestor element wrapping the container', () => {
      // Simulates GitLab's DOM: [data-work-item-iid] wraps [data-testid="detail-wrapper"]
      document.body.innerHTML = `
        <div class="work-item-view">
          <div data-work-item-iid="42">
            <div data-testid="detail-wrapper">
              <h1 data-testid="work-item-title">Fix the bug</h1>
              <button data-testid="work-item-edit-form-button">Edit</button>
            </div>
          </div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.work-item-view',
        issueId: '[data-work-item-iid]',
        issueTitle: '[data-testid="work-item-title"]',
        itemContainer: '[data-testid="detail-wrapper"]',
        widgetAnchor: '[data-testid="work-item-edit-form-button"]',
      });

      const result = matchPage(profile);
      expect(result?.items).toHaveLength(1);
      expect(result?.items[0]?.issueId).toBe('42');
      expect(result?.items[0]?.issueTitle).toBe('Fix the bug');
    });

    it('should use widgetAnchor for anchor element when specified', () => {
      document.body.innerHTML = `
        <div class="list">
          <div class="item">
            <span class="iid">#1</span>
            <span class="title">Issue</span>
            <button class="actions">Edit</button>
          </div>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.list',
        issueId: '.iid',
        issueTitle: '.title',
        itemContainer: '.item',
        widgetAnchor: '.actions',
      });

      const result = matchPage(profile);
      expect(result?.items[0]?.anchorElement.classList.contains('actions')).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // Single-item mode (no itemContainer)
  // -------------------------------------------------------------------------

  describe('single-item mode', () => {
    it('should treat the whole page as one item', () => {
      document.body.innerHTML = `
        <div class="detail-page">
          <span class="issue-ref">#42</span>
          <h1 class="issue-title">The big issue</h1>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.detail-page',
        issueId: '.issue-ref',
        issueTitle: '.issue-title',
      });

      const result = matchPage(profile);
      expect(result?.items).toHaveLength(1);
      expect(result?.items[0]?.issueId).toBe('#42');
      expect(result?.items[0]?.issueTitle).toBe('The big issue');
    });

    it('should return null when no id or title found in single-item mode', () => {
      document.body.innerHTML = `
        <div class="detail-page">
          <!-- selectors don't match anything inside -->
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.detail-page',
        issueId: '.issue-ref',
        issueTitle: '.issue-title',
      });

      const result = matchPage(profile);
      expect(result).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Shadow DOM traversal
  // -------------------------------------------------------------------------

  describe('Shadow DOM traversal', () => {
    it('should find elements inside an open Shadow Root', () => {
      // Create a host element with an open shadow root
      const host = document.createElement('div');
      host.classList.add('shadow-host');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <div class="work-item-view">
          <div data-work-item-iid="42">
            <h1 class="title">Fix the bug</h1>
          </div>
        </div>
      `;
      document.body.appendChild(host);

      const profile = makeProfile({
        isSupported: '.work-item-view',
        issueId: '[data-work-item-iid]',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result).not.toBeNull();
      expect(result?.items).toHaveLength(1);
      expect(result?.items[0]?.issueId).toBe('42');
      expect(result?.items[0]?.issueTitle).toBe('Fix the bug');
    });

    it('should find itemContainers inside Shadow DOM', () => {
      const host = document.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <div class="issue-list">
          <div class="item">
            <span class="iid">#1</span>
            <span class="title">First</span>
          </div>
          <div class="item">
            <span class="iid">#2</span>
            <span class="title">Second</span>
          </div>
        </div>
      `;
      document.body.appendChild(host);

      const profile = makeProfile({
        isSupported: '.issue-list',
        issueId: '.iid',
        issueTitle: '.title',
        itemContainer: '.item',
      });

      const result = matchPage(profile);
      expect(result?.items).toHaveLength(2);
      expect(result?.items[0]?.issueId).toBe('#1');
      expect(result?.items[1]?.issueId).toBe('#2');
    });
  });

  // -------------------------------------------------------------------------
  // Multi-context selector sets
  // -------------------------------------------------------------------------

  describe('multi-context selectors', () => {
    it('should use the first context whose isSupported matches', () => {
      document.body.innerHTML = `
        <div class="list-view">
          <div class="list-item">
            <span class="list-id">#1</span>
            <span class="list-title">Issue one</span>
          </div>
        </div>
      `;

      const profile = makeMultiContextProfile([
        {
          context: 'detail',
          isSupported: '.detail-view',
          issueId: '.detail-id',
          issueTitle: '.detail-title',
        },
        {
          context: 'list',
          isSupported: '.list-view',
          issueId: '.list-id',
          issueTitle: '.list-title',
          itemContainer: '.list-item',
        },
      ]);

      const result = matchPage(profile);
      expect(result).not.toBeNull();
      expect(result?.context).toBe('list');
      expect(result?.items).toHaveLength(1);
      expect(result?.items[0]?.issueId).toBe('#1');
    });

    it('should return null when no context matches', () => {
      document.body.innerHTML = `<div class="unrelated-page"></div>`;

      const profile = makeMultiContextProfile([
        {
          context: 'detail',
          isSupported: '.detail-view',
          issueId: '.detail-id',
          issueTitle: '.detail-title',
        },
        {
          context: 'list',
          isSupported: '.list-view',
          issueId: '.list-id',
          issueTitle: '.list-title',
        },
      ]);

      const result = matchPage(profile);
      expect(result).toBeNull();
    });

    it('should collect items from all matching contexts', () => {
      document.body.innerHTML = `
        <div class="detail-view">
          <span class="detail-id">#99</span>
          <span class="detail-title">Detail title</span>
        </div>
        <div class="list-view">
          <div class="list-item">
            <span class="list-id">#1</span>
            <span class="list-title">List title</span>
          </div>
        </div>
      `;

      const profile = makeMultiContextProfile([
        {
          context: 'detail',
          isSupported: '.detail-view',
          issueId: '.detail-id',
          issueTitle: '.detail-title',
        },
        {
          context: 'list',
          isSupported: '.list-view',
          issueId: '.list-id',
          issueTitle: '.list-title',
          itemContainer: '.list-item',
        },
      ]);

      const result = matchPage(profile);
      // Both contexts match and contribute items — combined context label
      expect(result?.context).toBe('detail+list');
      expect(result?.items).toHaveLength(2);
      expect(result?.items[0]?.issueId).toBe('#99');
      expect(result?.items[1]?.issueId).toBe('#1');
    });

    it('should fall through to next context when gate matches but no items found', () => {
      // Both gates match, but only the list context has extractable items
      document.body.innerHTML = `
        <div class="detail-view"></div>
        <div class="list-view">
          <div class="list-item">
            <span class="list-id">#5</span>
            <span class="list-title">Fallthrough item</span>
          </div>
        </div>
      `;

      const profile = makeMultiContextProfile([
        {
          context: 'detail',
          isSupported: '.detail-view',
          issueId: '.detail-id',
          issueTitle: '.detail-title',
        },
        {
          context: 'list',
          isSupported: '.list-view',
          issueId: '.list-id',
          issueTitle: '.list-title',
          itemContainer: '.list-item',
        },
      ]);

      const result = matchPage(profile);
      expect(result).not.toBeNull();
      expect(result?.context).toBe('list');
      expect(result?.items).toHaveLength(1);
      expect(result?.items[0]?.issueId).toBe('#5');
    });

    it('should deduplicate items when same container matches in multiple contexts', () => {
      document.body.innerHTML = `
        <div class="view">
          <div class="item">
            <span class="id-a">#1</span>
            <span class="id-b">#1</span>
            <span class="title">Same item</span>
          </div>
        </div>
      `;

      const profile = makeMultiContextProfile([
        {
          context: 'first',
          isSupported: '.view',
          issueId: '.id-a',
          issueTitle: '.title',
          itemContainer: '.item',
        },
        {
          context: 'second',
          isSupported: '.view',
          issueId: '.id-b',
          issueTitle: '.title',
          itemContainer: '.item',
        },
      ]);

      const result = matchPage(profile);
      // Same container element — only matched once (by the first context)
      expect(result?.items).toHaveLength(1);
      expect(result?.context).toBe('first');
    });

    it('should find sidebar detail AND list items simultaneously (GitLab sidebar)', () => {
      // Simulates GitLab: issue list in main panel + issue detail in sidebar
      document.body.innerHTML = `
        <div class="static-panel">
          <div class="work-item-router-view">
            <div class="issuable-container" data-testid="issuable-container">
              <span data-testid="issuable-reference">#10</span>
              <a data-testid="issuable-title">First issue</a>
            </div>
            <div class="issuable-container" data-testid="issuable-container">
              <span data-testid="issuable-reference">#11</span>
              <a data-testid="issuable-title">Second issue</a>
            </div>
          </div>
        </div>
        <div class="contextual-panel">
          <div class="work-item-router-view">
            <div data-testid="detail-wrapper">
              <button data-testid="copy-reference-action" data-clipboard-text="project#10">Copy</button>
              <h1 data-testid="work-item-title">First issue</h1>
            </div>
          </div>
        </div>
      `;

      const profile = makeMultiContextProfile([
        {
          context: 'detail',
          isSupported: '.work-item-router-view',
          issueId: '[data-testid="copy-reference-action"][data-clipboard-text]',
          issueTitle: '[data-testid="work-item-title"]',
          itemContainer: '[data-testid="detail-wrapper"]',
          widgetAnchor: '[data-testid="work-item-title"]',
        },
        {
          context: 'list',
          isSupported: '.work-item-router-view',
          issueId: '[data-testid="issuable-reference"]',
          issueTitle: '[data-testid="issuable-title"]',
          itemContainer: '[data-testid="issuable-container"]',
          widgetAnchor: '[data-testid="issuable-title"]',
        },
      ]);

      const result = matchPage(profile);
      expect(result).not.toBeNull();
      // All 3 items found: 1 detail + 2 list items
      expect(result?.items).toHaveLength(3);
      expect(result?.context).toBe('detail+list');
      // Detail item from sidebar
      expect(result?.items[0]?.issueId).toBe('project#10');
      expect(result?.items[0]?.issueTitle).toBe('First issue');
      // List items from main panel
      expect(result?.items[1]?.issueId).toBe('#10');
      expect(result?.items[2]?.issueId).toBe('#11');
    });

    it('should report context as "default" when no context label is set', () => {
      document.body.innerHTML = `
        <div class="page">
          <span class="id">#1</span>
          <span class="title">Title</span>
        </div>
      `;

      const profile = makeProfile({
        isSupported: '.page',
        issueId: '.id',
        issueTitle: '.title',
      });

      const result = matchPage(profile);
      expect(result?.context).toBe('default');
    });
  });
});
