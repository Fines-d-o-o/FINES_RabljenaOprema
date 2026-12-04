"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { AlertTriangle, Camera, CheckCircle2, Circle, Images, Loader2, ScanLine, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { pripraviSliko } from "@/lib/pripraviSliko";
import { Kamera, imaKamero } from "./Kamera";
import { AiKreditStanje, AiPorabaKlicaVrstica } from "@/components/ai-poraba/AiStatus";
import type { AiPorabaKlica, AiStanje } from "@/lib/aiPoraba";
import { IMENA_POLJ, POLJA, type NapakaOdgovora, type OdgovorSkena, type Polje, type RezultatSkena, type Vrednost } from "./polja";

// Sken serijske nalepke: fotografija nalepke -> strežnik (Claude) -> vpis v prazna polja obrazca.
// Telefon samo fotografira in pomanjša sliko; branje teče na strežniku. Odstranitev: README.md v tej mapi.

type Vpis = { polje: Polje; v: Vrednost; vpisano: boolean };
type Stanje =
  | { vrsta: "prazno" }
  | { vrsta: "delam"; besedilo: string }
  | { vrsta: "konec"; rezultat: RezultatSkena; vpisi: Vpis[]; poraba: AiPorabaKlica | null }
  | { vrsta: "napaka"; besedilo: string; poraba?: AiPorabaKlica | null };

/** Napaka strežnika z morebitno porabo in novim stanjem kredita */
class NapakaBranja extends Error {
  constructor(readonly odgovor: NapakaOdgovora) {
    super(odgovor.napaka);
  }
}

const NASVETI = [
  "Nalepka naj zapolni večino slike, telefon vzporedno z njo.",
  "Brez odseva: malo nagni telefon ali ugasni luč.",
  "Umazano nalepko prej obriši.",
];

// Osnutek obrazca: če brskalnik stran MED fotografiranjem znova naloži, se vneseni podatki vrnejo.
// Obnovi se samo, če je bilo fotografiranje v teku (ZAJEM), sicer bi stari podatki prišli v novo opremo.
const OSNUTEK = "rbo-dodaj-osnutek";
const ZAJEM = "rbo-dodaj-zajem";
const ZAJEM_VELJA_MS = 10 * 60 * 1000;
const zacniZajem = () => sessionStorage.setItem(ZAJEM, String(Date.now()));
const koncajZajem = () => sessionStorage.removeItem(ZAJEM);
const POLJA_OSNUTKA = [
  "oprema_naziv", "koda", "serijska_stevilka", "skupina_opreme", "leto_proizvodnje", "datum_prejema",
  "kolicina", "em", "lastnistvo", "skladisce", "komentar",
];

type Element = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const jePolje = (el: unknown): el is Element =>
  el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;

