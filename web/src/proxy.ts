import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/config";

// Osveži Supabase sejo na vsaki zahtevi in neprijavljene uporabnike preusmeri na /prijava.
// Prijavljen uporabnik brez aplikacije v FinOS (zaposleni -> Dostopi ali servisni račun; napaka = brez dostopa)
// vidi samo /ni-dostopa, ne glede na vlogo v aplikaciji.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const prijavljen = !!data?.claims;
  const naPrijavi = request.nextUrl.pathname.startsWith("/prijava");
  // povezava »Pozabljeno geslo« (?code=...): odpre se brez prijave, po zamenjavi kode s prijavo - brez preusmeritev
  if (request.nextUrl.pathname.startsWith("/prijava/novo-geslo")) return response;

  if (!prijavljen && !naPrijavi) {
    return NextResponse.redirect(new URL("/prijava", request.url));
  }
  if (prijavljen && naPrijavi) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (prijavljen) {
    const naNiDostopa = request.nextUrl.pathname.startsWith("/ni-dostopa");
    const { data: ima, error } = await supabase.rpc("fos_ima_aplikacijo", { p_koda: "rbo" });
    const dovoljeno = !error && ima === true;
    if (!dovoljeno && !naNiDostopa) {
      if (request.nextUrl.pathname.startsWith("/api/")) {
        return NextResponse.json({ napaka: "Ni dostopa do aplikacije Rabljena oprema." }, { status: 403 });
      }
      const url = new URL("/ni-dostopa", request.url);
      if (error) url.searchParams.set("napaka", error.message);
      return NextResponse.redirect(url);
    }
    if (dovoljeno && naNiDostopa) {
      return NextResponse.redirect(new URL("/", request.url));
    }
  }
  return response;
}

export const config = {
  // api/opomniki: dnevni Vercel Cron brez prijave (zaščiten s CRON_SECRET v sami poti)
  matcher: ["/((?!api/opomniki|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ttf|txt)$).*)"],
};
