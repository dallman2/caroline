// @testing-library/user-event is available (import { userEvent } from '@testing-library/user-event')
// for future interactive component tests (click, type, keyboard navigation).
import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Mock requestAnimationFrame — calls each callback once to prevent infinite loops
const rafCalled = new Set<FrameRequestCallback>();
vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => {
  if (!rafCalled.has(cb)) {
    rafCalled.add(cb);
    cb(0);
  }
  return 1;
}));
vi.stubGlobal('cancelAnimationFrame', vi.fn());

// Mock IntersectionObserver (not available in jsdom)
class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  callback: IntersectionObserverCallback;
  elements: Set<Element> = new Set();

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }

  observe(element: Element) {
    this.elements.add(element);
  }

  unobserve(element: Element) {
    this.elements.delete(element);
  }

  disconnect() {
    this.elements.clear();
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);

// Mock @react-three/fiber to avoid WebGL/Canvas issues in unit tests
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }: { children: React.ReactNode }) => children,
  useFrame: vi.fn(),
  useThree: vi.fn(() => ({
    camera: {},
    gl: { domElement: document.createElement('canvas') },
    scene: {},
    size: { width: 800, height: 600 },
  })),
}));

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
    get length() { return Object.keys(store).length; },
    key: vi.fn((index: number) => Object.keys(store)[index] || null),
  };
})();

vi.stubGlobal('localStorage', localStorageMock);
