import { useEffect, useState } from "react";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

const KEY = "fn_theme";
const DARK_META = "#0c0b0c";
const LIGHT_META = "#f8f7f5";

type Listener = (pref: ThemePreference, resolved: ResolvedTheme) => void;
const listeners = new Set<Listener>();

function readStored(): ThemePreference {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* private mode */
  }
  return "system";
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

let currentPref: ThemePreference = readStored();
let currentResolved: ResolvedTheme = resolveTheme(currentPref);

export function applyTheme(pref: ThemePreference): ResolvedTheme {
  currentPref = pref;
  currentResolved = resolveTheme(pref);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = currentResolved;
    document.documentElement.style.colorScheme = currentResolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", currentResolved === "dark" ? DARK_META : LIGHT_META);
  }
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* private mode */
  }
  listeners.forEach((fn) => fn(currentPref, currentResolved));
  return currentResolved;
}

if (typeof window !== "undefined" && window.matchMedia) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (currentPref === "system") applyTheme("system");
  };
  if (mq.addEventListener) mq.addEventListener("change", onChange);
}

export function useTheme(): {
  pref: ThemePreference;
  resolved: ResolvedTheme;
  setTheme: (next: ThemePreference) => void;
} {
  const [state, setState] = useState<{ pref: ThemePreference; resolved: ResolvedTheme }>({
    pref: currentPref,
    resolved: currentResolved,
  });

  useEffect(() => {
    const fn: Listener = (pref, resolved) => setState({ pref, resolved });
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  return {
    pref: state.pref,
    resolved: state.resolved,
    setTheme: (next: ThemePreference) => {
      applyTheme(next);
    },
  };
}
