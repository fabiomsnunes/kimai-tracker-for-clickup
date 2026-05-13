/**
 * Tests for <kimai-task-picker> — cascading customer > project > activity selects.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { Customer, Project, Activity } from '~/lib/api/types';

// ---------------------------------------------------------------------------
// Mocks — must be set up before importing the component
// ---------------------------------------------------------------------------

const mockSendMessage = vi.fn();
const mockGetBaseUrl = vi.fn();
const mockGetApiToken = vi.fn();

vi.mock('~/lib/messages', () => ({
  sendMessage: (...args: unknown[]) => mockSendMessage(...args),
}));

vi.mock('~/lib/storage', () => ({
  kimaiBaseUrl: { getValue: () => mockGetBaseUrl() },
  kimaiApiToken: { getValue: () => mockGetApiToken() },
}));

// ---------------------------------------------------------------------------
// Import component AFTER mocks
// ---------------------------------------------------------------------------

import '~/components/kimai-task-picker';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const CUSTOMERS: Customer[] = [
  {
    id: 1,
    name: 'Acme Corp',
    number: null,
    comment: null,
    visible: true,
    company: null,
    color: null,
  },
  { id: 2, name: 'Globex', number: null, comment: null, visible: true, company: null, color: null },
];

const PROJECTS: Project[] = [
  {
    id: 10,
    name: 'Website',
    customer: 1,
    comment: null,
    visible: true,
    globalActivities: true,
    color: null,
  },
  {
    id: 20,
    name: 'Mobile',
    customer: 1,
    comment: null,
    visible: true,
    globalActivities: false,
    color: null,
  },
];

const ACTIVITIES: Activity[] = [
  { id: 100, name: 'Development', project: 10, comment: null, visible: true, color: null },
  { id: 200, name: 'Testing', project: 10, comment: null, visible: true, color: null },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Creates a <kimai-task-picker> and waits for the constructor's
 * async _fetchCustomers call to complete and render.
 */
async function createElement(): Promise<HTMLElement> {
  const el = document.createElement('kimai-task-picker');
  document.body.appendChild(el);
  // Flush all microtasks so the async _fetchCustomers resolves and renders
  await flushPromises();
  return el;
}

/** Flush all pending microtasks (Promise callbacks). */
function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function getShadowSelect(el: HTMLElement, index: number): HTMLSelectElement {
  const selects = el.shadowRoot!.querySelectorAll('select');
  return selects[index]! as HTMLSelectElement;
}

function getCustomerSelect(el: HTMLElement): HTMLSelectElement {
  return getShadowSelect(el, 0);
}

function getProjectSelect(el: HTMLElement): HTMLSelectElement {
  return getShadowSelect(el, 1);
}

function getActivitySelect(el: HTMLElement): HTMLSelectElement {
  return getShadowSelect(el, 2);
}

function getErrorEl(el: HTMLElement): HTMLSpanElement {
  return el.shadowRoot!.querySelector('.error')! as HTMLSpanElement;
}

function changeSelect(select: HTMLSelectElement, value: string): void {
  select.value = value;
  select.dispatchEvent(new Event('change'));
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';

  // Default: configured extension, successful customer fetch
  mockGetBaseUrl.mockResolvedValue('https://kimai.example.com');
  mockGetApiToken.mockResolvedValue('api-token-123');
  mockSendMessage.mockImplementation((msg: { type: string }) => {
    if (msg.type === 'FetchCustomers') {
      return Promise.resolve({ data: CUSTOMERS });
    }
    if (msg.type === 'FetchProjects') {
      return Promise.resolve({ data: PROJECTS });
    }
    if (msg.type === 'FetchActivities') {
      return Promise.resolve({ data: ACTIVITIES });
    }
    return Promise.resolve({ data: null });
  });
});

// ---------------------------------------------------------------------------
// Constructor & initial render
// ---------------------------------------------------------------------------

