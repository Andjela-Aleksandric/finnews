import type { Lang } from "./types";

export const SECTIONS: Record<string, string[]> = {
  fin: ["Vesti", "Centralne banke i makro", "Analize i blogovi", "Srbija i region"],
  comp: ["Kompanije"],
  srb: ["Srbija", "Srbija i region"],
  svet: ["Svet"],
};

export const PERIODS = [1, 7, 30, 60, 90, 180] as const;

export const periodOpts = (t: (k: string) => string): [number, string][] => PERIODS.map((p) => [p, t("d" + p)]);

export function themeTrend(cnt: number, prev: number, lang: Lang): { txt: string; up: boolean } {
  if (!prev) return { txt: lang === "en" ? "new" : "novo", up: true };
  const ch = cnt / prev - 1;
  return { txt: `${ch >= 0 ? "▲" : "▼"}${Math.abs(Math.round(ch * 100))}%`, up: ch >= 0 };
}
