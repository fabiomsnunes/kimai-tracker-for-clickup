/**
 * Description template rendering.
 *
 * Supports Twig/Mustache-style `{{ variable }}` interpolation.
 * Variables are replaced with their string values; unknown variables
 * are left as-is so the user can see what went wrong.
 */

// ---------------------------------------------------------------------------
// Default template (matches the original hardcoded behaviour)
// ---------------------------------------------------------------------------

export const DEFAULT_DESCRIPTION_TEMPLATE = '{{ issueId }} {{ issueTitle }}';

// ---------------------------------------------------------------------------
// Template variables interface
// ---------------------------------------------------------------------------

/**
 * Variables available for description template interpolation.
 *
 * Each property maps to a `{{ name }}` placeholder in the template string.
 */
export interface DescriptionTemplateVars {
  /** Issue/task identifier extracted from the page (e.g. "#5861", "kimai/kimai#5861"). */
  issueId: string;
  /** Issue/task title extracted from the page. */
  issueTitle: string;
  /** Full URL of the page where tracking was started. */
  pageUrl: string;
}

/** The names of all supported template variables. */
export const TEMPLATE_VARIABLE_NAMES: ReadonlyArray<keyof DescriptionTemplateVars> = [
  'issueId',
  'issueTitle',
  'pageUrl',
];

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/**
 * Render a description template by replacing `{{ variable }}` placeholders
 * with their corresponding values.
 *
 * - Whitespace inside braces is flexible: `{{issueId}}`, `{{ issueId }}`,
 *   and `{{  issueId  }}` all work.
 * - Unknown variables are left untouched (e.g. `{{ unknown }}` stays as-is).
 * - The result is trimmed to avoid leading/trailing whitespace from
 *   empty variable substitutions.
 */
export function renderDescriptionTemplate(template: string, vars: DescriptionTemplateVars): string {
  return template
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => {
      if (name in vars) {
        return vars[name as keyof DescriptionTemplateVars];
      }
      return match; // leave unknown variables untouched
    })
    .trim();
}
