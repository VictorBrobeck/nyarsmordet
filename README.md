# Nyårsmordet

Ett genererat mordmysterium för nyårsfesten, spelat i mobilen av 4–16 personer. Regler: `docs/SPEC-v5.md`. Plan: `docs/PLAN.md`. Antaganden och beslut: `docs/OPEN-QUESTIONS.md`. Simulering: `docs/SIMULATION.md`. Stil: `design/stilguide.md`.

Appen är en statisk PWA (Vite + React + TypeScript). Värdens mobil genererar fallet; Supabase håller spelet mellan mobilerna. Utan Supabase går allt att spela i flera flikar på en dator.

## Kom igång

Node 22 eller senare.

```bash
npm install
npm run dev          # synkar designpaketet och startar Vite på http://localhost:5173
```

### Två sätt att köra

| Läge | Hur | När |
|---|---|---|
| **Supabase** (flera mobiler) | Lägg `VITE_SUPABASE_URL` och `VITE_SUPABASE_PUBLISHABLE_KEY` i `.env.local` (ignoreras av git). Migreringen och kontrollerna står i `supabase/README.md`. | Festen |
| **Lokalt** (flera flikar, samma webbläsare) | Utan nycklarna, eller med `?transport=local` i adressen: `http://localhost:5173/#/?transport=local`. Öppna en flik per spelare. Tillståndet ligger i `localStorage`, signalerna går över `BroadcastChannel`. | Provspel, utveckling |

Den publicerbara nyckeln är offentlig per design; säkerheten ligger i RLS och RPC:erna. Ingen service-nyckel används någonstans.

## Testa

```bash
npm run typecheck
npm test             # Vitest: hela kravmatrisen, världarna, tvingade kort, transporten (40–60 min på 4 kärnor; kravmatrisen är det tunga)
npm run test:e2e     # Playwright (Chromium); startar Vite själv
npm run build        # PWA i dist/
```

**Playwright** (`e2e/`):

| Test | Vad |
|---|---|
| `smoke.spec.ts` | Röktestet: en värd och 4 spelare, **var och en i en egen browser context** (390 × 844, mörkt läge), går hela spelet: skapa, gå med med kod (en spelare på engelska), roll, selfie (låtsaskamera med ansikte för värden, filval för en spelare, extra klistermärken, en hoppar över), gästgalleriet, rader, ångra, filter, ordning, tidsfönster, häktning med fråga och tvingat kort, nästa omgång, gruppens val (häkta/behåll), omgång 3–5, slutröstningen, avslöjande, avsluta. Kontrollerar också att UI:t aldrig tystar den häktade. Varje skärm sparas i `shots/` och kontrolleras mot stilguiden (`e2e/style-audit.ts`: en primärhandling längst ner, guld bara på klickbart, tryckytor ≥ 44 px, ingen text < 15 px, inga interna id:n, valt = fyllning, klistermärken ≥ 32 px). |
| `flow.spec.ts` | Samma spel i fyra flikar i en context över den riktiga `LocalTransport` (`?transport=local`, BroadcastChannel). Skärmdumpar i `test-results/screens/`. |
| `selfie-ram.spec.ts` | Selfiens huvudram, autojustering med MediaPipe, karikatyr/foto. Skärmdumpar i `test-results/selfie-ram/`. |
| `start.spec.ts` | Startsidan utan horisontell scroll. |

Separata browser contexts delar varken `localStorage` eller `BroadcastChannel`. Röktestet kör därför spelservern (`LocalServer`, samma regler som i appen) i testprocessen och sidorna når den via `?transport=bridge` (`src/net/bridge.ts` ↔ `e2e/bridge-server.ts`, `context.exposeBinding`).

Miljövariabler för Playwright:

- `PW_CHROMIUM=<sökväg>` – en lokal Chromium om Playwrights egen inte går att installera (`npx playwright install chromium` stöds t.ex. inte på macOS 13). Exempel: `PW_CHROMIUM="$HOME/Library/Caches/ms-playwright/chromium-1217/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"`.
- `PW_DIST=1` – kör mot produktionsbygget (`vite preview` av `dist/`, med CSP) i stället för dev-servern. Bygg först: `npm run build && PW_DIST=1 npm run test:e2e`.

## Generera och granska fall

