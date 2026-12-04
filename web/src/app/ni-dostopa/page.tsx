import { createClient } from "@/lib/supabase/server";
import { prijavljeni } from "@/lib/vloga";
import { NiDostopaOkno } from "./NiDostopaOkno";

// Prijavljen uporabnik brez aplikacije v FinOS (proxy.ts ga preusmeri sem): samo to okno z Izhodom (skupno prijavno okno).
export default async function NiDostopaPage({ searchParams }: PageProps<"/ni-dostopa">) {
  const { napaka } = await searchParams;
  const { email } = await prijavljeni(await createClient());
  return <NiDostopaOkno email={email ?? undefined} napaka={napaka ? String(napaka) : undefined} />;
}
