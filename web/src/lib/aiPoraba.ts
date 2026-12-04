// Poraba AI / API (standard »AI / API klici«): skupni tipi in oblikovanje za brskalnik in strežnik.
// Podatki so v FIN:OS (fos_ai_*, migracija FinOS 037_ai_poraba.sql), skupni vsem aplikacijam.

export const AI_APLIKACIJA = "rbo";

/** Stanje kredita ponudnika (fos_ai_stanje). Ostanek je ocena: krediti minus zabeležena poraba vseh aplikacij. */
export type AiStanje = {
  ponudnik: string;
  ime: string;
  konzola_url: string | null;
  tecaj_usd_eur: number;
  kredit_usd: number;
  kredit_od: string | null;
  kredit_do: string | null;
  porabljeno_usd: number;
  ostanek_usd: number;
  aplikacija_30d_usd: number;
  aplikacija_30d_klici: number;
  zadnji_uspeh: string | null;
  zadnja_napaka_kredita: string | null;
};

/** Poraba enega klica (prikaz po končani funkciji). */
export type AiPorabaKlica = { tokeni: number; cena_usd: number; cena_eur: number; model: string };

export type AiZapis = {
  id: number;
  cas: string;
  funkcija: string;
  model: string | null;
  uspeh: boolean;
  vhodni_tokeni: number | null;
  izhodni_tokeni: number | null;
  cena_usd: number;
  trajanje_ms: number | null;
  napaka: string | null;
  email: string | null;
};

export type AiSemafor = "ok" | "nizko" | "porabljeno" | "ni";

/**
 * ni = API je zadnji klic zavrnil zaradi kredita (po zadnjem uspešnem) - edino zanesljivo »ni tokenov«;
 * porabljeno = ocena <= 0 (morda manjka vpis kredita); nizko = ocena pod 10 % kredita.
 */
export function aiSemafor(s: AiStanje): AiSemafor {
  const zavrnjen =
    !!s.zadnja_napaka_kredita && (!s.zadnji_uspeh || new Date(s.zadnja_napaka_kredita) > new Date(s.zadnji_uspeh));
  if (zavrnjen) return "ni";
  if (s.ostanek_usd <= 0) return "porabljeno";
  if (s.kredit_usd > 0 && s.ostanek_usd < s.kredit_usd * 0.1) return "nizko";
  return "ok";
}

const st = (n: number, dec: number) =>
  n.toLocaleString("sl-SI", { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** 12,34 € (pod 1 € na 3 decimalke, da je vidna cena enega klica) */
export const eur = (usd: number, tecaj: number) => {
  const v = usd * tecaj;
  return `${st(v, Math.abs(v) < 1 && v !== 0 ? 3 : 2)} €`;
};
export const usd = (v: number) => `${st(v, Math.abs(v) < 1 && v !== 0 ? 3 : 2)} $`;
export const tokeni = (n: number) => n.toLocaleString("sl-SI");