| Kommando | Vad det gör |
|---|---|
| `npm run generate -- --world <sökväg> --players <n> --seed <s> [--lang sv\|en]` | Genererar ett fall och skriver ut roller, alla rader renderade, falska rader och pusselbitar markerade, lösarens resultat och kontrollerna före start. **Visar lösningen** – bara för utvecklare och världsskrivare. Exempel: `npm run generate -- --world src/worlds/silvervik.json --players 14 --seed 7 --lang en` |
| `npm run validate:world -- <sökväg>` | Validerar en världsfil mot `docs/world/world.schema.json` (strikt ajv) och motorns krav: id-referenser, symmetriska dörrar, ankarfönster (`^anchor:([a-z0-9_-]+?)([+-]\d+)?$`), platshållare i mallar, exakt ett prop-kännetecken per karaktär, antal olika prop-stickers (sänker max antal spelare) och stickers som saknas i `public/stickers/` (varning). Exempel: `npm run validate:world -- docs/world/world.json` |
| `npm run simulate [-- --cases 40 --plays 5 --players 4,8,12,16]` | Spelar simulerade spel enligt reglerna (5 omgångar, 5 rader, slutröstning) per värld, nivå och spelarantal och skriver `docs/SIMULATION.md` med lösningsgrad, vinst, lika röster och andelen kompakta fall. |
| `npm run review:metrics` | Mått för Lekas granskning (rumsfördelning, utfyllnad, ensamma pekande rader) per spelarantal. |

## Byta värld

Världarna ligger i `src/worlds/` och registreras i `src/worlds/index.ts`:

- `silvervik.json` – Lekas Villa Silvervik 1936 (kopia av `docs/world/world.json`). **Standardvärld.**
- `placeholder.json` – Ekholmens herrgård 1934, platshållarvärld för tester.

Så här byter du:

1. Skriv världen efter `docs/world/world.schema.json` och kör `npm run validate:world -- <fil>` tills den är grön.
2. Lägg filen i `src/worlds/<namn>.json` och en rad i `WORLD_LOADERS` i `src/worlds/index.ts`.
3. Sätt `DEFAULT_WORLD` till den nya nyckeln. Spelet sparar världens nyckel (`worldId`), så pågående spel fortsätter med sin värld.
4. Kör `npm test`. Kravmatrisen körs mot världarna som testerna i `tests/` laddar; lägg till den nya där om den ska ingå.

Generatorn är världsoberoende: en värld som klarar `validate:world` fungerar direkt. Hård regel: alla karaktärer i ett spel har olika prop-sticker, så världen behöver minst lika många olika prop-stickers som max antal spelare (annars sänks max och valideringen varnar).

## Byta klistermärken

Klistermärkena kommer från Vizors designpaket i `design/` och synkas in; inget är hårdkodat:

1. Lägg PNG-filen (transparent, 512 × 512, gräddvit utstansad kant) i `design/stickers-png/<id>.png`, eller `design/stickers-png/extra/extra-<id>.png` för extra-märken. Filnamnet är id:t.
2. Lägg signaturfärgen som `--kt-<id>` i `design/tokens.css`.
3. Lägg en rad i tabellen i `design/stilguide.md` (svenska, engelska, kategori, ankare och bredd); synken läser etikett, kategori och ankare därifrån. Okända id:n får en gissad kategori och en varning.
4. Kör `npm run sync:design` (körs också automatiskt före `dev`, `build` och `test`). Den kopierar till `public/stickers/` och skriver `src/theme/stickers.manifest.json`.
5. Om märket är ett kännetecken: peka karaktärens prop-kännetecken (`traits[].sticker`) i världsfilen på id:t.
6. Var märket sitter i selfiens huvudram justeras i `src/app/game/sticker-anchors.ts` (tabellen `stickerAnchors`).

`npm run sync:design` kopierar också tokens, typsnitt, MediaPipes wasm (ur `node_modules/@mediapipe/tasks-vision`) och Face Landmarker-modellen (`vendor/mediapipe/face_landmarker.task`) till `public/mediapipe/`.

## Publicera (GitHub Pages)

`.github/workflows/pages.yml` bygger från `main` (`npm ci`, `npm run sync:design`, typkontroll, tester, `npm run build`) och publicerar `dist/`. Pull requests mot `main` byggs och testas men publiceras inte.

En gång i GitHub:

1. *Settings → Pages → Source*: **GitHub Actions**.
2. *Settings → Secrets and variables → Actions → Variables*: lägg till `VITE_SUPABASE_URL` och `VITE_SUPABASE_PUBLISHABLE_KEY`. De läses som `vars.*` i bygget och ligger aldrig i repot. Utan dem byggs appen med lokal transport.

