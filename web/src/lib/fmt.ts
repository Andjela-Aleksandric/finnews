import type { Lang, NewsItem } from "./types";

export const PALETTE = ["#C8285A", "#5FE39A", "#F6EDE4", "#FF4D63", "#D9AE5F", "#7A1A33", "#A99C93", "#2E9E5E"];

const SOURCE_TONES = ["#E6DBD1", "#CDC1B7", "#A99C93"];

export function srcColor(name = ""): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return SOURCE_TONES[h % SOURCE_TONES.length];
}

export function num(v: number | null | undefined, d = 2, lang: Lang = "sr"): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "-";
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "de-DE", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(v);
}

export const pct = (v: number | null | undefined, d = 1, lang: Lang = "sr", signed = true): string =>
  v === null || v === undefined || Number.isNaN(v) ? "-" : (signed && v > 0 ? "+" : "") + num(v * 100, d, lang) + "%";

export const eur = (v: number | null | undefined, d = 0, lang: Lang = "sr"): string =>
  v === null || v === undefined ? "-" : lang === "en" ? "€" + num(v, d, lang) : num(v, d, lang) + " €";

export function big(v: number | null | undefined, lang: Lang = "sr"): string {
  if (!v) return "-";
  const u: [number, string][] =
    lang === "en"
      ? [
          [1e12, "T"],
          [1e9, "B"],
          [1e6, "M"],
        ]
      : [
          [1e12, " bil."],
          [1e9, " mlrd."],
          [1e6, " mil."],
        ];
  for (const [d, s] of u) if (v >= d) return num(v / d, 1, lang) + s;
  return num(v, 0, lang);
}

export function timeAgo(iso: string | null | undefined, lang: Lang = "sr"): string {
  if (!iso) return "";
  const dt = new Date(iso);
  const m = (Date.now() - dt.getTime()) / 60000;
  if (m < 60) return lang === "en" ? `${Math.max(1, Math.round(m))} min ago` : `pre ${Math.max(1, Math.round(m))} min`;
  if (m < 60 * 24) return lang === "en" ? `${Math.round(m / 60)} h ago` : `pre ${Math.round(m / 60)} h`;
  const sameYear = dt.getFullYear() === new Date().getFullYear();
  return dt.toLocaleDateString(lang === "en" ? "en-GB" : "sr-Latn-RS", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export const dateLong = (d: Date, lang: Lang = "sr"): string =>
  d.toLocaleDateString(lang === "en" ? "en-GB" : "sr-Latn-RS", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export const cls = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(" ");

export const upDown = (v: number | null | undefined): string =>
  v === null || v === undefined ? "text-cream-400" : v >= 0 ? "text-up" : "text-down";

export function itTitle(it: NewsItem | null | undefined, lang: Lang, orig = false): string {
  if (!it) return "";
  if (orig || it.l === lang) return it.t;
  return (it.tr && it.tr[lang] && it.tr[lang]?.[0]) || it.t;
}

export function itDesc(it: NewsItem | null | undefined, lang: Lang, orig = false): string {
  if (!it) return "";
  if (orig || it.l === lang) return it.d || "";
  return (it.tr && it.tr[lang] && it.tr[lang]?.[1]) || it.d || "";
}

export function itAi(it: NewsItem | null | undefined, lang: Lang, orig = false): string {
  if (!it || !it.b) return "";
  if (orig) return it.b[it.l] || it.b.en || "";
  return it.b[lang] || it.b.en || "";
}

export function itSum(it: NewsItem | null | undefined, lang: Lang, orig = false): string {
  if (!it) return "";
  if (it.b) {
    if (orig) return it.b[it.l] || it.b.en || it.d || "";
    if (it.b[lang]) return it.b[lang] || "";
  }
  if (orig || it.l === lang) return it.d || "";
  return (it.tr && it.tr[lang] && it.tr[lang]?.[1]) || it.d || "";
}
