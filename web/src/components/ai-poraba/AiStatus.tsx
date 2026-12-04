import { Sparkles } from "lucide-react";
import { aiSemafor, eur, tokeni, usd, type AiPorabaKlica, type AiStanje } from "@/lib/aiPoraba";

// Standard »AI / API klici«: stanje kredita ob funkciji, ki kliče API, in poraba po končanem klicu.
// Uporabniku razumljivo: krožnica = koliko mesečnega kredita podjetja je porabljenega, ob njej koliko ostane,
// koliko stane en klic in za približno koliko klicev še zadošča.

/** Ocena cene enega klica, dokler ni zabeležene porabe (Opus 5.5, slika nalepke ~1.500 vhodnih + ~500 izhodnih tokenov). */
const OCENA_KLICA_USD = 0.02;

const BARVA = { ok: "#16a34a", nizko: "#d97706", porabljeno: "#dc2626", ni: "#dc2626" } as const;

/** Krožnica porabe AI kredita z razlago (ob gumbu funkcije). `funkcija` / `mnozina` = ime klica v besedilu (»sken« / »skenov«). */
export function AiKreditStanje({ stanje, funkcija = "klic", mnozina = "klicev" }: { stanje: AiStanje | null; funkcija?: string; mnozina?: string }) {
  if (!stanje) return null;
  const semafor = aiSemafor(stanje);
  const kredit = stanje.kredit_usd;
  const porabljenoDelez = kredit > 0 ? Math.min(1, Math.max(0, (kredit - stanje.ostanek_usd) / kredit)) : 1;
  const odstotek = Math.round(porabljenoDelez * 100);
  const enKlicUsd = stanje.aplikacija_30d_klici > 0 ? stanje.aplikacija_30d_usd / stanje.aplikacija_30d_klici : OCENA_KLICA_USD;
  const seKlicev = enKlicUsd > 0 ? Math.floor(Math.max(0, stanje.ostanek_usd) / enKlicUsd) : 0;
  const t = stanje.tecaj_usd_eur;
  const r = 22;
  const obseg = 2 * Math.PI * r;
  const barva = BARVA[semafor];
  const ni = semafor === "ni" || semafor === "porabljeno";

  return (
    <div
      className="flex items-center gap-3 rounded-lg border border-ink-200 bg-white p-2"
      title="AI kredit je mesečni znesek, ki ga podjetje Fines plača za umetno inteligenco (Claude). Iz njega se plača vsako branje nalepke. Prikaz je ocena; točno stanje vidi administrator v Nastavitve → AI poraba."
    >
      <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0 -rotate-90" aria-hidden>
        <circle cx="28" cy="28" r={r} fill="none" stroke="#eeeef0" strokeWidth="6" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={barva}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${obseg * porabljenoDelez} ${obseg}`}
          className="transition-[stroke-dasharray] duration-700"
        />
        <text x="28" y="28" textAnchor="middle" dominantBaseline="central" transform="rotate(90 28 28)" className="fill-ink-900 text-[13px] font-bold">
          {odstotek}%
        </text>
      </svg>
      <span className="flex min-w-0 flex-col gap-0.5 text-xs leading-snug">
        <span className="flex items-center gap-1 font-bold text-ink-900">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-fines-500" aria-hidden />
          AI kredit podjetja: {odstotek} % porabljen
        </span>
        {semafor === "ni" ? (
          <span className="font-semibold text-nok-600">Kredit je porabljen – branje ne deluje. Obvesti administratorja.</span>
        ) : semafor === "porabljeno" ? (
          <span className="font-semibold text-nok-600">Kredit je po oceni porabljen – administrator naj preveri.</span>
        ) : (
          <span className="text-ink-600">
            Ostane še <strong className="text-ink-900">{eur(stanje.ostanek_usd, t)}</strong> od {eur(kredit, t)}
          </span>
        )}
        {!ni && (
          <span className="text-ink-500">
            1 {funkcija} ≈ {eur(enKlicUsd, t)} · zadošča še za ~{tokeni(seKlicev)} {mnozina}
          </span>
        )}
      </span>
    </div>
  );
}

/** Poraba enega klica: »Ta sken je porabil 0,014 € (3.412 tokenov)« */
export function AiPorabaKlicaVrstica({ poraba, funkcija = "klic" }: { poraba: AiPorabaKlica | null | undefined; funkcija?: string }) {
  if (!poraba) return null;
  return (
    <span className="text-xs text-ink-500" title={`Model ${poraba.model}, ${usd(poraba.cena_usd)}`}>
      Ta {funkcija} je porabil {eur(poraba.cena_eur, 1)} ({tokeni(poraba.tokeni)} tokenov)
    </span>
  );
}
