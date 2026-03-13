/**
 * Unit tests for description template rendering.
 */

import { describe, it, expect } from 'vitest';

import {
  renderDescriptionTemplate,
  DEFAULT_DESCRIPTION_TEMPLATE,
  TEMPLATE_VARIABLE_NAMES,
} from '~/lib/templates';
import type { DescriptionTemplateVars } from '~/lib/templates';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const SAMPLE_VARS: DescriptionTemplateVars = {
  issueId: '#5861 in kimai/kimai',
  issueTitle: 'Mandatory sub-activities (multi-select) depending on role or team',
  pageUrl: 'https://github.com/kimai/kimai/issues/5861',
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('renderDescriptionTemplate', () => {
  it('renders the default template correctly', () => {
    const result = renderDescriptionTemplate(DEFAULT_DESCRIPTION_TEMPLATE, SAMPLE_VARS);
    expect(result).toBe(
      '#5861 in kimai/kimai Mandatory sub-activities (multi-select) depending on role or team',
    );
  });

  it('replaces all known variables', () => {
    const template = '{{ issueId }} {{ issueTitle }} {{ pageUrl }}';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe(
      '#5861 in kimai/kimai Mandatory sub-activities (multi-select) depending on role or team https://github.com/kimai/kimai/issues/5861',
    );
  });

  it('handles template with only issueTitle', () => {
    const template = '{{ issueTitle }}';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe('Mandatory sub-activities (multi-select) depending on role or team');
  });

  it('handles template with custom formatting', () => {
    const template = '{{ issueTitle }} ({{ issueId }})';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe(
      'Mandatory sub-activities (multi-select) depending on role or team (#5861 in kimai/kimai)',
    );
  });

  it('handles template with URL link', () => {
    const template = '{{ issueTitle }} [{{ issueId }}]({{ pageUrl }})';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe(
      'Mandatory sub-activities (multi-select) depending on role or team [#5861 in kimai/kimai](https://github.com/kimai/kimai/issues/5861)',
    );
  });

  it('preserves unknown variables as-is', () => {
    const template = '{{ issueId }} {{ unknownVar }} {{ issueTitle }}';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe(
      '#5861 in kimai/kimai {{ unknownVar }} Mandatory sub-activities (multi-select) depending on role or team',
    );
  });

  it('handles whitespace variants in braces', () => {
    const template = '{{issueId}} {{  issueTitle  }}';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe(
      '#5861 in kimai/kimai Mandatory sub-activities (multi-select) depending on role or team',
    );
  });

  it('trims leading/trailing whitespace from result', () => {
    const template = '  {{ issueTitle }}  ';
    const result = renderDescriptionTemplate(template, SAMPLE_VARS);
    expect(result).toBe('Mandatory sub-activities (multi-select) depending on role or team');
  });

  it('handles empty template', () => {
    const result = renderDescriptionTemplate('', SAMPLE_VARS);
    expect(result).toBe('');
  });

  it('handles template with no variables', () => {
    const result = renderDescriptionTemplate('Static description', SAMPLE_VARS);
    expect(result).toBe('Static description');
  });

  it('handles empty variable values gracefully', () => {
    const emptyVars: DescriptionTemplateVars = {
      issueId: '',
      issueTitle: '',
      pageUrl: '',
    };
    const result = renderDescriptionTemplate('{{ issueId }} {{ issueTitle }}', emptyVars);
    expect(result).toBe('');
  });

  it('renders the issue-requested format correctly', () => {
    // The issue specifically requested this output format:
    // "Mandatory sub-activities (multi-select) depending on role or team
    //  ([#5861](https://github.com/kimai/kimai/issues/5861) in kimai/kimai)"
    const vars: DescriptionTemplateVars = {
      issueId: '#5861',
      issueTitle: 'Mandatory sub-activities (multi-select) depending on role or team',
      pageUrl: 'https://github.com/kimai/kimai/issues/5861',
    };
    const template = '{{ issueTitle }} ([{{ issueId }}]({{ pageUrl }}) in kimai/kimai)';
    const result = renderDescriptionTemplate(template, vars);
    expect(result).toBe(
      'Mandatory sub-activities (multi-select) depending on role or team ([#5861](https://github.com/kimai/kimai/issues/5861) in kimai/kimai)',
    );
  });
});

describe('DEFAULT_DESCRIPTION_TEMPLATE', () => {
  it('is defined and non-empty', () => {
    expect(DEFAULT_DESCRIPTION_TEMPLATE).toBe('{{ issueId }} {{ issueTitle }}');
  });
});

describe('TEMPLATE_VARIABLE_NAMES', () => {
  it('contains all expected variables', () => {
    expect(TEMPLATE_VARIABLE_NAMES).toContain('issueId');
    expect(TEMPLATE_VARIABLE_NAMES).toContain('issueTitle');
    expect(TEMPLATE_VARIABLE_NAMES).toContain('pageUrl');
  });

  it('has exactly 3 variables', () => {
    expect(TEMPLATE_VARIABLE_NAMES).toHaveLength(3);
  });
});
