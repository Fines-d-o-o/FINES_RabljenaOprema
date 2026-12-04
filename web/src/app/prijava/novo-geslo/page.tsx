"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound } from "lucide-react";
import { PrijavaGeslo, PrijavaOkvir } from "@/components/PrijavaOkvir";
import { Button, ErrorText } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { VERZIJE } from "@/lib/verzije";

const NAJMANJ_ZNAKOV = 8;

/**
 * Novo geslo - povezava iz e-maila »Pozabljeno geslo« (PKCE: ?code=...). Brskalniški odjemalec kodo ob zagonu sam zamenja
 * za sejo (deluje samo v brskalniku, kjer je bila povezava zahtevana). proxy.ts to stran spusti z ali brez prijave.
 */
export default function NovoGesloPage() {
  const router = useRouter();
  const [stanje, setStanje] = useState<"preverjam" | "ok" | "napaka">("preverjam");
  const [geslo, setGeslo] = useState("");
  const [ponovi, setPonovi] = useState("");
  const [pokazi, setPokazi] = useState(false);
  const [napaka, setNapaka] = useState<string | null>(null);
  const [delam, setDelam] = useState(false);

  useEffect(() => {
    let zivo = true;
    const sb = createClient();
    // getSession počaka, da odjemalec obdela ?code= iz naslova; če ga ni, kodo zamenjamo sami
    (async () => {
      let { data } = await sb.auth.getSession();
      const koda = new URLSearchParams(location.search).get("code");
      if (!data.session && koda) data = (await sb.auth.exchangeCodeForSession(koda)).data;
      if (!zivo) return;
      setStanje(data.session ? "ok" : "napaka");
      if (data.session) history.replaceState(null, "", "/prijava/novo-geslo");
    })();
    return () => {
      zivo = false;
    };
  }, []);

  async function potrdi(e: FormEvent) {
    e.preventDefault();
    setNapaka(null);
    if (geslo.length < NAJMANJ_ZNAKOV) return setNapaka(`Geslo mora imeti vsaj ${NAJMANJ_ZNAKOV} znakov.`);
    if (geslo !== ponovi) return setNapaka("Gesli se ne ujemata.");
    setDelam(true);
    const { error } = await createClient().auth.updateUser({ password: geslo });
    if (error) {
      setNapaka(error.code === "same_password" ? "Novo geslo mora biti drugačno od starega." : error.code === "weak_password" ? "Geslo je prešibko. Uporabi daljše geslo (vsaj 8 znakov, črke in številke)." : error.message);
      setDelam(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function nazaj() {
    setDelam(true);
    await createClient().auth.signOut();
    router.replace("/prijava");
    router.refresh();
  }

  const verzija = VERZIJE[0].verzija;
  if (stanje === "preverjam")
    return (
      <PrijavaOkvir aplikacija="rbo" verzija={verzija} naslov="Novo geslo">
        <p className="text-center text-sm text-ink-500">Preverjam povezavo ...</p>
      </PrijavaOkvir>
    );
  if (stanje === "napaka")
    return (
      <PrijavaOkvir aplikacija="rbo" verzija={verzija} naslov="Novo geslo">
        <ErrorText>
          Povezava za novo geslo je potekla, je bila že uporabljena ali je odprta v drugem brskalniku, kot je bila zahtevana. Zahtevaj novo povezavo in
          jo odpri v istem brskalniku.
        </ErrorText>
        <Button type="button" variant="neutral" icon={ArrowLeft} hint="Nazaj na prijavno okno" onClick={nazaj} disabled={delam}>
          Nazaj na prijavo
        </Button>
      </PrijavaOkvir>
    );
  return (
    <PrijavaOkvir aplikacija="rbo" verzija={verzija} naslov="Novo geslo" onSubmit={potrdi}>
      <p className="text-sm text-ink-600">Vpiši novo geslo (vsaj {NAJMANJ_ZNAKOV} znakov). Velja za vse Fines aplikacije.</p>
      <PrijavaGeslo oznaka="Novo geslo" autoComplete="new-password" required value={geslo} onChange={(e) => setGeslo(e.target.value)} title="Vpiši novo geslo" pokazi={pokazi} setPokazi={setPokazi} />
      <PrijavaGeslo oznaka="Ponovi geslo" autoComplete="new-password" required value={ponovi} onChange={(e) => setPonovi(e.target.value)} title="Še enkrat vpiši novo geslo" pokazi={pokazi} setPokazi={setPokazi} />
      {napaka && <ErrorText>{napaka}</ErrorText>}
      <Button type="submit" variant="success" size="lg" icon={KeyRound} disabled={delam} hint="Shrani novo geslo in nadaljuj">
        {delam ? "Shranjujem ..." : "Shrani geslo"}
      </Button>
      <Button type="button" variant="neutral" icon={ArrowLeft} hint="Prekliči in se vrni na prijavo" onClick={nazaj} disabled={delam}>
        Prekliči
      </Button>
    </PrijavaOkvir>
  );
}
