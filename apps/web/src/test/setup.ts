import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Mock EventSource for SSE testing
class MockEventSource {
  static instances: MockEventSource[] = [];
  listeners: Record<string, (ev: Event) => void> = {};
  onopen: (() => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  close = vi.fn();
  url: string;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (ev: Event) => void) {
    this.listeners[type] = listener;
  }

  removeEventListener(type: string) {
    delete this.listeners[type];
  }
}

vi.stubGlobal('EventSource', MockEventSource);

// Mock MediaDevices
if (typeof navigator !== 'undefined') {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: vi.fn().mockResolvedValue({
        getTracks: () => [{ stop: vi.fn() }],
      }),
      enumerateDevices: vi.fn().mockResolvedValue([
        { deviceId: 'default-mic', kind: 'audioinput', label: 'Default Mic', groupId: 'g1' },
        { deviceId: 'external-mic', kind: 'audioinput', label: 'External Mic', groupId: 'g2' },
      ]),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
    configurable: true,
  });
}

// Mock document.modelContext for WebMCP polyfill (MCP-B uses document.modelContext as canonical)
if (typeof document !== 'undefined') {
  Object.defineProperty(document, 'modelContext', {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value.toString();
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
  };
})();

vi.stubGlobal('localStorage', localStorageMock);

// Mock tldraw to avoid heavy WASM/DOM issues in unit tests
vi.mock('tldraw', () => ({
  Tldraw: () => null,
  createTLStore: () => ({
    listen: vi.fn(() => vi.fn()),
    getSnapshot: vi.fn(() => ({})),
    loadSnapshot: vi.fn(),
    mergeRemoteChanges: vi.fn((fn) => fn()),
    put: vi.fn(),
  }),
  defaultShapeUtils: [],
  throttle: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
}));

// Mock Automerge
vi.mock('@automerge/automerge', () => ({
  init: vi.fn(() => ({})),
  initSyncState: vi.fn(() => ({})),
  receiveSyncMessage: vi.fn((doc) => [doc, {}]),
  generateSyncMessage: vi.fn(() => [{}, null]),
  change: vi.fn((doc, fn) => {
    const next = { ...doc };
    fn(next);
    return next;
  }),
}));
