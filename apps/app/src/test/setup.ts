import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom lacks a few browser APIs that Radix UI and the sheet rely on.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};

// jsdom does no layout, so the virtualised sheet would see a scroller of no height and rows of
// no height, and draw nothing. Give the sheet a viewport (an 800px table of 32px rows) and
// leave every other element as it was.
const TEST_VIEWPORT_HEIGHT = 800;
const TEST_ROW_HEIGHT = 32;
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get(this: HTMLElement) {
    return this.hasAttribute('data-index') ? TEST_ROW_HEIGHT : 0;
  },
});
// The scroller is measured by its client size, the rows by their offset height.
Object.defineProperty(Element.prototype, 'clientHeight', {
  configurable: true,
  get(this: Element) {
    return this.getAttribute('role') === 'table' ? TEST_VIEWPORT_HEIGHT : 0;
  },
});
Object.defineProperty(Element.prototype, 'clientWidth', {
  configurable: true,
  get(this: Element) {
    return this.getAttribute('role') === 'table' ? 1200 : 0;
  },
});

afterEach(() => cleanup());
