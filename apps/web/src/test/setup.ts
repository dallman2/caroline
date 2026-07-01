import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Mock EventSource for SSE testing
export class MockEventSource {
  static instances: MockEventSource[] = [];
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  listeners: Record<string, (ev: Event) => void> = {};
  onopen: (() => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  readyState: number = 0;
  close = vi.fn(function(this: MockEventSource) {
    this.readyState = MockEventSource.CLOSED;
  });
  url: string;

  constructor(url: string) {
    this.url = url;
    this.readyState = MockEventSource.CONNECTING;
    MockEventSource.instances.push(this);
    // Simulate async connection
    setTimeout(() => {
      this.readyState = MockEventSource.OPEN;
      this.onopen?.();
    }, 0);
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
        { deviceId: 'bh2guid', kind: 'audioinput', label: 'BlackHole 2ch', groupId: 'g3' },
        { deviceId: 'bh16guid', kind: 'audioinput', label: 'BlackHole 16ch', groupId: 'g4' },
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
