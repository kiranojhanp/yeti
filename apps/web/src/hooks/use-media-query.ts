"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** True once the client has hydrated; false on the server and first client render. */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

/**
 * Tracks a CSS media query. The server snapshot is `false`, so the first
 * client render matches the server and the real value arrives after hydration.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useMemo(
    () => (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query]
  );
  const getSnapshot = useCallback(
    () => window.matchMedia(query).matches,
    [query]
  );

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
