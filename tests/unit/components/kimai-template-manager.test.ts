/**
 * Tests for <kimai-template-manager> — template CRUD UI component.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { TimerTemplate, Customer, Project, Activity } from '~/lib/api/types';

// ---------------------------------------------------------------------------
// Mocks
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

import '~/components/kimai-template-manager';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const CUSTOMERS: Customer[] = [
  { id: 1, name: 'Acme', number: null, comment: null, visible: true, company: null, color: null },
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
];

const ACTIVITIES: Activity[] = [
  { id: 100, name: 'Development', project: 10, comment: null, visible: true, color: null },
];

const TEMPLATE_A: TimerTemplate = {
  id: 'tpl-a',
  name: 'Daily standup',
  customerId: 1,
  customerName: 'Acme',
  projectId: 10,
  projectName: 'Website',
  activityId: 100,
  activityName: 'Development',
  description: 'standup notes',
  tags: 'meeting',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function createElement(): Promise<HTMLElement> {
  const el = document.createElement('kimai-template-manager');
  document.body.appendChild(el);
  await flushPromises();
  return el;
}

function getShadow(el: HTMLElement): ShadowRoot {
  return el.shadowRoot!;
}

function getAddBtn(el: HTMLElement): HTMLButtonElement {
  return getShadow(el).querySelector('.btn-primary.btn-small')! as HTMLButtonElement;
}

function getFormCard(el: HTMLElement): HTMLDivElement {
  return getShadow(el).querySelector('.form-card')! as HTMLDivElement;
}

function getNameInput(el: HTMLElement): HTMLInputElement {
  return getFormCard(el).querySelector('input[type="text"]')! as HTMLInputElement;
}

function getSaveBtn(el: HTMLElement): HTMLButtonElement {
  const buttons = getFormCard(el).querySelectorAll('.btn-primary');
  return buttons[0]! as HTMLButtonElement;
}

function getCancelBtn(el: HTMLElement): HTMLButtonElement {
  return getFormCard(el).querySelector('.btn-secondary')! as HTMLButtonElement;
}

function getStatusEl(el: HTMLElement): HTMLDivElement {
  return getShadow(el).querySelector('.status-message')! as HTMLDivElement;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';

  mockGetBaseUrl.mockResolvedValue('https://kimai.example.com');
  mockGetApiToken.mockResolvedValue('token-123');

  mockSendMessage.mockImplementation((msg: { type: string }) => {
    if (msg.type === 'GetTimerTemplates') {
      return Promise.resolve({ data: [] });
    }
    if (msg.type === 'FetchCustomers') {
      return Promise.resolve({ data: CUSTOMERS });
    }
    if (msg.type === 'FetchProjects') {
      return Promise.resolve({ data: PROJECTS });
    }
    if (msg.type === 'FetchActivities') {
      return Promise.resolve({ data: ACTIVITIES });
    }
    if (msg.type === 'SaveTimerTemplate') {
      return Promise.resolve({ data: [] });
    }
    if (msg.type === 'DeleteTimerTemplate') {
      return Promise.resolve({ data: { deleted: true } });
    }
    return Promise.resolve({ data: null });
  });
});

// ---------------------------------------------------------------------------
// Initial render
// ---------------------------------------------------------------------------

describe('initial render', () => {
  it('creates a shadow DOM', async () => {
    const el = await createElement();
    expect(getShadow(el)).not.toBeNull();
  });

  it('shows empty state when no templates', async () => {
    const el = await createElement();
    const empty = getShadow(el).querySelector('.empty-state');
    expect(empty).not.toBeNull();
    expect(empty!.textContent).toContain('No templates yet');
  });

  it('fetches templates and customers on connect', async () => {
    await createElement();
    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'GetTimerTemplates' });
    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'FetchCustomers' });
  });

  it('renders template cards when templates exist', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetTimerTemplates') {
        return Promise.resolve({ data: [TEMPLATE_A] });
      }
      if (msg.type === 'FetchCustomers') {
        return Promise.resolve({ data: CUSTOMERS });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const cards = getShadow(el).querySelectorAll('.template-card');
    expect(cards).toHaveLength(1);

    const nameEl = cards[0]!.querySelector('.template-name');
    expect(nameEl!.textContent).toBe('Daily standup');
  });

  it('form card is hidden initially', async () => {
    const el = await createElement();
    expect(getFormCard(el).style.display).toBe('none');
  });
});

// ---------------------------------------------------------------------------
// Form lifecycle
// ---------------------------------------------------------------------------

describe('form lifecycle', () => {
  it('opens create form when + New Template clicked', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    expect(getFormCard(el).style.display).toBe('');
  });

  it('disables add button while form is open', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    expect(getAddBtn(el).disabled).toBe(true);
  });

  it('closes form and re-enables add button on cancel', async () => {
    const el = await createElement();
    getAddBtn(el).click();
    getCancelBtn(el).click();

    expect(getFormCard(el).style.display).toBe('none');
    expect(getAddBtn(el).disabled).toBe(false);
  });

  it('sets form title to "New Template" for create', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    const formTitle = getFormCard(el).querySelector('.form-title');
    expect(formTitle!.textContent).toBe('New Template');
  });
});

// ---------------------------------------------------------------------------
// Form validation
// ---------------------------------------------------------------------------

describe('form validation', () => {
  it('shows error when name is empty', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    // Leave name empty, click save
    getSaveBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('name is required');
  });

  it('shows error when customer is not selected', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    getNameInput(el).value = 'My Template';
    getSaveBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('customer');
  });

  it('shows error when project is not selected', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    getNameInput(el).value = 'My Template';
    // Select a customer
    const customerSelect = getFormCard(el).querySelectorAll('select')[0]! as HTMLSelectElement;
    customerSelect.value = '1';
    customerSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    getSaveBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('project');
  });

  it('shows error when activity is not selected', async () => {
    const el = await createElement();
    getAddBtn(el).click();

    getNameInput(el).value = 'My Template';
    // Select customer
    const customerSelect = getFormCard(el).querySelectorAll('select')[0]! as HTMLSelectElement;
    customerSelect.value = '1';
    customerSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    // Select project
    const projectSelect = getFormCard(el).querySelectorAll('select')[1]! as HTMLSelectElement;
    projectSelect.value = '10';
    projectSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    getSaveBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('activity');
  });

  it('successfully saves when all required fields filled', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetTimerTemplates') return Promise.resolve({ data: [] });
      if (msg.type === 'FetchCustomers') return Promise.resolve({ data: CUSTOMERS });
      if (msg.type === 'FetchProjects') return Promise.resolve({ data: PROJECTS });
      if (msg.type === 'FetchActivities') return Promise.resolve({ data: ACTIVITIES });
      if (msg.type === 'SaveTimerTemplate') {
        return Promise.resolve({ data: [TEMPLATE_A] });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    getAddBtn(el).click();

    getNameInput(el).value = 'My Template';

    // Select customer
    const customerSelect = getFormCard(el).querySelectorAll('select')[0]! as HTMLSelectElement;
    customerSelect.value = '1';
    customerSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    // Select project
    const projectSelect = getFormCard(el).querySelectorAll('select')[1]! as HTMLSelectElement;
    projectSelect.value = '10';
    projectSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    // Select activity
    const activitySelect = getFormCard(el).querySelectorAll('select')[2]! as HTMLSelectElement;
    activitySelect.value = '100';

    getSaveBtn(el).click();
    await flushPromises();

    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SaveTimerTemplate' }),
    );

    // Form should close after successful save
    expect(getFormCard(el).style.display).toBe('none');

    // Success message
    const status = getStatusEl(el);
    expect(status.textContent).toContain('saved');
  });
});

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

describe('delete template', () => {
  it('sends DeleteTimerTemplate message when delete clicked', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetTimerTemplates') {
        return Promise.resolve({ data: [TEMPLATE_A] });
      }
      if (msg.type === 'FetchCustomers') return Promise.resolve({ data: CUSTOMERS });
      if (msg.type === 'DeleteTimerTemplate') {
        return Promise.resolve({ data: { deleted: true } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const deleteBtn = getShadow(el).querySelector('.btn-danger') as HTMLButtonElement;
    expect(deleteBtn).not.toBeNull();

    deleteBtn.click();
    await flushPromises();

    expect(mockSendMessage).toHaveBeenCalledWith({
      type: 'DeleteTimerTemplate',
      id: 'tpl-a',
    });
  });
});

// ---------------------------------------------------------------------------
// _generateId format (tested indirectly through save)
// ---------------------------------------------------------------------------

describe('generated template id', () => {
  it('generates a UUID-v4-like string when creating new template', async () => {
    let savedTemplate: TimerTemplate | null = null;

    mockSendMessage.mockImplementation((msg: { type: string; template?: TimerTemplate }) => {
      if (msg.type === 'GetTimerTemplates') return Promise.resolve({ data: [] });
      if (msg.type === 'FetchCustomers') return Promise.resolve({ data: CUSTOMERS });
      if (msg.type === 'FetchProjects') return Promise.resolve({ data: PROJECTS });
      if (msg.type === 'FetchActivities') return Promise.resolve({ data: ACTIVITIES });
      if (msg.type === 'SaveTimerTemplate') {
        savedTemplate = msg.template ?? null;
        return Promise.resolve({ data: [msg.template] });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    getAddBtn(el).click();

    getNameInput(el).value = 'Test';

    const customerSelect = getFormCard(el).querySelectorAll('select')[0]! as HTMLSelectElement;
    customerSelect.value = '1';
    customerSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    const projectSelect = getFormCard(el).querySelectorAll('select')[1]! as HTMLSelectElement;
    projectSelect.value = '10';
    projectSelect.dispatchEvent(new Event('change'));
    await flushPromises();

    const activitySelect = getFormCard(el).querySelectorAll('select')[2]! as HTMLSelectElement;
    activitySelect.value = '100';

    getSaveBtn(el).click();
    await flushPromises();

    expect(savedTemplate).not.toBeNull();
    // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
    const uuidV4Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(savedTemplate!.id).toMatch(uuidV4Regex);
  });
});

// ---------------------------------------------------------------------------
// Unconfigured extension
// ---------------------------------------------------------------------------

describe('unconfigured extension', () => {
  it('skips customer fetch when base URL is empty', async () => {
    mockGetBaseUrl.mockResolvedValue('');

    await createElement();

    // GetTimerTemplates is still called, but FetchCustomers should NOT be
    const fetchCustomerCalls = mockSendMessage.mock.calls.filter(
      (call: unknown[]) => (call[0] as { type: string }).type === 'FetchCustomers',
    );
    expect(fetchCustomerCalls).toHaveLength(0);
  });
});
