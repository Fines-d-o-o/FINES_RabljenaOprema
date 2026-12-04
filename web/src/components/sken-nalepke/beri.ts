import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { jeNapakaKredita } from "@/lib/aiPorabaStreznik";
import type { Polje, RezultatSkena, Vrednost } from "./polja";

// Branje serijske nalepke s Claude (vision) na strežniku. Telefon pošlje samo pomanjšano fotografijo.
// Claude vrne strukturiran odgovor (polja po shemi), nato ga tu preverimo z znanimi pravili Finesovih nalepk
// in z obstoječo opremo v bazi (enako poimenovanje, skupina, ident, dvojnik).

export const MODEL = "claude-opus-5-5";

export type ObstojecaOprema = {
  id_oprema: number;
  oprema_naziv: string;
  koda: string | null;
  serijska_stevilka: string | null;
  skupina_opreme: string | null;
};

// Fines formati: serijska 24.1113.024 (tudi 18.0391.005.1.370) ali F011115330, ident 100-601.3007 / 100-370
const FORMAT_SERIJSKA = /^(?:\d{2}\.\d{4}\.\d{3}(?:\.[\d.]+)?|F\d{9})$/;
const FORMAT_KODA = /^100-\d{3}(?:\.\d+)?$/;

const branoPolje = z.object({
  vrednost: z.string().describe("Vrednost natanko tako, kot je na nalepki; prazno, če je ni."),
  zanesljivo: z.boolean().describe("false, če je kateri znak slabo berljiv, zakrit ali ugibaš."),
});

function shema(skupine: string[]) {
  return z.object({
    je_nalepka: z.boolean().describe("Ali je na sliki tipska / serijska nalepka opreme."),
    opomba: z
      .string()
      .describe("Kratka opomba v slovenščini za uporabnika, npr. »odsev čez serijsko številko«; prazno, če ni težav."),
    proizvajalec: z.string().describe("Proizvajalec z nalepke, npr. FINES, Rational; prazno, če ga ni."),
    naziv: branoPolje.describe("Tip / model proizvoda (Product type, Tip produkta, Model, Typ)."),
    naziv_iz_seznama: z
      .string()
      .describe("Naziv iz seznama obstoječe opreme, ki je ISTI model kot na nalepki (drugače zapisan); prazno, če ga ni."),
    ident: branoPolje.describe("Šifra izdelka (Product code, Šifra izdelka, Koda proizvoda, Art.-Nr.)."),
    serijska: branoPolje.describe("Serijska številka (Serial number, Serijska št., S/N, Fabr.-Nr.)."),
    leto: branoPolje.describe("Leto izdelave kot štiri števke (Production year, Leto izdelave, MFG date, Baujahr)."),
    skupina: (skupine.length ? z.enum(["", ...skupine] as [string, ...string[]]) : z.string()).describe(
      "Skupina opreme iz šifranta, ki najbolj ustreza; prazno, če ni jasno.",
    ),
  });
}

const SISTEM = `Si bralnik tipskih (serijskih) nalepk profesionalne gostinske in pekarske opreme v podjetju FINES d.o.o.
Iz fotografije prepiši podatke za vnos rabljene opreme.

Pravila:
- Vrednosti prepiši natanko, znak za znakom (velike / male črke, pike, vezaji, poševnice). Ničesar ne izmišljuj.
- Če polja na nalepki ni, vrni prazen niz. Če je znak slabo berljiv, napiši najverjetnejšo vrednost in zanesljivo = false.
- Oznake so lahko slovenske, angleške ali nemške; vrednost je desno od oznake ali pod njo.
- Finesove nalepke: serijska je npr. 24.1113.024, 18.0391.005.1.370 ali F011115330; šifra izdelka je npr. 100-370 ali 100-601.3007.
  Ne zamenjaj šifre in serijske.
- Naslov podjetja, spletna stran, napetost, moč, masa, IP zaščita niso nobeno od polj.
- Nalepka je lahko poševna, pod folijo, z odsevom ali umazana: beri previdno.`;

const cisto = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const kljuc = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

type Usage = Anthropic.Beta.BetaUsage;

/** Napaka, ki jo uporabnik vidi kot sporočilo (brez tehničnih podrobnosti); vzrok in poraba gresta v dnevnik. */
export class NapakaSkena extends Error {
  constructor(
    sporocilo: string,
    readonly vzrok?: unknown,
    readonly usage?: Usage | null,
    readonly model?: string,
  ) {
    super(sporocilo);
  }
}

export type BranjeNalepke = { rezultat: RezultatSkena; model: string; usage: Usage };

