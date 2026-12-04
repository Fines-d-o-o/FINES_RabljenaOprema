import type { AiPorabaKlica, AiStanje } from "@/lib/aiPoraba";

// Skupni tipi skena nalepke (brskalnik in strežnik).

export type Polje = "oprema_naziv" | "koda" | "serijska_stevilka" | "leto_proizvodnje" | "skupina_opreme";

export const POLJA: Polje[] = ["oprema_naziv", "koda", "serijska_stevilka", "skupina_opreme", "leto_proizvodnje"];

export const IMENA_POLJ: Record<Polje, string> = {
  oprema_naziv: "Naziv opreme",
  koda: "Ident (koda)",
  serijska_stevilka: "Serijska številka",
  leto_proizvodnje: "Leto proizvodnje",
  skupina_opreme: "Skupina opreme",
};

/** Prebrana / predlagana vrednost polja. preveri = vrednost ni zanesljiva (slabo berljiva ali le predlog). */
export type Vrednost = { vrednost: string; preveri: boolean; vir: "nalepka" | "predlog" };

/** Prebrani podatki nalepke */
export type RezultatSkena = {
  polja: Partial<Record<Polje, Vrednost>>;
  /** Kratka opomba bralnika (npr. »nalepka delno zakrita«) */
  opomba: string;
  /** Proizvajalec z nalepke (samo za prikaz) */
  proizvajalec: string;
  /** Oprema z isto serijsko številko je že v aplikaciji */
  dvojnik: { id: number; naziv: string } | null;
};

/** Odgovor POST /api/sken-nalepke: rezultat, poraba tega klica in novo stanje kredita */
export type OdgovorSkena = { rezultat: RezultatSkena; poraba: AiPorabaKlica | null; stanje: AiStanje | null };
/** Napaka POST /api/sken-nalepke (poraba je lahko tudi ob napaki, npr. zavrnjena slika) */
export type NapakaOdgovora = { napaka: string; niKredita?: boolean; poraba?: AiPorabaKlica | null; stanje?: AiStanje | null };