/** Vpiše vrednost v polje obrazca, kot bi jo vpisal uporabnik (sproži onChange obrazca). */
function vpisi(polje: Element, vrednost: string) {
  const proto =
    polje instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : polje instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(polje, vrednost);
  polje.dispatchEvent(new Event("input", { bubbles: true }));
  polje.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Rumen okvir okoli polja, ki ga je treba preveriti; izgine, ko uporabnik polje popravi. */
function oznaciZaPregled(el: Element) {
  el.style.outline = "2px solid var(--color-warn-400)";
  el.style.outlineOffset = "1px";
  el.addEventListener("input", () => (el.style.outline = ""), { once: true });
}

async function posljiSliko(slika: Blob, signal: AbortSignal): Promise<OdgovorSkena> {
  const fd = new FormData();
  fd.append("slika", slika, "nalepka.jpg");
  const r = await fetch("/api/sken-nalepke", { method: "POST", body: fd, signal });
  const json = r.headers.get("content-type")?.includes("application/json") ? await r.json() : null;
  if (!json) throw new Error("Prijava je potekla. Osveži stran in se prijavi.");
  if (!r.ok) throw new NapakaBranja({ napaka: "Branje ni uspelo. Poskusi znova.", ...json });
  return json as OdgovorSkena;
}

export function SkenNalepke() {
  const koren = useRef<HTMLDivElement>(null);
  const galerija = useRef<HTMLInputElement>(null);
  const fotoaparat = useRef<HTMLInputElement>(null);
  const [stanje, setStanje] = useState<Stanje>({ vrsta: "prazno" });
  const [predogled, setPredogled] = useState<string | null>(null);
  const [vlecem, setVlecem] = useState(false);
  const [kamera, setKamera] = useState(false);
  const [obnovljeno, setObnovljeno] = useState(false);
  const [aiStanje, setAiStanje] = useState<AiStanje | null>(null);
  const [nastavljeno, setNastavljeno] = useState(true);

  // stanje API kredita (standard »AI / API klici«)
  useEffect(() => {
    fetch("/api/sken-nalepke")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { stanje: AiStanje | null; nastavljeno: boolean } | null) => {
        if (!j) return;
        setAiStanje(j.stanje);
        setNastavljeno(j.nastavljeno);
      })
      .catch(() => {});
  }, []);

  useEffect(() => () => void (predogled && URL.revokeObjectURL(predogled)), [predogled]);

  // Osnutek: obnovi ob nalaganju strani, shranjuje ob vsaki spremembi, pobriše ob shranjevanju opreme
  useEffect(() => {
    const obrazec = koren.current?.closest("form");
    if (!obrazec) return;
    try {
      const zajem = Number(sessionStorage.getItem(ZAJEM) ?? 0);
      koncajZajem();
      // stran ni bila naložena med fotografiranjem: osnutek je od prejšnjega vnosa, ne obnovi ga
      if (!zajem || Date.now() - zajem >= ZAJEM_VELJA_MS) sessionStorage.removeItem(OSNUTEK);
      const shranjen = JSON.parse(sessionStorage.getItem(OSNUTEK) ?? "null") as { cas: number; polja: Record<string, string> } | null;
      if (shranjen && zajem && Date.now() - zajem < ZAJEM_VELJA_MS) {
        let n = 0;
        for (const [ime, vrednost] of Object.entries(shranjen.polja)) {
          const el = obrazec.elements.namedItem(ime);
          if (jePolje(el) && vrednost && el.value !== vrednost) {
            vpisi(el, vrednost);
            n++;
          }
        }
        if (n) requestAnimationFrame(() => setObnovljeno(true)); // po izrisu (vpis v polja je zunanji sistem)
      }
    } catch {
      sessionStorage.removeItem(OSNUTEK);
    }
    const shrani = () => {
      const polja: Record<string, string> = {};
      for (const ime of POLJA_OSNUTKA) {
        const el = obrazec.elements.namedItem(ime);
        if (jePolje(el)) polja[ime] = el.value;
      }
      sessionStorage.setItem(OSNUTEK, JSON.stringify({ cas: Date.now(), polja }));
    };
    const pobrisi = () => sessionStorage.removeItem(OSNUTEK);
    obrazec.addEventListener("input", shrani);
    obrazec.addEventListener("change", shrani);
    obrazec.addEventListener("submit", pobrisi);
    return () => {
      koncajZajem(); // odhod s strani (ne ponovno nalaganje) prekine zajem
      obrazec.removeEventListener("input", shrani);
      obrazec.removeEventListener("change", shrani);
      obrazec.removeEventListener("submit", pobrisi);
    };
  }, []);

  async function obdelaj(vhod: Blob | undefined, izKamere = false) {
    if (!vhod || stanje.vrsta === "delam") return;
    setKamera(false);
    if (!vhod.type.startsWith("image/")) {
      setStanje({ vrsta: "napaka", besedilo: "Izberi sliko (JPG ali PNG)." });
      return;
    }
    setStanje({ vrsta: "delam", besedilo: "Pripravljam sliko ..." });
    const ustavi = new AbortController();
    const casovnik = setTimeout(() => ustavi.abort(), 90_000);
    try {
      // posnetek kamere v strani je že pomanjšan
      const slika = izKamere ? vhod : await pripraviSliko(vhod, 1600, 0.88);
      setPredogled(URL.createObjectURL(slika));
      setStanje({ vrsta: "delam", besedilo: "Berem nalepko ..." });
      const { rezultat, poraba, stanje: novoStanje } = await posljiSliko(slika, ustavi.signal);
      if (novoStanje) setAiStanje(novoStanje);

      // vpiše samo v prazna polja, da ne prepiše tega, kar je uporabnik že vnesel
      const obrazec = koren.current?.closest("form");
      const vpisiPolja: Vpis[] = [];
      for (const polje of POLJA) {
        const v = rezultat.polja[polje];
        const el = obrazec?.elements.namedItem(polje);
        if (!v || !jePolje(el)) continue;
        const prazno = !el.value.trim();
        if (prazno) {
          vpisi(el, v.vrednost);
          if (v.preveri) oznaciZaPregled(el);
        }
        vpisiPolja.push({ polje, v, vpisano: prazno && el.value === v.vrednost });
      }
      setStanje({ vrsta: "konec", rezultat, vpisi: vpisiPolja, poraba });
    } catch (err) {
      if (err instanceof NapakaBranja) {
        if (err.odgovor.stanje) setAiStanje(err.odgovor.stanje);
        setStanje({ vrsta: "napaka", besedilo: err.message, poraba: err.odgovor.poraba });
        return;
      }
      const besedilo =
        err instanceof DOMException && err.name === "AbortError"
          ? "Branje traja predolgo. Preveri povezavo in poskusi znova."
          : err instanceof TypeError
            ? "Ni povezave s strežnikom. Preveri internet in poskusi znova."
            : err instanceof Error
              ? err.message
              : String(err);
      setStanje({ vrsta: "napaka", besedilo });
    } finally {
      clearTimeout(casovnik);
      koncajZajem();
    }
  }

  const odpriKamero = () => {
    zacniZajem();
    if (imaKamero()) setKamera(true);
    else fotoaparat.current?.click();
  };
  const odpriGalerijo = () => {
    zacniZajem();
    galerija.current?.click();
  };
  // kamera v strani ni na voljo (dovoljenje zavrnjeno, ni kamere): fotoaparat telefona
  const kameraNapaka = useCallback(() => {
    setKamera(false);
    fotoaparat.current?.click();
  }, []);

  function spusti(e: DragEvent) {
    e.preventDefault();
    setVlecem(false);
    obdelaj(e.dataTransfer.files[0]);
  }

  const delam = stanje.vrsta === "delam";
  const barve = vlecem
    ? "border-fines-500 bg-fines-50"
    : delam
      ? "border-sync-500 bg-sync-50"
      : stanje.vrsta === "konec"
        ? "border-ok-500 bg-ok-50"
        : stanje.vrsta === "napaka"
          ? "border-nok-500 bg-nok-50"
          : "border-dashed border-ink-300 bg-ink-50";
  const Ikona = delam ? Loader2 : stanje.vrsta === "konec" ? CheckCircle2 : stanje.vrsta === "napaka" ? XCircle : Circle;
  const barvaIkone = delam
    ? "animate-spin text-sync-500"
    : stanje.vrsta === "konec"
      ? "text-ok-500"
      : stanje.vrsta === "napaka"
        ? "text-nok-500"
        : "text-ink-400";

  const steviloVpisanih = stanje.vrsta === "konec" ? stanje.vpisi.filter((v) => v.vpisano).length : 0;
  const status =
    stanje.vrsta === "prazno"
      ? "Fotografiraj nalepko ali povleci sliko sem"
      : stanje.vrsta === "konec"
        ? steviloVpisanih
          ? `Vpisano: ${steviloVpisanih} ${steviloVpisanih === 1 ? "podatek" : steviloVpisanih === 2 ? "podatka" : steviloVpisanih < 5 ? "podatki" : "podatkov"}`
          : "Ni novih podatkov za vpis"
        : stanje.besedilo;

  return (
    <div
      ref={koren}
      onDragOver={(e) => {
        e.preventDefault();
        setVlecem(true);
      }}
      onDragLeave={() => setVlecem(false)}
      onDrop={spusti}
      className={`relative flex w-full shrink-0 flex-col gap-2 rounded-lg border-2 p-3 transition-colors lg:w-72 ${barve}`}
    >
      <Ikona className={`absolute right-2 top-2 h-5 w-5 ${barvaIkone}`} aria-hidden />
      <span className="flex items-center gap-3 pr-6">
        <ScanLine className="h-8 w-8 shrink-0 text-fines-500" aria-hidden />
        <span className="flex flex-col">
          <span className="text-sm font-bold text-ink-900">Skeniraj nalepko</span>
          <span role="status" className="text-xs text-ink-600">
            {status}
          </span>
        </span>
      </span>

      {nastavljeno ? (
        <AiKreditStanje stanje={aiStanje} funkcija="sken" mnozina="skenov" />
      ) : (
        <span className="text-xs font-semibold text-nok-600">Branje nalepk ni nastavljeno (API ključ).</span>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button hint="Odpri kamero in fotografiraj nalepko" icon={Camera} disabled={delam} onClick={odpriKamero}>
          Kamera
        </Button>
        <Button hint="Izberi obstoječo sliko nalepke" variant="neutral" icon={Images} disabled={delam} onClick={odpriGalerijo}>
          Galerija
        </Button>
      </div>
      <input
        ref={galerija}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          obdelaj(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {/* rezerva, če kamera v strani ni na voljo: fotoaparat telefona */}
      <input
        ref={fotoaparat}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          obdelaj(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {obnovljeno && stanje.vrsta === "prazno" && (
        <p className="rounded-md bg-sync-50 p-2 text-xs text-sync-600">Obnovljeni so podatki, vneseni pred ponovnim nalaganjem strani.</p>
      )}
      {stanje.vrsta === "napaka" && <AiPorabaKlicaVrstica poraba={stanje.poraba} funkcija="sken" />}
      {(stanje.vrsta === "prazno" || stanje.vrsta === "napaka") && (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-600">
          {NASVETI.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {predogled && (
        // eslint-disable-next-line @next/next/no-img-element -- lokalni predogled slike
        <img src={predogled} alt="Slika nalepke" className="max-h-32 w-full rounded-md bg-white object-contain" />
      )}

      {stanje.vrsta === "konec" && (
        <div className="flex flex-col gap-1 border-t border-ink-200 pt-2 text-xs">
          {stanje.rezultat.dvojnik && (
            <a
              href={`/oprema/${stanje.rezultat.dvojnik.id}`}
              target="_blank"
              rel="noreferrer"
              title="Odpri obstoječo opremo v novem zavihku"
              className="mb-1 flex items-start gap-1.5 rounded-md bg-nok-50 p-2 font-semibold text-nok-600 underline-offset-2 hover:underline"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              Oprema s to serijsko številko je že vnesena: {stanje.rezultat.dvojnik.naziv} →
            </a>
          )}
          {stanje.vpisi.map(({ polje, v, vpisano }) => (
            <span
              key={polje}
              className={vpisano ? (v.preveri ? "text-warn-700" : "text-ok-600") : "text-ink-500"}
              title={vpisano ? undefined : "Polje je že izpolnjeno, zato ni prepisano"}
            >
              {vpisano ? (v.preveri ? "⚠" : "✓") : "–"} {IMENA_POLJ[polje]}: <strong>{v.vrednost}</strong>
              {vpisano && v.preveri && " (preveri)"}
              {vpisano && !v.preveri && v.vir === "predlog" && " (predlog)"}
              {!vpisano && " (že izpolnjeno)"}
            </span>
          ))}
          {stanje.rezultat.proizvajalec && <span className="text-ink-500">Proizvajalec: {stanje.rezultat.proizvajalec}</span>}
          {stanje.rezultat.opomba && <p className="mt-1 rounded-md bg-warn-50 p-2 text-warn-700">{stanje.rezultat.opomba}</p>}
          <AiPorabaKlicaVrstica poraba={stanje.poraba} funkcija="sken" />
          {!stanje.vpisi.length && (
            <ul className="mt-1 list-disc space-y-0.5 rounded-md bg-warn-50 p-2 pl-6 text-ink-600">
              {NASVETI.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Kamera
        open={kamera}
        onClose={() => {
          setKamera(false);
          koncajZajem();
        }} onPosnetek={(b) => obdelaj(b, true)} onNapaka={kameraNapaka} />
    </div>
  );
}