Spelet ligger på **https://newyear.brobeck.it/** (egen domän via `public/CNAME`, som följer med i `dist/`). Bygget har `base: '/'` och `HashRouter`, så `dist/` fungerar från roten: på domänen, lokalt (`vite`, `vite preview`, e2e) och i Capacitor. Under en undermapp (`github.io/<repo>/`) fungerar det inte längre. Inbjudningslänken byggs av aktuell origin: `https://newyear.brobeck.it/#/?code=ABCD`. I Pages-inställningarna: *Custom domain* `newyear.brobeck.it` och *Enforce HTTPS*; i DNS en CNAME-post `newyear` → `<användare>.github.io`. Produktionsbygget får en CSP i `index.html` (bara egna filer, Supabase-projektets domän, wasm för ansiktsigenkänningen; se `vite.config.ts`). PWA-manifestet har ikoner i 192, 512 och maskable 512 plus `apple-touch-icon`; de ritas ur `public/icon.svg` med `npm run icons` och checkas in.

## Kontroller före start

Generatorn slumpar om tills alla håller. Testerna kontrollerar dem igen för 300 seeds × 4–16 spelare × båda världarna.

| Krav | Var |
|---|---|
| Exakt 10 iakttagelser per spelare | `checks.ts`, `tests/matrix.ts` |
| Olika prop-sticker för alla i spelet | `generator.ts` (`pickCast`) |
| Medhjälpare bara från 9 spelare | `DEFAULT_CONFIG.accompliceMinPlayers` |
| Varje falsk rad motsägs av ≥ 2 sanna rader hos olika oskyldiga | `contradictions()` |
| Varje avgörande pusselbit (senast sedd, ljud, hittad död, mördaren nära mordrummet, vapnet saknas) hos exakt 2 spelare (B1) | `clueHolders()` |
| Lösaren hittar rätt mördare, rum, vapen och fönster med alla rader och med valfri spelare häktad | `solveVisible()` |
| Minst 2–3 oskyldiga utan alibi (1 vid 4 spelare) | `innocentsWithoutAlibi()` |
| Minst 3 personer nära mordplatsen vid mordtiden | `nearMurderAtTime()` |
| Nära mordet bara ungefärliga/relativa tider, ingen rad ger exakt mordtid, någon klocka går fel | `tests/matrix.ts` |
| Ingen enskild rad och inget par av rader löser fallet | `tests/matrix.ts` (alla par, 3 seeds per spelarantal) |
| Rimliga felaktiga ordningar pekar mot andra misstänkta | `wrongOrderSuspects()` |
| Startmisstankar 1–2 andra per spelare | `suspicionsFromLines()` |
| Mördarens tvingade kort går inte att skilja från de oskyldigas (mallfördelning, längd, sv och en); ingen upprepad mall vid dubbelhäktning | `tests/forced-cards.test.ts` |

## Struktur

```
src/engine/   spelmotorn (ren TypeScript, seedad PRNG)
src/game/     spelregler för klienten, typer, frågefönster, paket till servern
src/net/      GameTransport: Supabase, LocalTransport (minne/BroadcastChannel), brygga för Playwright
src/theme/    tokens (synkade), lokala typsnitt, klistermärken
src/i18n/     UI-texter sv/en
src/app/      rutter, skärmar (screens/), spelkomponenter (game/), ui/
src/worlds/   världsfiler
scripts/      sync-design, generate, validate-world, simulate, review-metrics, make-icons
supabase/     migrering och RLS-test
tests/        Vitest
e2e/          Playwright
shots/        skärmdumpar från röktestet (390 × 844)
```

## Selfien

Kameran visar en huvudram där rollens kännetecken redan sitter (`src/app/game/sticker-anchors.ts`). Efter bilden körs MediaPipe Face Landmarker en gång lokalt i webbläsaren (lazy chunk, förladdas medan kameran startar); märket glider till ansiktet om igenkänningen hinner på 1,5 s och flytten är högst 25 % av ramens bredd, annars ligger det kvar på ankaret. Karikatyren (`caricature.ts`) görs av samma landmärken utan nätanrop; utan ansikte blir det bara 30-talsfiltret. Går kameran inte att starta finns *Välj en bild* (filval) och *Hoppa över*; gästgalleriet visar då spelarens klistermärke.

## Grenar

Arbete sker på `dev` i små commits. `main` publiceras på GitHub Pages. Sammanslagning `dev → main` via pull request när typkontroll, tester, bygge och e2e är gröna; den som pushar och mergar är en människa. Inga hemligheter i repot.
