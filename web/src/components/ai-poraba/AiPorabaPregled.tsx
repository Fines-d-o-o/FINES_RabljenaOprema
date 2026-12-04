import { ExternalLink } from "lucide-react";
import { ErrorText, Section } from "@/components/ui";
import { prikazDatuma } from "@/lib/datum";
import { aiSemafor, eur, tokeni, usd, type AiStanje, type AiZapis } from "@/lib/aiPoraba";

// Standard »AI / API klici«: razdelek v Nastavitvah aplikacije - stanje kredita in dnevnik klicev.

const FUNKCIJE: Record<string, string> = { "sken-nalepke": "Sken nalepke" };

const casSl = (t: string) =>
  new Date(t).toLocaleString("sl-SI", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

const SEMAFOR = {
  ok: { besedilo: "Na voljo", razred: "bg-ok-50 text-ok-600" },
  nizko: { besedilo: "Skoraj porabljen", razred: "bg-warn-50 text-warn-700" },
  porabljeno: { besedilo: "Po oceni porabljen – preveri v konzoli", razred: "bg-warn-50 text-warn-700" },
  ni: { besedilo: "Ni na voljo tokenov", razred: "bg-nok-50 text-nok-600" },
} as const;

function Podatek({ oznaka, vrednost, opis }: { oznaka: string; vrednost: string; opis?: string }) {
  return (
    <div className="flex flex-col rounded-lg border border-ink-200 bg-white px-3 py-2">
      <span className="text-xs text-ink-500">{oznaka}</span>
      <span className="text-lg font-bold text-ink-900">{vrednost}</span>
      {opis && <span className="text-xs text-ink-500">{opis}</span>}
    </div>
  );
}

export function AiPorabaPregled({
  naslov,
  stanje,
  napaka,
  dnevnik,
  nastavljeno,
}: {
  naslov: string;
  stanje: AiStanje | null;
  napaka: string | null;
  dnevnik: AiZapis[];
  /** API ključ je nastavljen na strežniku */
  nastavljeno: boolean;
}) {
  const t = stanje?.tecaj_usd_eur ?? 0.86;
  const semafor = stanje ? SEMAFOR[aiSemafor(stanje)] : null;

  return (
    <Section
      title={naslov}
      actions={
        stanje?.konzola_url && (
          <a
            href={stanje.konzola_url}
            target="_blank"
            rel="noreferrer"
            title="Odpri točno stanje kredita v konzoli ponudnika"
            className="flex items-center gap-1 text-sm font-semibold text-fines-600 hover:underline"
          >
            Točno stanje <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {!nastavljeno && <ErrorText>API ključ (ANTHROPIC_API_KEY) ni nastavljen na strežniku – AI funkcije ne delujejo.</ErrorText>}
        {napaka && (
          <ErrorText>
            Podatkov o porabi ni ({napaka}). Poženi migracijo FinOS 037_ai_poraba.sql v Supabase SQL Editorju.
          </ErrorText>
        )}
        {stanje && semafor && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`rounded px-2 py-0.5 text-xs font-bold ${semafor.razred}`}>{semafor.besedilo}</span>
              <span className="text-ink-600">
                {stanje.ime}
                {stanje.kredit_do && ` · krediti veljajo do ${prikazDatuma(stanje.kredit_do)}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Podatek
                oznaka="Ostanek (ocena)"
                vrednost={eur(stanje.ostanek_usd, t)}
                opis={usd(stanje.ostanek_usd)}
              />
              <Podatek oznaka="Krediti" vrednost={eur(stanje.kredit_usd, t)} opis={usd(stanje.kredit_usd)} />
              <Podatek
                oznaka="Porabljeno (vse aplikacije)"
                vrednost={eur(stanje.porabljeno_usd, t)}
                opis={stanje.kredit_od ? `od ${prikazDatuma(stanje.kredit_od)}` : undefined}
              />
              <Podatek
                oznaka="Ta aplikacija, 30 dni"
                vrednost={eur(stanje.aplikacija_30d_usd, t)}
                opis={`${stanje.aplikacija_30d_klici} klicev`}
              />
            </div>
            <p className="text-xs text-ink-500">
              Ostanek je ocena: krediti minus poraba, zabeležena v Fines aplikacijah (tečaj 1 $ = {t.toLocaleString("sl-SI")} €).
              Točno stanje je samo v konzoli ponudnika.
            </p>
          </>
        )}

        <h3 className="mt-1 text-sm font-bold text-ink-800">Zadnji klici</h3>
        {dnevnik.length === 0 ? (
          <p className="text-sm text-ink-500">Ni še nobenega klica.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-ink-100">
            {dnevnik.map((z) => (
              <li key={z.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
                <span className="w-36 shrink-0 text-ink-500">{casSl(z.cas)}</span>
                <span className="font-semibold text-ink-800">{FUNKCIJE[z.funkcija] ?? z.funkcija}</span>
                <span className="min-w-0 flex-1 truncate text-ink-500">{z.email}</span>
                <span className="text-ink-600" title={`Vhodni ${tokeni(z.vhodni_tokeni ?? 0)}, izhodni ${tokeni(z.izhodni_tokeni ?? 0)} · ${z.model ?? ""}`}>
                  {tokeni((z.vhodni_tokeni ?? 0) + (z.izhodni_tokeni ?? 0))} tok.
                </span>
                <span className="w-20 text-right font-semibold text-ink-800" title={usd(z.cena_usd)}>
                  {eur(z.cena_usd, t)}
                </span>
                {z.uspeh ? (
                  <span className="font-semibold text-ok-600">OK</span>
                ) : (
                  <span className="w-full font-semibold text-nok-600 sm:w-auto" title={z.napaka ?? ""}>
                    Napaka{z.napaka ? `: ${z.napaka.slice(0, 80)}` : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
