/**
 * Type definitions for platform profiles.
 *
 * Profiles define how the extension recognizes task/issue management platforms
 * and extracts relevant data (issue IDs, titles) from their pages using CSS selectors.
 *
 * Profiles are stored as YAML files in the `profiles/` directory at the repository root
 * and can be downloaded/updated dynamically by users.
 */

// ---------------------------------------------------------------------------
// CSS Selector definitions — used to extract data from matched pages
// ---------------------------------------------------------------------------

/**
 * A single set of CSS selectors for one page context (e.g. issue detail view,
 * issue list view). A profile can define multiple selector sets for different
 * contexts on the same platform.
 */
export interface ProfileSelectors {
  /**
   * Human-readable label for this context (e.g. "detail", "list").
   * Used in debug overlays and logging. Optional.
   */
  context?: string;

  /**
   * Informational platform version constraint for this selector set
   * (e.g. ">=18.0", ">=17.0 <18.0"). Documents which platform version(s)
   * these selectors are designed for. Not enforced at runtime — the
   * `isSupported` CSS gate is the actual discriminator.
   */
  platformVersion?: string;

  /**
   * If this CSS selector matches any element, the page contains trackable items.
   * This is the "gate" — if it doesn't match, the context is skipped.
   * Each context has its own gate; the matcher scans ALL contexts whose
   * gate matches and collects items from each.
   */
  isSupported: string;

  /**
   * CSS selector for the issue/task ID element.
   *
   * If this is a bare attribute selector (e.g. `[data-work-item-iid]`),
   * the attribute value of the matched element is extracted.
   * Otherwise, the trimmed text content is used.
   */
  issueId: string;

  /**
   * CSS selector for the issue/task title element.
   *
   * If this is a bare attribute selector (e.g. `[data-issue-title]`),
   * the attribute value of the matched element is extracted.
   * Otherwise, the trimmed text content is used.
   */
  issueTitle: string;

  /**
   * CSS selector for the container element that wraps a single trackable item.
   * The widget is injected relative to this element.
   * If not provided, the widget is injected next to the issueId element.
   */
  itemContainer?: string;

  /**
   * CSS selector for the element next to which the tracking widget should be injected.
   * Must be a descendant of itemContainer (or issueId's parent if itemContainer is absent).
   * Defaults to issueId if not specified.
   */
  widgetAnchor?: string;

  /**
   * CSS selector for a link that groups the item, such as the list a ClickUp task
   * belongs to. Its href (or text) replaces the page URL as the key under which
   * customer/project/activity are remembered, and is matched against Kimai meta
   * fields. When several elements match, the last one wins: breadcrumbs go from
   * the broadest to the most specific.
   */
  contextUrl?: string;

  /**
   * CSS selector for the item's tags. Every match's text is a tag; the ones that
   * also exist in Kimai are added to the timesheet.
   */
  tags?: string;
}

// ---------------------------------------------------------------------------
// Profile definition — the full schema for a platform profile YAML file
// ---------------------------------------------------------------------------

/** A platform profile as defined in a YAML file. */
export interface ProfileDefinition {
  /** Unique identifier for this profile (e.g., "gitlab", "github", "jira"). */
  id: string;

  /** Human-readable platform name (e.g., "GitLab", "GitHub", "Jira"). */
  name: string;

  /** The platform this profile targets (e.g., "GitLab", "GitHub", "Jira"). */
  platform: string;

  /**
   * Oldest platform version this profile supports.
   * Follows semver-like versioning (e.g., "17.0", "2024.1").
   *
   * Backward compatibility: when parsed from YAML, a legacy `platformVersion`
   * field is mapped to `platformVersionMin` with `platformVersionMax` unset.
   */
  platformVersionMin: string;

  /**
   * Newest platform version this profile has been tested against.
   * Optional — if absent, the profile is assumed to work with all versions
   * from `platformVersionMin` onward.
   */
  platformVersionMax?: string;

  /** Version of this profile definition itself (for update detection). */
  profileVersion: string;

  /** Brief description of what this profile supports. */
  description: string;

  /**
   * Known domains where this platform is hosted.
   * These are the default domains; users can add custom domains.
   * Each entry is a hostname (e.g., "gitlab.com", "github.com").
   */
  domains: string[];

  /**
   * CSS selector sets for page detection and data extraction.
   *
   * Each entry targets a different page context (e.g. detail view, list view).
   * The matcher scans ALL contexts whose `isSupported` gate matches the
   * current page and collects items from each. This handles pages where
   * multiple contexts are visible simultaneously (e.g. an issue list with
   * a detail sidebar open). Duplicate containers are deduplicated.
   */
  selectors: ProfileSelectors[];
}

// ---------------------------------------------------------------------------
// Installed profile — a profile that the user has downloaded and configured
// ---------------------------------------------------------------------------

/** An installed profile with user customizations. */
export interface InstalledProfile {
  /** The profile definition (from repository YAML). */
  definition: ProfileDefinition;

  /** Whether this profile is active (enabled by the user). */
  enabled: boolean;

  /**
   * Additional domains added by the user for this profile.
   * These are merged with the profile's built-in domains.
   */
  customDomains: string[];

  /** Timestamp of when this profile was last updated from the repository. */
  lastUpdated: string;
}

// ---------------------------------------------------------------------------
// Profile registry — metadata about available profiles in the repository
// ---------------------------------------------------------------------------

/** Metadata about an available profile in the repository (for the download list). */
export interface ProfileRegistryEntry {
  /** Profile ID (matches the YAML filename without extension). */
  id: string;

  /** Human-readable platform name. */
  name: string;

  /** Brief description. */
  description: string;

  /** Profile version in the repository. */
  profileVersion: string;

  /** Platform and version range. */
  platform: string;
  platformVersionMin: string;
  platformVersionMax?: string;

  /** Default domains. */
  domains: string[];

  /** YAML filename (relative to profiles/ directory). */
  filename: string;
}

// ---------------------------------------------------------------------------
// Page match result — what the content script found on the current page
// ---------------------------------------------------------------------------

/** Result of matching a profile against the current page. */
export interface PageMatchResult {
  /** The profile that matched. */
  profileId: string;

  /** The selector context that matched (e.g. "detail", "list", "default"). */
  context: string;

  /** Items found on the page that are eligible for time tracking. */
  items: PageMatchItem[];
}

/** A single trackable item found on a page. */
export interface PageMatchItem {
  /** The issue/task ID extracted from the page. */
  issueId: string;

  /** The issue/task title extracted from the page. */
  issueTitle: string;

  /** The DOM element that serves as the container for this item. */
  containerElement: Element;

  /** The DOM element next to which the widget should be injected. */
  anchorElement: Element;

  /** The grouping link (see ProfileSelectors.contextUrl), when the profile defines one. */
  contextUrl?: string;

  /** Tags read from the page (see ProfileSelectors.tags). */
  tags?: string[];
}
