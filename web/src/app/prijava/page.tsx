"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, KeyRound, LogIn, Mail } from "lucide-react";
import { PrijavaGeslo, PrijavaIdentiteta, PrijavaOkvir, PrijavaPolje } from "@/components/PrijavaOkvir";
import { Button, ErrorText, SuccessText } from "@/components/ui";
import { DOVOLJENA_DOMENA } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";
import { VERZIJE } from "@/lib/verzije";

// Uporabniško ime brez @ se pretvori v e-mail (ime -> ime@domena); Supabase za prijavo z geslom zahteva e-mail.
const vEmail = (uporabnik: string) => {
  const u = uporabnik.trim().toLowerCase();
  return u.includes("@") ? u : `${u}@${DOVOLJENA_DOMENA}`;
};

/**
 * Prijava v dveh korakih (skupno prijavno okno Fines aplikacij): 1. uporabniško ime → Naprej (preveri, ali račun obstaja),
 * 2. samo geslo; »Pozabljeno geslo« za vpisanega uporabnika, povezava iz e-maila odpre /prijava/novo-geslo.
 */
export default function PrijavaPage() {
  const router = useRouter();
  const [korak, setKorak] = useState<"ime" | "geslo" | "pozabljeno">("ime");
  const [uporabnik, setUporabnik] = useState("");
  const [geslo, setGeslo] = useState("");
  const [napaka, setNapaka] = useState<string | null>(null);
  const [poslano, setPoslano] = useState(false);
  const [nalaganje, setNalaganje] = useState(false);

  function pojdi(nov: "ime" | "geslo" | "pozabljeno") {
    setKorak(nov);
    setNapaka(null);
    setPoslano(false);
    if (nov === "ime") setGeslo("");
  }

  async function naprej(e: FormEvent) {
    e.preventDefault();
    setNalaganje(true);
    setNapaka(null);
    // FinOS fos_prijava_obstaja vrne samo da / ne; napaka (npr. migracija 038 še ni pognana) = naprej na geslo
    const { data, error } = await createClient().rpc("fos_prijava_obstaja", { p_vnos: vEmail(uporabnik) });
    setNalaganje(false);
    if (!error && data !== true) return setNapaka("Uporabnik s tem imenom ne obstaja. Preveri vpis ali se obrni na administratorja.");
    pojdi("geslo");
  }

  async function prijava(e: FormEvent) {
    e.preventDefault();
    setNalaganje(true);
    setNapaka(null);
    const { error } = await createClient().auth.signInWithPassword({ email: vEmail(uporabnik), password: geslo });
    if (error) {
      setNalaganje(false);
      setNapaka("Napačno geslo.");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function pozabljeno(e: FormEvent) {
    e.preventDefault();
    setNalaganje(true);
    setNapaka(null);
    // povezava se vrne na /prijava/novo-geslo (naslov mora biti v Supabase -> Authentication -> URL Configuration -> Redirect URLs)
    const { error } = await createClient().auth.resetPasswordForEmail(vEmail(uporabnik), { redirectTo: `${location.origin}/prijava/novo-geslo` });
    if (error) setNapaka(error.status === 429 ? "Preveč zahtev. Počakaj nekaj minut in poskusi znova." : error.message);
    else setPoslano(true);
    setNalaganje(false);
  }

  const verzija = VERZIJE[0].verzija;
  const identiteta = <PrijavaIdentiteta vrednost={uporabnik.trim()} onZamenjaj={() => pojdi("ime")} />;

  if (korak === "pozabljeno")
    return (
      <PrijavaOkvir aplikacija="rbo" verzija={verzija} naslov="Pozabljeno geslo" onSubmit={pozabljeno}>
        {identiteta}
        <p className="text-sm text-ink-600">Na e-mail tega uporabnika ti bomo poslali povezavo, s katero nastaviš novo geslo. Odpri jo v tem brskalniku.</p>
        {poslano && <SuccessText>Povezava je poslana. Preveri pošto (tudi neželeno); če e-maila ne dobiš, se obrni na administratorja.</SuccessText>}
        {napaka && <ErrorText>{napaka}</ErrorText>}
        <Button type="submit" variant="sync" size="lg" icon={Mail} disabled={nalaganje} hint="Pošlji e-mail s povezavo za novo geslo">
          {nalaganje ? "Pošiljam ..." : poslano ? "Pošlji znova" : "Pošlji povezavo"}
        </Button>
        <Button type="button" variant="neutral" icon={ArrowLeft} hint="Nazaj na vpis gesla" onClick={() => pojdi("geslo")}>
          Nazaj na prijavo
        </Button>
      </PrijavaOkvir>
    );

  if (korak === "geslo")
    return (
      <PrijavaOkvir aplikacija="rbo" verzija={verzija} naslov="Vpiši geslo" onSubmit={prijava}>
        {identiteta}
        <div className="fp-prijava-korak">
          <PrijavaGeslo oznaka="Geslo" autoComplete="current-password" autoFocus required value={geslo} onChange={(e) => setGeslo(e.target.value)} title="Vpiši geslo" />
        </div>
        {napaka && <ErrorText>{napaka}</ErrorText>}
        <Button type="submit" size="lg" icon={LogIn} disabled={nalaganje} hint="Prijava v aplikacijo Rabljena oprema">
          {nalaganje ? "Prijavljam ..." : "Prijava"}
        </Button>
        <Button type="button" variant="neutral" icon={KeyRound} hint="Pošlji si povezavo za novo geslo" onClick={() => pojdi("pozabljeno")}>
          Pozabljeno geslo
        </Button>
      </PrijavaOkvir>
    );

  return (
    <PrijavaOkvir aplikacija="rbo" verzija={verzija} naslov="Prijava" onSubmit={naprej}>
      <PrijavaPolje
        oznaka="E-mail ali uporabniško ime"
        autoComplete="username"
        autoCapitalize="none"
        autoFocus
        required
        value={uporabnik}
        onChange={(e) => setUporabnik(e.target.value)}
        title={`Vpiši uporabniško ime (ime brez @${DOVOLJENA_DOMENA}) ali e-mail`}
      />
      {napaka && <ErrorText>{napaka}</ErrorText>}
      <Button type="submit" size="lg" icon={ArrowRight} disabled={nalaganje} hint="Naprej na vpis gesla">
        {nalaganje ? "Preverjam ..." : "Naprej"}
      </Button>
    </PrijavaOkvir>
  );
}