describe('initial render', () => {
  it('creates a shadow DOM', async () => {
    const el = await createElement();
    expect(el.shadowRoot).not.toBeNull();
  });

  it('has three select elements (customer, project, activity)', async () => {
    const el = await createElement();
    const selects = el.shadowRoot!.querySelectorAll('select');
    expect(selects).toHaveLength(3);
  });

  it('fetches customers on creation', async () => {
    await createElement();
    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'FetchCustomers' });
  });

  it('populates customer select with fetched customers', async () => {
    const el = await createElement();
    const select = getCustomerSelect(el);
    // placeholder + 2 customers = 3 options
    expect(select.options).toHaveLength(3);
    expect(select.options[1]!.textContent).toBe('Acme Corp');
    expect(select.options[2]!.textContent).toBe('Globex');
  });

  it('project select is disabled initially (no customer selected)', async () => {
    const el = await createElement();
    const select = getProjectSelect(el);
    expect(select.disabled).toBe(true);
  });

  it('activity select is disabled initially (no project selected)', async () => {
    const el = await createElement();
    const select = getActivitySelect(el);
    expect(select.disabled).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Unconfigured extension
// ---------------------------------------------------------------------------

describe('unconfigured extension', () => {
  it('shows error when base URL is empty', async () => {
    mockGetBaseUrl.mockResolvedValue('');
    mockGetApiToken.mockResolvedValue('token');

    const el = await createElement();
    const errorEl = getErrorEl(el);

    expect(errorEl.style.display).not.toBe('none');
    expect(errorEl.textContent).toContain('configure');
  });

  it('shows error when API token is empty', async () => {
    mockGetBaseUrl.mockResolvedValue('https://kimai.example.com');
    mockGetApiToken.mockResolvedValue('');

    const el = await createElement();
    const errorEl = getErrorEl(el);

    expect(errorEl.style.display).not.toBe('none');
    expect(errorEl.textContent).toContain('configure');
  });

  it('does not call sendMessage when not configured', async () => {
    mockGetBaseUrl.mockResolvedValue('');
    mockGetApiToken.mockResolvedValue('');

    await createElement();

    expect(mockSendMessage).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Cascading selection
// ---------------------------------------------------------------------------

describe('cascading selection', () => {
  it('selecting a customer enables and fetches projects', async () => {
    const el = await createElement();
    const customerSelect = getCustomerSelect(el);

    changeSelect(customerSelect, '1');
    await flushPromises();

    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'FetchProjects', customer: 1 });

    const projectSelect = getProjectSelect(el);
    expect(projectSelect.disabled).toBe(false);
    // placeholder + 2 projects
    expect(projectSelect.options).toHaveLength(3);
  });

  it('selecting a project enables and fetches activities', async () => {
    const el = await createElement();

    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();

    changeSelect(getProjectSelect(el), '10');
    await flushPromises();

    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'FetchActivities', project: 10 });

    const activitySelect = getActivitySelect(el);
    expect(activitySelect.disabled).toBe(false);
    // placeholder + 2 activities
    expect(activitySelect.options).toHaveLength(3);
  });

  it('dispatches task-selected event on customer change', async () => {
    const el = await createElement();
    const handler = vi.fn();
    el.addEventListener('task-selected', handler);

    changeSelect(getCustomerSelect(el), '1');

    expect(handler).toHaveBeenCalledTimes(1);
    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.customerId).toBe(1);
    expect(detail.projectId).toBeNull();
    expect(detail.activityId).toBeNull();
  });

  it('dispatches task-selected event on project change', async () => {
    const el = await createElement();

    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();

    const handler = vi.fn();
    el.addEventListener('task-selected', handler);

    changeSelect(getProjectSelect(el), '10');

    expect(handler).toHaveBeenCalledTimes(1);
    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.customerId).toBe(1);
    expect(detail.projectId).toBe(10);
    expect(detail.activityId).toBeNull();
  });

  it('dispatches task-selected event on activity change', async () => {
    const el = await createElement();

    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();

    changeSelect(getProjectSelect(el), '10');
    await flushPromises();

    const handler = vi.fn();
    el.addEventListener('task-selected', handler);

    changeSelect(getActivitySelect(el), '100');

    expect(handler).toHaveBeenCalledTimes(1);
    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.customerId).toBe(1);
    expect(detail.projectId).toBe(10);
    expect(detail.activityId).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// Reset behaviour
// ---------------------------------------------------------------------------

describe('reset behaviour', () => {
  it('clearing customer resets project and activity', async () => {
    const el = await createElement();

    // Select customer, project, activity
    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();
    changeSelect(getProjectSelect(el), '10');
    await flushPromises();
    changeSelect(getActivitySelect(el), '100');

    // Now clear customer
    const handler = vi.fn();
    el.addEventListener('task-selected', handler);
    changeSelect(getCustomerSelect(el), '');

    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.customerId).toBeNull();
    expect(detail.projectId).toBeNull();
    expect(detail.activityId).toBeNull();

    // Project and activity selects should be disabled
    expect(getProjectSelect(el).disabled).toBe(true);
    expect(getActivitySelect(el).disabled).toBe(true);
  });

  it('clearing project resets activity', async () => {
    const el = await createElement();

    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();
    changeSelect(getProjectSelect(el), '10');
    await flushPromises();
    changeSelect(getActivitySelect(el), '100');

    // Clear project
    const handler = vi.fn();
    el.addEventListener('task-selected', handler);
    changeSelect(getProjectSelect(el), '');

    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.projectId).toBeNull();
    expect(detail.activityId).toBeNull();
    expect(getActivitySelect(el).disabled).toBe(true);
  });

  it('clearing activity only clears activity', async () => {
    const el = await createElement();

    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();
    changeSelect(getProjectSelect(el), '10');
    await flushPromises();
    changeSelect(getActivitySelect(el), '100');

    // Clear activity
    const handler = vi.fn();
    el.addEventListener('task-selected', handler);
    changeSelect(getActivitySelect(el), '');

    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.customerId).toBe(1);
    expect(detail.projectId).toBe(10);
    expect(detail.activityId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------

describe('error handling', () => {
  it('shows error when FetchCustomers fails', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'FetchCustomers') {
        return Promise.resolve({ error: 'Network error' });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const errorEl = getErrorEl(el);

    expect(errorEl.style.display).not.toBe('none');
    expect(errorEl.textContent).toBe('Network error');
  });

  it('shows error when FetchProjects fails', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'FetchCustomers') {
        return Promise.resolve({ data: CUSTOMERS });
      }
      if (msg.type === 'FetchProjects') {
        return Promise.resolve({ error: 'Server error' });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();

    const errorEl = getErrorEl(el);
    expect(errorEl.textContent).toBe('Server error');
  });

  it('shows error when FetchActivities fails', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'FetchCustomers') {
        return Promise.resolve({ data: CUSTOMERS });
      }
      if (msg.type === 'FetchProjects') {
        return Promise.resolve({ data: PROJECTS });
      }
      if (msg.type === 'FetchActivities') {
        return Promise.resolve({ error: 'Timeout' });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    changeSelect(getCustomerSelect(el), '1');
    await flushPromises();

    changeSelect(getProjectSelect(el), '10');
    await flushPromises();

    const errorEl = getErrorEl(el);
    expect(errorEl.textContent).toBe('Timeout');
  });

  it('handles null data gracefully (treats as empty array)', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'FetchCustomers') {
        return Promise.resolve({ data: null });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const select = getCustomerSelect(el);
    // Only placeholder option
    expect(select.options).toHaveLength(1);
  });
});
