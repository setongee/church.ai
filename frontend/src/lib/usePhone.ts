"use client";

import { useSyncExternalStore } from "react";

// The phone layout of Present is used below Tailwind's `lg` breakpoint (1024px): phones and small tablets. Above it, nothing changes.
const QUERY = "(max-width: 1023.98px)";

function subscribe(cb: () => void) {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
