import { useCallback, useEffect, useState } from "react";
import { owner } from "./github";
import type { PortfolioState } from "./types";

const LOCAL_KEY = "fn_portfolio_local_v1";

const emptyPortfolio = (): PortfolioState => ({
  version: 1,
  changed: "",
  txns: [],
  assets: [],
  watchlist: [],
  reader: null,
});

interface SharedPortfolioStore {
  initialized: boolean;
  loading: boolean;
  state: PortfolioState | null;
  error: string | null;
  migrationWarning: string | null;
  dirty?: boolean;
}

type Subscriber = (current: SharedPortfolioStore) => void;

let shared: SharedPortfolioStore = {
  initialized: false,
  loading: true,
  state: null,
  error: null,
  migrationWarning: null,
};
const subscribers = new Set<Subscriber>();

function publish(next: Partial<SharedPortfolioStore>): void {
  shared = { ...shared, ...next };
  subscribers.forEach((notify) => notify(shared));
}

function initialize(): SharedPortfolioStore {
  if (shared.initialized) return shared;
  let legacy: Partial<PortfolioState> | null = null;
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PortfolioState>;
      if (parsed && Array.isArray(parsed.txns) && Array.isArray(parsed.assets)) legacy = parsed;
    }
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    // Private browsing may block storage. The portfolio still works in memory.
  }
  publish({
    initialized: true,
    loading: false,
    state: legacy ? { ...emptyPortfolio(), ...legacy } : emptyPortfolio(),
    error: null,
    migrationWarning: legacy
      ? "Postojeći portfolio je prenet u trenutnu sesiju i uklonjen iz pregledača. Sačuvaj ga imenom i lozinkom u cloud-u da ga ne izgubiš."
      : null,
  });
  return shared;
}

export interface UsePortfolioResult extends SharedPortfolioStore {
  reload: () => Promise<void>;
  save: (state: Partial<PortfolioState>) => Promise<PortfolioState>;
  markCloudSaved: () => void;
  isOwner: boolean;
}

export function usePortfolio(): UsePortfolioResult {
  const [st, setSt] = useState<SharedPortfolioStore>(() => shared);
  const reload = useCallback(async () => {
    const current = initialize();
    setSt(current);
  }, []);

  useEffect(() => {
    const notify: Subscriber = (current) => setSt(current);
    subscribers.add(notify);
    void reload();
    return () => {
      subscribers.delete(notify);
    };
  }, [reload]);

  const save = useCallback(async (state: Partial<PortfolioState>) => {
    const saved: PortfolioState = {
      ...emptyPortfolio(),
      ...state,
      changed: new Date().toISOString(),
    };
    if (saved.reader && saved.reader.repo && saved.reader.token) {
      owner.set(saved.reader);
    }
    publish({ initialized: true, loading: false, state: saved, error: null, dirty: true });
    return saved;
  }, []);

  const markCloudSaved = useCallback(() => {
    publish({ migrationWarning: null, dirty: false });
  }, []);

  return { ...st, reload, save, markCloudSaved, isOwner: false };
}
