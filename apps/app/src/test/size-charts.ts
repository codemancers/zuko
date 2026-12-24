/**
 * jsdom does no layout, so a chart measures itself as nothing and draws nothing: recharts sizes
 * itself from a ResizeObserver, and the stub in setup.ts never reports anything. Call this in a
 * describe block to let it report a size as a browser would, for the length of that file.
 */
export function sizeCharts() {
  const original = globalThis.ResizeObserver;

  beforeAll(() => {
    globalThis.ResizeObserver = class {
      constructor(private readonly report: ResizeObserverCallback) {}
      observe(target: Element) {
        const size = { width: 600, height: 300 };
        this.report(
          [{ target, contentRect: size as DOMRectReadOnly }] as ResizeObserverEntry[],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterAll(() => {
    globalThis.ResizeObserver = original;
  });
}
