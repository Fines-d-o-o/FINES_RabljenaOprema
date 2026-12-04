import { MODEL, NapakaSkena, preberiNalepko } from "@/components/sken-nalepke/beri";
import type { NapakaOdgovora, OdgovorSkena } from "@/components/sken-nalepke/polja";
import { jeNapakaKredita, naloziAiStanje, zapisiKlic } from "@/lib/aiPorabaStreznik";
import { naloziSifrante } from "@/lib/sifranti";
import { createClient } from "@/lib/supabase/server";
import { prijavljeni } from "@/lib/vloga";

// Sken serijske nalepke: brskalnik pošlje pomanjšano fotografijo (FormData "slika"), strežnik jo prebere s Claude.
// Vsak klic se zapiše v FIN:OS (fos_ai_poraba): tokeni, cena, uspeh / napaka (standard »AI / API klici«).
// Pot je za prijavo in preverjanjem dostopa (proxy.ts); uporabnik »samo ogled« opreme ne dodaja.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FUNKCIJA = "sken-nalepke";
const NAJVEC_BAJTOV = 4 * 1024 * 1024; // Vercel sprejme do ~4,5 MB; slika iz brskalnika ima ~0,3-0,8 MB
const TIPI = ["image/jpeg", "image/png", "image/webp"] as const;

const napaka = (status: number, telo: NapakaOdgovora) => Response.json(telo, { status });

/** Stanje API kredita (prikaz v okvirju Skeniraj nalepko pred skeniranjem). */
export async function GET() {
  const supabase = await createClient();
  const { stanje } = await naloziAiStanje(supabase);
  return Response.json({ stanje, nastavljeno: !!process.env.ANTHROPIC_API_KEY });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const uporabnik = await prijavljeni(supabase);
  if (!uporabnik.email) return napaka(401, { napaka: "Prijava je potekla. Osveži stran." });
  if (uporabnik.samoOgled) return napaka(403, { napaka: "Samo ogled – nimaš pravic za dodajanje." });

  const fd = await request.formData().catch(() => null);
  const slika = fd?.get("slika");
  if (!(slika instanceof Blob) || !slika.size) return napaka(400, { napaka: "Manjka slika." });
  if (slika.size > NAJVEC_BAJTOV) return napaka(413, { napaka: "Slika je prevelika." });
  const tip = TIPI.find((t) => t === slika.type);
  if (!tip) return napaka(415, { napaka: "Izberi sliko (JPG ali PNG)." });

  const [sifranti, { data: obstojeca }, { stanje: prej }] = await Promise.all([
    naloziSifrante(supabase),
    supabase.from("rbo_oprema").select("id_oprema, oprema_naziv, koda, serijska_stevilka, skupina_opreme").eq("visible", true),
    naloziAiStanje(supabase),
  ]);
  const tecaj = prej?.tecaj_usd_eur ?? 0.86;

  const zacetek = performance.now();
  try {
    const podatki = Buffer.from(await slika.arrayBuffer()).toString("base64");
    const branje = await preberiNalepko({ podatki, tip }, sifranti.skupina, obstojeca ?? []);
    const poraba = await zapisiKlic(
      supabase,
      { funkcija: FUNKCIJA, model: branje.model, uspeh: true, usage: branje.usage, trajanjeMs: performance.now() - zacetek },
      tecaj,
    );
    const { stanje } = await naloziAiStanje(supabase);
    return Response.json({ rezultat: branje.rezultat, poraba, stanje } satisfies OdgovorSkena);
  } catch (err) {
    const vzrok = err instanceof NapakaSkena ? (err.vzrok ?? err) : err;
    const poraba = await zapisiKlic(
      supabase,
      {
        funkcija: FUNKCIJA,
        model: (err instanceof NapakaSkena && err.model) || MODEL,
        uspeh: false,
        usage: err instanceof NapakaSkena ? err.usage : null,
        trajanjeMs: performance.now() - zacetek,
        napaka: vzrok,
      },
      tecaj,
    );
    const { stanje } = await naloziAiStanje(supabase);
    if (err instanceof NapakaSkena) {
      return napaka(502, { napaka: err.message, niKredita: jeNapakaKredita(vzrok), poraba, stanje });
    }
    console.error("[Sken nalepke]", err);
    return napaka(500, { napaka: "Branje ni uspelo. Poskusi znova.", poraba, stanje });
  }
}
