"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { odjava } from "@/app/actions";
import { PrijavaOkvir } from "@/components/PrijavaOkvir";
import { Button, ErrorText } from "@/components/ui";
import { VERZIJE } from "@/lib/verzije";

export function NiDostopaOkno({ email, napaka }: { email?: string; napaka?: string }) {
  const [delam, setDelam] = useState(false);
  return (
    <PrijavaOkvir
      aplikacija="rbo"
      verzija={VERZIJE[0].verzija}
      naslov={napaka ? "Dostopa ni mogoče preveriti" : "Ni dostopa do aplikacije"}
      onSubmit={async (e) => {
        e.preventDefault();
        setDelam(true);
        await odjava();
      }}
    >
      {napaka ? (
        <ErrorText>Napaka pri preverjanju dostopa: {napaka}. Osveži stran ali se odjavi.</ErrorText>
      ) : (
        <p className="text-center text-sm text-ink-600">
          Uporabnik <strong className="text-ink-800">{email}</strong> nima dostopa do aplikacije Rabljena oprema. Obrni se na administratorja, da ti dostop vklopi v
          FinOS.
        </p>
      )}
      <Button type="submit" size="lg" icon={LogOut} hint="Odjavi se iz aplikacije" disabled={delam} className="w-full">
        Izhod
      </Button>
    </PrijavaOkvir>
  );
}
