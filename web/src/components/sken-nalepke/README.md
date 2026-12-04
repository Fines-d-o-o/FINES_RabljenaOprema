# Sken serijske nalepke

Okno »Skeniraj nalepko« desno v razdelku Osnovni podatki pri dodajanju nove opreme (`/dodaj`).

## Kako deluje
1. **Kamera v strani** (`Kamera.tsx`, `getUserMedia`, zadnja kamera, vodilni okvir, lučka, če jo telefon podpira). Telefon ne odpre ločene aplikacije za kamero, zato brskalnik ne gre v ozadje in ga sistem ne zapre. Posnetek se takoj pomanjša na 1600 px. Če kamere v strani ni mogoče odpreti (zavrnjeno dovoljenje), okno ponudi »Uporabi fotoaparat telefona« (`<input capture>`). Gumb »Galerija« izbere obstoječo sliko; na računalniku lahko sliko povlečeš v okvir.
2. Slika gre na `POST /api/sken-nalepke` (za prijavo, brez vloge »samo ogled«; največ 4 MB).
3. Strežnik (`beri.ts`) jo pošlje **Claude Opus 5.5** (vision, strukturiran izhod po shemi, `effort: low`, rezervni model ob zavrnitvi `fallbacks: "default"`). Claude dobi tudi šifrant skupin in seznam obstoječe opreme (naziv | ident | skupina), da naziv zapiše enako kot pri obstoječi opremi.
4. Preverjanje po branju (`beri.ts`): zamenjana šifra / serijska (Finesova formata), leto iz Finesove serijske (18.0391… -> 2018), skupina in ident iz obstoječe opreme istega modela, **dvojnik** (ista serijska že v aplikaciji -> rdeče opozorilo s povezavo).
5. Vrednosti se vpišejo samo v **prazna** polja (Naziv, Ident, Serijska, Skupina, Leto). Slabo berljiva polja dobijo rumen okvir (»preveri«), ki izgine ob popravku.
6. **Osnutek obrazca** v `sessionStorage`: shranjuje se sproti, obnovi pa samo, če se je stran znova naložila MED fotografiranjem (oznaka zajema, največ 10 min) - tako stari podatki ne pridejo v novo opremo. Pobriše se ob shranjevanju.

Telefon ne izvaja nobenega modela (prej PaddleOCR v brskalniku, ~31 MB, je na telefonih zrušil stran).

## Poraba API (standard »AI / API klici«)
- Vsak klic (tudi neuspešen) se zapiše v FIN:OS `fos_ai_poraba` (migracija FinOS `037_ai_poraba.sql`) prek `src/lib/aiPorabaStreznik.ts`: tokeni, cena v USD, trajanje, uporabnik, napaka.
- Okvir pokaže ocenjeni ostanek kredita (`GET /api/sken-nalepke`), po branju porabo klica; ob praznem kreditu »Ni na voljo API tokenov«.
- Nastavitve -> »AI poraba«: stanje in zadnji klici (`src/components/ai-poraba/`). Te datoteke ostanejo tudi ob odstranitvi skena, če aplikacija ima druge AI klice.

## Nastavitve
- `ANTHROPIC_API_KEY` (samo strežnik): v `.env.local` in na Vercelu (Project -> Settings -> Environment Variables). Brez ključa sken vrne »Branje nalepk ni nastavljeno«.
- Strošek: ~0,04 € na sken (Opus 5.5). Poraba tokenov je v Vercel logu (`[Sken nalepke]`).
- Anthropicu (Claude API) se pošljeta slika nalepke in seznam obstoječe opreme (naziv | ident | skupina). Slika se v aplikaciji ne shrani.

## Datoteke
- `src/components/sken-nalepke/`: `SkenNalepke.tsx` (okvir, vpis, osnutek), `Kamera.tsx`, `beri.ts` (Claude + preverjanje, samo strežnik), `polja.ts` (skupni tipi), ta README
- `src/app/api/sken-nalepke/route.ts`
- `src/app/oprema/OpremaObrazec.tsx`: uvoz in `{novo && <SkenNalepke />}` z ovojnim `<div>` v razdelku Osnovni podatki
- `package.json`: `@anthropic-ai/sdk`, `zod`

## Odstranitev
1. Izbriši `src/components/sken-nalepke/` in `src/app/api/sken-nalepke/`.
2. V `src/app/oprema/OpremaObrazec.tsx` odstrani uvoz `SkenNalepke`, vrstico `{novo && <SkenNalepke />}` in ovojni `<div className={novo ? ...}>` okoli polj Osnovnih podatkov.
3. `npm uninstall @anthropic-ai/sdk zod` (če ju ne uporablja nič drugega), odstrani `ANTHROPIC_API_KEY`.
4. V `src/lib/verzije.ts` dodaj verzijo z opombo o odstranitvi.

Baza se ne spreminja.
