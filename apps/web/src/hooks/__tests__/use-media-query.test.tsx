// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useIsHydrated, useMediaQuery } from "../use-media-query";

type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();
const matches = new Map<string, boolean>();

function installMatchMedia(initial: Record<string, boolean>) {
  listeners.clear();
  matches.clear();

  for (const [query, value] of Object.entries(initial)) {
    listeners.set(query, new Set());
    matches.set(query, value);
  }

  window.matchMedia = vi.fn((query: string) => {
    if (!listeners.has(query)) {
      listeners.set(query, new Set());
      matches.set(query, false);
    }

    return {
      get matches() {
        return matches.get(query)!;
      },
      media: query,
      onchange: null,
      addEventListener: (type: string, listener: Listener) => {
        if (type === "change") listeners.get(query)!.add(listener);
      },
      removeEventListener: (type: string, listener: Listener) => {
        if (type === "change") listeners.get(query)!.delete(listener);
      },
      addListener: (listener: Listener) => listeners.get(query)!.add(listener),
      removeListener: (listener: Listener) =>
        listeners.get(query)!.delete(listener),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList;
  }) as unknown as typeof window.matchMedia;
}

function setMatches(query: string, value: boolean) {
  matches.set(query, value);
  for (const listener of listeners.get(query) ?? []) listener();
}

function subscriberCount(query: string) {
  return listeners.get(query)?.size ?? 0;
}

function MediaProbe({ query }: { query: string }) {
  return createElement("span", null, String(useMediaQuery(query)));
}

function HydratedProbe() {
  return createElement("span", null, String(useIsHydrated()));
}

const QUERY = "(min-width: 1024px)";

let container: HTMLDivElement;
let root: Root | null;

beforeEach(() => {
  // React 19 only treats updates as act()ed when this flag is set.
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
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
  vi.restoreAllMocks();
});

describe("useMediaQuery", () => {
  it("starts from the current match state and follows change events", () => {
    installMatchMedia({ [QUERY]: false });

    root = createRoot(container);
    act(() => root!.render(createElement(MediaProbe, { query: QUERY })));

    expect(container.textContent).toBe("false");
    expect(window.matchMedia).toHaveBeenCalledWith(QUERY);
    expect(subscriberCount(QUERY)).toBe(1);

    act(() => setMatches(QUERY, true));
    expect(container.textContent).toBe("true");

    act(() => setMatches(QUERY, false));
    expect(container.textContent).toBe("false");
  });

  it("starts true when the query already matches", () => {
    installMatchMedia({ [QUERY]: true });

    root = createRoot(container);
    act(() => root!.render(createElement(MediaProbe, { query: QUERY })));

    expect(container.textContent).toBe("true");
  });

  it("unsubscribes when the component unmounts", () => {
    installMatchMedia({ [QUERY]: false });

    root = createRoot(container);
    act(() => root!.render(createElement(MediaProbe, { query: QUERY })));
    expect(subscriberCount(QUERY)).toBe(1);

    act(() => root!.unmount());
    root = null;

    expect(subscriberCount(QUERY)).toBe(0);
    // A late change must not reach the unmounted component.
    setMatches(QUERY, true);
    expect(container.textContent).toBe("");
  });

  it("moves the subscription when the query changes", () => {
    const other = "(min-width: 640px)";
    installMatchMedia({ [QUERY]: false, [other]: true });

    root = createRoot(container);
    act(() => root!.render(createElement(MediaProbe, { query: QUERY })));
    expect(container.textContent).toBe("false");

    act(() => root!.render(createElement(MediaProbe, { query: other })));
    expect(container.textContent).toBe("true");
    expect(subscriberCount(QUERY)).toBe(0);
    expect(subscriberCount(other)).toBe(1);

    act(() => setMatches(other, false));
    expect(container.textContent).toBe("false");
  });

  it("renders false on the server even when the query matches", () => {
    installMatchMedia({ [QUERY]: true });

    expect(
      renderToString(createElement(MediaProbe, { query: QUERY }))
    ).toContain(">false<");
  });
});

describe("useIsHydrated", () => {
  it("is false during server rendering and true after a client render", () => {
    expect(renderToString(createElement(HydratedProbe))).toContain(">false<");

    root = createRoot(container);
    act(() => root!.render(createElement(HydratedProbe)));

    expect(container.textContent).toBe("true");
  });
});
