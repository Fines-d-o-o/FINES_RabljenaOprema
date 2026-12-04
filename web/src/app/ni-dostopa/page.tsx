import Image from "next/image";
import { LogOut } from "lucide-react";
import { odjava } from "@/app/actions";
import { Button, ErrorText } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { prijavljeni } from "@/lib/vloga";

// Prijavljen uporabnik brez aplikacije v FinOS (proxy.ts ga preusmeri sem): samo to okno z Izhodom.
export default async function NiDostopaPage({ searchParams }: PageProps<"/ni-dostopa">) {
  const { napaka } = await searchParams;
  const { email } = await prijavljeni(await createClient());
  return (
    <div className="flex min-h-dvh items-center justify-center border-t-4 border-fines-500 px-4 py-10">
      <div className="fp-card w-full max-w-md p-6 sm:p-8">
        <Image src="/fines-logo.png" alt="FINES d.o.o. logotip" width={136} height={36} priority />
        <h1 className="mt-6 text-xl font-bold text-ink-900">{napaka ? "Dostopa ni mogoče preveriti" : "Ni dostopa do aplikacije"}</h1>
        <p className="text-sm text-ink-500">Rabljena oprema</p>
        <div className="mt-6 flex flex-col gap-4">
          {napaka ? (
            <ErrorText>Napaka pri preverjanju dostopa: {String(napaka)}. Osveži stran ali se odjavi.</ErrorText>
          ) : (
            <p className="text-sm text-ink-600">
              Uporabnik <strong className="text-ink-800">{email}</strong> nima dostopa do aplikacije Rabljena oprema. Obrni se na administratorja, da ti dostop
              vklopi v FinOS.
            </p>
          )}
          <form action={odjava}>
            <Button type="submit" size="lg" icon={LogOut} hint="Odjavi se iz aplikacije" className="w-full">
              Izhod
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