export async function preberiNalepko(
  slika: { podatki: string; tip: "image/jpeg" | "image/png" | "image/webp" },
  skupine: string[],
  obstojeca: ObstojecaOprema[],
): Promise<BranjeNalepke> {
  if (!process.env.ANTHROPIC_API_KEY) throw new NapakaSkena("Branje nalepk ni nastavljeno (manjka ANTHROPIC_API_KEY).");

  // seznam obstoječih modelov: Claude naziv zapiše enako kot pri obstoječi opremi
  const nazivi = [...new Map(obstojeca.map((o) => [o.oprema_naziv, o])).values()]
    .map((o) => `${o.oprema_naziv}${o.koda ? ` | ${o.koda}` : ""}${o.skupina_opreme ? ` | ${o.skupina_opreme}` : ""}`)
    .sort()
    .join("\n");

  const client = new Anthropic();
  let odgovor;
  try {
    odgovor = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      // branje nalepke ne potrebuje dolgega razmišljanja; nizek effort = hitrejši odgovor na telefonu
      output_config: { effort: "low", format: betaZodOutputFormat(shema(skupine)) },
      // ob zavrnitvi varnostnega filtra API sam ponovi zahtevo na rezervnem modelu
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SISTEM,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                `Skupine opreme (šifrant): ${skupine.join(", ")}\n\n` +
                `Obstoječa oprema v aplikaciji (naziv | ident | skupina):\n${nazivi}`,
            },
            { type: "image", source: { type: "base64", media_type: slika.tip, data: slika.podatki } },
            { type: "text", text: "Preberi to nalepko." },
          ],
        },
      ],
    });
  } catch (err) {
    console.error("[Sken nalepke]", err);
    if (jeNapakaKredita(err)) {
      throw new NapakaSkena("Ni na voljo API tokenov (kredit je porabljen). Obvesti administratorja.", err);
    }
    if (err instanceof Anthropic.AuthenticationError) throw new NapakaSkena("Ključ za branje nalepk ni veljaven.", err);
    if (err instanceof Anthropic.RateLimitError) throw new NapakaSkena("Preveč branj hkrati. Poskusi čez minuto.", err);
    if (err instanceof Anthropic.APIConnectionError) throw new NapakaSkena("Bralnik ni dosegljiv. Poskusi znova.", err);
    if (err instanceof Anthropic.APIError) throw new NapakaSkena("Branje ni uspelo. Poskusi znova.", err);
    throw err;
  }
  console.log("[Sken nalepke]", JSON.stringify({ model: odgovor.model, usage: odgovor.usage, stop: odgovor.stop_reason }));
  const { usage, model } = odgovor;
  if (odgovor.stop_reason === "refusal") {
    throw new NapakaSkena("Slike ni bilo mogoče prebrati. Poskusi z drugo fotografijo.", "refusal", usage, model);
  }
  const b = odgovor.parsed_output;
  if (!b) throw new NapakaSkena("Branje ni uspelo. Poskusi znova.", `stop: ${odgovor.stop_reason}`, usage, model);
  if (!b.je_nalepka) {
    const rezultat = { polja: {}, opomba: cisto(b.opomba) || "Na sliki ni najdena nalepka.", proizvajalec: "", dvojnik: null };
    return { rezultat, model, usage };
  }

  const polja: Partial<Record<Polje, Vrednost>> = {};
  const nastavi = (p: Polje, vrednost: string, preveri: boolean, vir: Vrednost["vir"] = "nalepka") => {
    if (vrednost) polja[p] = { vrednost, preveri, vir };
  };

  let ident = cisto(b.ident.vrednost);
  let serijska = cisto(b.serijska.vrednost);
  // zamenjani šifra in serijska (prepoznavna Finesova formata)
  if (FORMAT_SERIJSKA.test(ident) && FORMAT_KODA.test(serijska)) [ident, serijska] = [serijska, ident];

  // naziv: enak zapis kot pri obstoječi opremi istega modela
  const prebranNaziv = cisto(b.naziv.vrednost).slice(0, 80);
  const izSeznama =
    obstojeca.find((o) => o.oprema_naziv === cisto(b.naziv_iz_seznama)) ??
    (prebranNaziv ? obstojeca.find((o) => kljuc(o.oprema_naziv) === kljuc(prebranNaziv)) : undefined);
  // naziv iz seznama, ki je drugače zapisan kot na nalepki (npr. »FD 68/90« -> »FD-68/90 L«): uporabnik naj preveri
  const zamenjan = !!izSeznama && kljuc(izSeznama.oprema_naziv) !== kljuc(prebranNaziv);
  nastavi("oprema_naziv", izSeznama?.oprema_naziv ?? prebranNaziv, !b.naziv.zanesljivo || zamenjan);

  nastavi("koda", ident, !b.ident.zanesljivo);
  if (!ident && izSeznama) {
    const enak = obstojeca.find((o) => o.oprema_naziv === izSeznama.oprema_naziv && o.koda);
    if (enak?.koda) nastavi("koda", enak.koda, true, "predlog");
  }
  nastavi("serijska_stevilka", serijska, !b.serijska.zanesljivo);

  // leto: s nalepke, sicer iz Finesove serijske (18.0391.005 -> 2018)
  const letos = new Date().getFullYear();
  const leto = Number(cisto(b.leto.vrednost).match(/(?<!\d)(19[5-9]\d|20\d{2})(?!\d)/)?.[1]);
  const izSerijske = serijska.match(/^(\d{2})\.\d{4}\.\d{3}/)?.[1];
  if (leto && leto <= letos) nastavi("leto_proizvodnje", String(leto), !b.leto.zanesljivo);
  else if (izSerijske && 2000 + Number(izSerijske) <= letos) {
    nastavi("leto_proizvodnje", String(2000 + Number(izSerijske)), false, "predlog");
  }

  // skupina: najprej skupina obstoječe opreme istega modela, sicer Claudova izbira iz šifranta
  const skupinaModela = izSeznama
    ? obstojeca.find((o) => o.oprema_naziv === izSeznama.oprema_naziv && o.skupina_opreme)?.skupina_opreme
    : null;
  const skupina = skupinaModela && skupine.includes(skupinaModela) ? skupinaModela : skupine.includes(b.skupina) ? b.skupina : "";
  nastavi("skupina_opreme", skupina, false, "predlog");

  const dvojnik = serijska ? obstojeca.find((o) => o.serijska_stevilka && kljuc(o.serijska_stevilka) === kljuc(serijska)) : undefined;

  const rezultat: RezultatSkena = {
    polja,
    opomba: cisto(b.opomba),
    proizvajalec: cisto(b.proizvajalec),
    dvojnik: dvojnik ? { id: dvojnik.id_oprema, naziv: dvojnik.oprema_naziv } : null,
  };
  return { rezultat, model, usage };
}
