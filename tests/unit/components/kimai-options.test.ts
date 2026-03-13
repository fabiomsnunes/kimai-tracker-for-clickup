/**
 * Tests for <kimai-options> — settings page component.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockSendMessage = vi.fn();
const mockGetBaseUrl = vi.fn();
const mockSetBaseUrl = vi.fn();
const mockGetApiToken = vi.fn();
const mockSetApiToken = vi.fn();
const mockGetDebugMode = vi.fn();
const mockSetDebugMode = vi.fn();
const mockDebugWatch = vi.fn();
const mockSetPinDismissed = vi.fn();

vi.mock('~/lib/messages', () => ({
  sendMessage: (...args: unknown[]) => mockSendMessage(...args),
}));

vi.mock('~/lib/storage', () => ({
  kimaiBaseUrl: {
    getValue: () => mockGetBaseUrl(),
    setValue: (v: string) => mockSetBaseUrl(v),
  },
  kimaiApiToken: {
    getValue: () => mockGetApiToken(),
    setValue: (v: string) => mockSetApiToken(v),
  },
  debugMode: {
    getValue: () => mockGetDebugMode(),
    watch: (fn: (v: boolean) => void) => mockDebugWatch(fn),
  },
  pinBannerDismissed: {
    setValue: (v: boolean) => mockSetPinDismissed(v),
  },
}));

// ---------------------------------------------------------------------------
// Import component AFTER mocks
// ---------------------------------------------------------------------------

import '~/components/kimai-options';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function createElement(): Promise<HTMLElement> {
  const el = document.createElement('kimai-options');
  document.body.appendChild(el);
  await flushPromises();
  return el;
}

function getShadow(el: HTMLElement): ShadowRoot {
  return el.shadowRoot!;
}

function getBaseUrlInput(el: HTMLElement): HTMLInputElement {
  return getShadow(el).querySelector('#base-url')! as HTMLInputElement;
}

function getApiTokenInput(el: HTMLElement): HTMLInputElement {
  return getShadow(el).querySelector('#api-token')! as HTMLInputElement;
}

function getSaveBtn(el: HTMLElement): HTMLButtonElement {
  return getShadow(el).querySelector('.btn-primary')! as HTMLButtonElement;
}

function getTestBtn(el: HTMLElement): HTMLButtonElement {
  return getShadow(el).querySelector('.btn-secondary')! as HTMLButtonElement;
}

function getStatusEl(el: HTMLElement): HTMLDivElement {
  return getShadow(el).querySelector('.status')! as HTMLDivElement;
}

function getDebugCheckbox(el: HTMLElement): HTMLInputElement {
  return getShadow(el).querySelector('input[type="checkbox"]')! as HTMLInputElement;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';

  mockGetBaseUrl.mockResolvedValue('https://kimai.example.com');
  mockGetApiToken.mockResolvedValue('my-token');
  mockGetDebugMode.mockResolvedValue(false);
  mockSetBaseUrl.mockResolvedValue(undefined);
  mockSetApiToken.mockResolvedValue(undefined);
  mockSetPinDismissed.mockResolvedValue(undefined);
  mockDebugWatch.mockReturnValue(vi.fn());

  // Default: pin banner not shown (pinned, not dismissed)
  mockSendMessage.mockImplementation((msg: { type: string }) => {
    if (msg.type === 'GetPinState') {
      return Promise.resolve({ data: { isPinned: true, bannerDismissed: false } });
    }
    if (msg.type === 'TestConnection') {
      return Promise.resolve({ data: { message: 'pong' } });
    }
    if (msg.type === 'SetDebugMode') {
      return Promise.resolve({ data: undefined });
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

  it('loads and displays stored base URL', async () => {
    const el = await createElement();
    expect(getBaseUrlInput(el).value).toBe('https://kimai.example.com');
  });

  it('loads and displays stored API token', async () => {
    const el = await createElement();
    expect(getApiTokenInput(el).value).toBe('my-token');
  });

  it('loads and displays debug mode state', async () => {
    mockGetDebugMode.mockResolvedValue(true);
    const el = await createElement();
    expect(getDebugCheckbox(el).checked).toBe(true);
  });

  it('has save and test buttons', async () => {
    const el = await createElement();
    expect(getSaveBtn(el)).not.toBeNull();
    expect(getTestBtn(el)).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Save behaviour
// ---------------------------------------------------------------------------

describe('save', () => {
  it('saves base URL and API token to storage', async () => {
    const el = await createElement();

    // Simulate user input
    const urlInput = getBaseUrlInput(el);
    urlInput.value = 'https://new-kimai.example.com';
    urlInput.dispatchEvent(new Event('input'));

    const tokenInput = getApiTokenInput(el);
    tokenInput.value = 'new-token';
    tokenInput.dispatchEvent(new Event('input'));

    getSaveBtn(el).click();
    await flushPromises();

    expect(mockSetBaseUrl).toHaveBeenCalledWith('https://new-kimai.example.com');
    expect(mockSetApiToken).toHaveBeenCalledWith('new-token');
  });

  it('strips trailing slashes from base URL on save', async () => {
    const el = await createElement();

    const urlInput = getBaseUrlInput(el);
    urlInput.value = 'https://kimai.example.com///';
    urlInput.dispatchEvent(new Event('input'));

    getSaveBtn(el).click();
    await flushPromises();

    expect(mockSetBaseUrl).toHaveBeenCalledWith('https://kimai.example.com');
  });

  it('shows success message after save', async () => {
    const el = await createElement();

    getSaveBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('saved');
    expect(status.className).toContain('success');
  });

  it('shows error message when save fails', async () => {
    mockSetBaseUrl.mockRejectedValue(new Error('Storage quota exceeded'));

    const el = await createElement();

    getSaveBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('Storage quota exceeded');
    expect(status.className).toContain('error');
  });
});

// ---------------------------------------------------------------------------
// Test connection
// ---------------------------------------------------------------------------

describe('test connection', () => {
  it('sends TestConnection message', async () => {
    const el = await createElement();

    getTestBtn(el).click();
    await flushPromises();

    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'TestConnection' });
  });

  it('shows success when connection works', async () => {
    const el = await createElement();

    getTestBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('successful');
    expect(status.className).toContain('success');
  });

  it('shows error when connection fails', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'TestConnection') {
        return Promise.resolve({ error: 'Connection refused' });
      }
      if (msg.type === 'GetPinState') {
        return Promise.resolve({ data: { isPinned: true, bannerDismissed: false } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();

    getTestBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('Connection refused');
    expect(status.className).toContain('error');
  });

  it('shows error when URL or token are empty', async () => {
    mockGetBaseUrl.mockResolvedValue('');
    mockGetApiToken.mockResolvedValue('');

    const el = await createElement();

    getTestBtn(el).click();
    await flushPromises();

    const status = getStatusEl(el);
    expect(status.textContent).toContain('enter both');
  });

  it('saves settings before testing', async () => {
    const el = await createElement();

    getTestBtn(el).click();
    await flushPromises();

    // Save should have been called before TestConnection
    expect(mockSetBaseUrl).toHaveBeenCalled();
    expect(mockSetApiToken).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Debug mode toggle
// ---------------------------------------------------------------------------

describe('debug mode', () => {
  it('sends SetDebugMode message when toggled on', async () => {
    mockGetDebugMode.mockResolvedValue(false);
    const el = await createElement();

    getDebugCheckbox(el).click();
    await flushPromises();

    expect(mockSendMessage).toHaveBeenCalledWith({ type: 'SetDebugMode', enabled: true });
  });

  it('dispatches debug-mode-changed event', async () => {
    const el = await createElement();
    const handler = vi.fn();
    el.addEventListener('debug-mode-changed', handler);

    getDebugCheckbox(el).click();
    await flushPromises();

    expect(handler).toHaveBeenCalledTimes(1);
    const detail = (handler.mock.calls[0]![0] as CustomEvent).detail;
    expect(detail.enabled).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Pin banner
// ---------------------------------------------------------------------------

describe('pin banner', () => {
  it('shows pin banner when not pinned and not dismissed', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetPinState') {
        return Promise.resolve({ data: { isPinned: false, bannerDismissed: false } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const banner = getShadow(el).querySelector('.pin-banner');
    expect(banner).not.toBeNull();
  });

  it('hides pin banner when already pinned', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetPinState') {
        return Promise.resolve({ data: { isPinned: true, bannerDismissed: false } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const banner = getShadow(el).querySelector('.pin-banner');
    expect(banner).toBeNull();
  });

  it('hides pin banner when dismissed', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetPinState') {
        return Promise.resolve({ data: { isPinned: false, bannerDismissed: true } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const banner = getShadow(el).querySelector('.pin-banner');
    expect(banner).toBeNull();
  });

  it('shows banner when isPinned is null (Firefox — unsupported API)', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetPinState') {
        return Promise.resolve({ data: { isPinned: null, bannerDismissed: false } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const banner = getShadow(el).querySelector('.pin-banner');
    expect(banner).not.toBeNull();
  });

  it('dismissing banner saves state and removes element', async () => {
    mockSendMessage.mockImplementation((msg: { type: string }) => {
      if (msg.type === 'GetPinState') {
        return Promise.resolve({ data: { isPinned: false, bannerDismissed: false } });
      }
      return Promise.resolve({ data: null });
    });

    const el = await createElement();
    const dismissBtn = getShadow(el).querySelector('.pin-banner-dismiss') as HTMLButtonElement;
    expect(dismissBtn).not.toBeNull();

    dismissBtn.click();
    await flushPromises();

    expect(mockSetPinDismissed).toHaveBeenCalledWith(true);
    const banner = getShadow(el).querySelector('.pin-banner');
    expect(banner).toBeNull();
  });
});
