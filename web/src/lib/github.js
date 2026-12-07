// Pristup privatnoj grani sa celim tekstovima vesti (read-only fine-grained token).
// Token se drži isključivo u radnoj memoriji trenutne sesije (i opciono u šifrovanom cloud profilu).
// Nikad se ne upisuje u localStorage ni u Service Worker keš.

const LEGACY_KEY = "fn_owner";
const API = "https://api.github.com";

let sessionOwner = null;
const listeners = new Set();
const tcache = {};

// Ukloni eventualni stari token iz localStorage-a.
try {
  localStorage.removeItem(LEGACY_KEY);
} catch { /* privatni režim */ }

function notify() {
  listeners.forEach((fn) => fn(sessionOwner));
}

export const owner = {
  get() {
    return sessionOwner;
  },
  set(v) {
    sessionOwner = v && v.repo && v.token ? { repo: String(v.repo).trim(), token: String(v.token).trim() } : null;
    Object.keys(tcache).forEach((k) => delete tcache[k]);
    notify();
  },
  clear() {
    sessionOwner = null;
    Object.keys(tcache).forEach((k) => delete tcache[k]);
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch { /* privatni režim */ }
    notify();
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

const hdr = (tok, raw) => ({
  Authorization: `Bearer ${tok}`,
  Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

export async function testOwner(o) {
  const repo = String(o?.repo || "").trim();
  const token = String(o?.token || "").trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new Error("Unesi repozitorijum u obliku korisnik/repozitorijum.");
  }
  const r = await fetch(`${API}/repos/${repo}/contents/index.json?ref=texts`, {
    headers: hdr(token),
    cache: "no-store",
  });
  if (r.status === 404) {
    const check = await fetch(`${API}/repos/${repo}`, { headers: hdr(token), cache: "no-store" });
    if (!check.ok) throw new Error("Repozitorijum nije pronađen ili token nema read-only pristup sadržaju.");
    return true;
  }
  if (!r.ok) throw new Error(`GitHub je vratio grešku (${r.status}). Proveri token.`);
  return true;
}

export function loadTexts(day) {
  const o = owner.get();
  if (!o) return Promise.resolve(null);
  if (!tcache[day]) {
    tcache[day] = fetch(`${API}/repos/${o.repo}/contents/texts/${day}.json?ref=texts`, {
      headers: hdr(o.token, true),
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return tcache[day];
}
