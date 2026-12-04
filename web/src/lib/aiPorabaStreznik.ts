import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_APLIKACIJA, type AiPorabaKlica, type AiStanje, type AiZapis } from "./aiPoraba";

// Poraba AI / API na strežniku: cena klica, zapis v FIN:OS (fos_ai_zapisi), stanje kredita, dnevnik.
// Zapis je »best-effort«: če migracije FinOS 037 še ni, funkcija aplikacije vseeno dela.

// Cenik USD na 1M tokenov (vhod / izhod po tabeli modelov Claude API, 2026-11). Cene cache in starejših
// (rezervnih) modelov so ocena - preveri na platform.claude.com/docs/en/about-claude/pricing. Nov model -> dodaj vrstico.
type Cena = { vhod: number; izhod: number; cacheBranje: number; cacheZapis: number };
const CENIK: Record<string, Cena> = {
  "claude-opus-5-5": { vhod: 4, izhod: 20, cacheBranje: 0.2, cacheZapis: 5 },
  "claude-opus-5": { vhod: 5, izhod: 25, cacheBranje: 0.5, cacheZapis: 6.25 },
  "claude-opus-4-8": { vhod: 5, izhod: 25, cacheBranje: 0.5, cacheZapis: 6.25 },
  "claude-sonnet-5-5": { vhod: 2, izhod: 10, cacheBranje: 0.1, cacheZapis: 2.5 },
  "claude-sonnet-5": { vhod: 2, izhod: 10, cacheBranje: 0.2, cacheZapis: 2.5 },
  "claude-haiku-5-5": { vhod: 0.1, izhod: 0.5, cacheBranje: 0.01, cacheZapis: 0.125 },
};
const PRIVZETA_CENA = CENIK["claude-opus-5-5"];

type Poraba = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  model?: string | null;
};

function cenaDela(p: Poraba, model: string) {
  const c = CENIK[p.model ?? model] ?? PRIVZETA_CENA;
  return (
    ((p.input_tokens ?? 0) * c.vhod +
      (p.output_tokens ?? 0) * c.izhod +
      (p.cache_read_input_tokens ?? 0) * c.cacheBranje +
      (p.cache_creation_input_tokens ?? 0) * c.cacheZapis) /
    1_000_000
  );
}

/** Cena klica v USD. Pri rezervnem modelu (fallbacks) je v usage.iterations vsak model posebej. */
export function cenaKlica(usage: Poraba & { iterations?: Poraba[] | null }, model: string): number {
  const deli = (usage.iterations ?? []).filter((i) => typeof i.input_tokens === "number");
  return deli.length ? deli.reduce((s, d) => s + cenaDela(d, model), 0) : cenaDela(usage, model);
}

/**
 * Ali API zavrača klic zaradi kredita / omejitve porabe. Dokumentirano: 402 billing_error, 429 enforced_spend_limit_reached;
 * prazen predplačniški kredit ni natančno dokumentiran (zgodovinsko 400 »credit balance is too low«), zato tudi besedilo.
 */
export function jeNapakaKredita(err: unknown): boolean {
  if (!(err instanceof Anthropic.APIError)) return false;
  const tip = (err as { type?: string | null }).type;
  const besedilo = String(err.message).toLowerCase();
  return (
    err.status === 402 ||
    tip === "billing_error" ||
    besedilo.includes("credit balance") ||
    besedilo.includes("enforced_spend_limit_reached") ||
    besedilo.includes("usage limits")
  );
}

export type ZapisKlica = {
  funkcija: string;
  model: string;
  uspeh: boolean;
  usage?: (Poraba & { iterations?: Poraba[] | null }) | null;
  trajanjeMs: number;
  napaka?: unknown;
};

/** Zapiše klic v fos_ai_poraba in vrne porabo za prikaz uporabniku. */
export async function zapisiKlic(
  supabase: SupabaseClient,
  z: ZapisKlica,
  tecajUsdEur: number,
): Promise<AiPorabaKlica | null> {
  const u = z.usage;
  const cena = u ? cenaKlica(u, z.model) : 0;
  const err = z.napaka;
  const podatki = {
    ponudnik: "anthropic",
    funkcija: z.funkcija,
    model: z.model,
    uspeh: z.uspeh,
    vhodni_tokeni: u ? (u.input_tokens ?? 0) : null,
    izhodni_tokeni: u ? (u.output_tokens ?? 0) : null,
    cache_branje: u?.cache_read_input_tokens ?? null,
    cache_zapis: u?.cache_creation_input_tokens ?? null,
    cena_usd: cena,
    trajanje_ms: Math.round(z.trajanjeMs),
    napaka: err ? (err instanceof Error ? err.message : String(err)) : null,
    napaka_status: err instanceof Anthropic.APIError ? (err.status ?? null) : null,
    napaka_tip: err ? (jeNapakaKredita(err) ? "ni_kredita" : ((err as { type?: string }).type ?? "napaka")) : null,
    podrobnosti: u ?? null,
  };
  const { error } = await supabase.rpc("fos_ai_zapisi", { p_aplikacija: AI_APLIKACIJA, p_podatki: podatki });
  if (error) console.error("[AI poraba] zapis ni uspel:", error.message);
  if (!u) return null;
  return {
    tokeni: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    cena_usd: cena,
    cena_eur: cena * tecajUsdEur,
    model: z.model,
  };
}

const stevilo = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/** Stanje kredita; napaka = besedilo (npr. migracija še ni pognana). */
export async function naloziAiStanje(supabase: SupabaseClient): Promise<{ stanje: AiStanje | null; napaka: string | null }> {
  const { data, error } = await supabase.rpc("fos_ai_stanje", { p_aplikacija: AI_APLIKACIJA, p_ponudnik: "anthropic" });
  if (error || !data) return { stanje: null, napaka: error?.message ?? "Ni podatkov o ponudniku." };
  const d = data as Record<string, unknown>;
  return {
    stanje: {
      ...(d as unknown as AiStanje),
      tecaj_usd_eur: stevilo(d.tecaj_usd_eur),
      kredit_usd: stevilo(d.kredit_usd),
      porabljeno_usd: stevilo(d.porabljeno_usd),
      ostanek_usd: stevilo(d.ostanek_usd),
      aplikacija_30d_usd: stevilo(d.aplikacija_30d_usd),
      aplikacija_30d_klici: stevilo(d.aplikacija_30d_klici),
    },
    napaka: null,
  };
}

export async function naloziAiDnevnik(supabase: SupabaseClient, omejitev = 100): Promise<AiZapis[]> {
  const { data } = await supabase.rpc("fos_ai_dnevnik", { p_aplikacija: AI_APLIKACIJA, p_omejitev: omejitev });
  return ((data ?? []) as AiZapis[]).map((z) => ({ ...z, cena_usd: stevilo(z.cena_usd) }));
}
