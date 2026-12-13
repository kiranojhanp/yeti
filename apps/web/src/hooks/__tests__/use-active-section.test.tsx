// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useActiveSection } from "../use-active-section";

interface EmittedEntry {
  target: Element;
  isIntersecting: boolean;
}

class FakeIntersectionObserver implements IntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  readonly root = null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];
  readonly observed: Element[] = [];
  disconnected = false;

  constructor(
    private readonly callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    this.rootMargin = options?.rootMargin ?? "0px";
    this.thresholds = Array.isArray(options?.threshold)
      ? options.threshold
      : [options?.threshold ?? 0];
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element) {
    this.observed.push(target);
  }

  unobserve() {}

  disconnect() {
    this.disconnected = true;
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  emit(entries: EmittedEntry[]) {
    this.callback(entries as IntersectionObserverEntry[], this);
  }
}

function addSection(id: string, top: number, height = 400) {
  const section = document.createElement("section");
  section.id = id;
  section.getBoundingClientRect = () =>
    ({
      top,
      bottom: top + height,
      height,
      left: 0,
      right: 0,
      width: 1000,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(section);
  return section;
}

function Probe({ navbarHeight }: { navbarHeight: number }) {
  const active = useActiveSection(navbarHeight);
  return createElement("span", null, active ?? "none");
}

let container: HTMLDivElement;
let root: Root | null;

function render(height: number) {
  root = createRoot(container);
  act(() => root!.render(createElement(Probe, { navbarHeight: height })));
}

function latestObserver() {
  const observer = FakeIntersectionObserver.instances.at(-1);
  if (!observer) throw new Error("no IntersectionObserver was created");
  return observer;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = null;
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  container.remove();
  vi.unstubAllGlobals();
});

describe("useActiveSection", () => {
  it("observes sections with a root margin derived from the navbar height", () => {
    const hero = addSection("hero", 120);
    const features = addSection("features", 300);
    const ignored = addSection("ignored", 500);
    ignored.removeAttribute("id");

    render(80);
    const observer = latestObserver();

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    expect(observer.root).toBeNull();
    expect(observer.rootMargin).toBe("-80px 0px -50% 0px");
    expect(observer.thresholds).toEqual([0]);
    expect(observer.observed).toEqual([hero, features]);
    expect(container.textContent).toBe("none");
  });

  it("picks the intersecting section whose top edge is closest below the navbar", () => {
    addSection("hero", 120);
    const features = addSection("features", 300);

    render(80);
    const observer = latestObserver();

    act(() =>
      observer.emit([
        { target: document.getElementById("hero")!, isIntersecting: true },
      ])
    );
    expect(container.textContent).toBe("hero");

    // Features also enters the zone but starts lower, so hero stays active.
    act(() => observer.emit([{ target: features, isIntersecting: true }]));
    expect(container.textContent).toBe("hero");

    // Once features' top crosses above hero's, it becomes the active section.
    features.getBoundingClientRect = () =>
      ({ top: 40, bottom: 440, height: 400 }) as DOMRect;
    act(() => observer.emit([{ target: features, isIntersecting: true }]));
    expect(container.textContent).toBe("features");

    // A section that leaves the zone is dropped from the candidate set.
    act(() =>
      observer.emit([
        { target: document.getElementById("hero")!, isIntersecting: false },
      ])
    );
    expect(container.textContent).toBe("features");

    // No sections intersecting any more clears the active section.
    act(() => observer.emit([{ target: features, isIntersecting: false }]));
    expect(container.textContent).toBe("none");
  });

  it("uses only changed entries, not the full observed set", () => {
    addSection("hero", 120);
    addSection("features", 300);

    render(80);
    const observer = latestObserver();

    // Only the higher section is reported as entering. The lower section has
    // never been seen and must not be considered.
    act(() =>
      observer.emit([
        { target: document.getElementById("features")!, isIntersecting: true },
      ])
    );
    expect(container.textContent).toBe("features");
  });

  it("does nothing before the navbar height is measured", () => {
    addSection("hero", 120);

    render(0);

    expect(FakeIntersectionObserver.instances).toHaveLength(0);
    expect(container.textContent).toBe("none");
  });

  it("does nothing when the page has no sections", () => {
    render(80);

    expect(FakeIntersectionObserver.instances).toHaveLength(0);
    expect(container.textContent).toBe("none");
  });

  it("recreates the observer when the navbar height changes", () => {
    const hero = addSection("hero", 120);

    render(80);
    const first = latestObserver();

    act(() =>
      root!.render(createElement(Probe, { navbarHeight: 120 }))
    );

    expect(first.disconnected).toBe(true);
    const second = latestObserver();
    expect(second).not.toBe(first);
    expect(second.rootMargin).toBe("-120px 0px -50% 0px");
    expect(second.observed).toEqual([hero]);
  });

  it("disconnects the observer on unmount", () => {
    addSection("hero", 120);

    render(80);
    const observer = latestObserver();
    expect(observer.disconnected).toBe(false);

    act(() => root!.unmount());
    root = null;

    expect(observer.disconnected).toBe(true);
  });
});
