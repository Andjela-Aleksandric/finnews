const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const ITERATIONS = 600000;

export const portfolioCloudConfigured = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);

const b64 = (bytes) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const unb64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function derive(password, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, material, 512));
  const key = await crypto.subtle.importKey("raw", raw.slice(0, 32), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const verifierBytes = new Uint8Array(await crypto.subtle.digest("SHA-256", raw.slice(32)));
  const verifier = [...verifierBytes].map((x) => x.toString(16).padStart(2, "0")).join("");
  raw.fill(0);
  return { key, verifier };
}

function makeError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

const PAUSED_MSG =
  "Cloud baza je trenutno nedostupna ili uspavana. Besplatan Supabase projekat se uspavljuje posle 7 dana neaktivnosti - otvori Supabase kontrolnu tablu i pokreni ga ponovo. Tvoji šifrovani podaci nisu obrisani.";

async function api(action, name, extra = {}) {
  if (!portfolioCloudConfigured()) throw makeError("Cloud čuvanje još nije podešeno za ovu aplikaciju.", "unconfigured");
  if (!crypto.subtle) throw makeError("Šifrovano čuvanje zahteva HTTPS vezu.", "https");
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/portfolios`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY },
      cache: "no-store",
      body: JSON.stringify({ action, name, ...extra }),
    });
  } catch {
    throw makeError(PAUSED_MSG, "unavailable");
  }
  let body = {};
  try { body = await r.json(); } catch { /* non-JSON error */ }
  if (!r.ok) {
    if (r.status === 401 || r.status === 404) throw makeError("Naziv ili lozinka nisu ispravni.", "auth");
    if (r.status === 403) throw makeError("Pristup cloud servisu sa ove adrese nije dozvoljen (CORS).", "forbidden");
    if (r.status === 429) throw makeError("Previše pokušaja. Sačekaj malo pa pokušaj ponovo.", "rate_limit");
    if (r.status === 503 || r.status === 540 || r.status === 521 || r.status === 522) throw makeError(PAUSED_MSG, "unavailable");
    throw makeError(body.error || `Cloud servis je vratio grešku (${r.status}).`, "server");
  }
  return body;
}

function checkCredentials(name, password) {
  if (!name || !name.trim()) throw makeError("Unesi naziv portfolija.", "validation");
  if (!password || password.length < 10) throw makeError("Lozinka mora imati najmanje 10 znakova.", "validation");
}

export async function saveCloudPortfolio(name, password, state) {
  checkCredentials(name, password);
  const cleanName = name.trim();
  const record = await api("lookup", cleanName);
  const salt = unb64(record.salt);
  const { key, verifier } = await derive(password, salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify({ ...state, cloudName: cleanName }));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  await api("save", cleanName, { salt: b64(salt), iv: b64(iv), verifier, cipher: b64(cipher), iterations: ITERATIONS });
}

export async function loadCloudPortfolio(name, password) {
  checkCredentials(name, password);
  const cleanName = name.trim();
  const record = await api("lookup", cleanName);
  const salt = unb64(record.salt);
  const { key, verifier } = await derive(password, salt);
  const saved = await api("load", cleanName, { verifier });
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(saved.iv) }, key, unb64(saved.cipher));
    const state = JSON.parse(new TextDecoder().decode(plain));
    if (!state || !Array.isArray(state.txns) || !Array.isArray(state.assets)) throw new Error("Invalid data");
    return state;
  } catch {
    throw makeError("Naziv ili lozinka nisu ispravni, ili je sačuvani portfolio oštećen.", "auth");
  }
}

// Pre svakog čuvanja prethodna verzija ide pod ovim imenom (isti ključ), da bi slučajno prepisivanje moglo da se vrati.
export const backupName = (name) => `${name.trim()} · prethodna verzija`.slice(0, 80);
export const itemCount = (state) => ((state && state.txns) || []).length + ((state && state.assets) || []).length;

// Vraća sačuvani portfolio ako postoji i lozinka odgovara, ili null ako pod tim imenom još ništa ne postoji
// (ako profil postoji pod drugom lozinkom, naredni save poziv ga odbija sa 401).
export async function peekCloudPortfolio(name, password) {
  checkCredentials(name, password);
  try {
    return await loadCloudPortfolio(name.trim(), password);
  } catch (e) {
    if (e && e.code === "auth") return null;
    throw e;
  }
}

export async function backupCloudPortfolio(name, password, previous) {
  if (!previous || !itemCount(previous)) return false;
  try { await saveCloudPortfolio(backupName(name), password, previous); return true; }
  catch { return false; }
}
