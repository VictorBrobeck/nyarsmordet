# Nyårsmordet

Ett genererat mordmysterium för nyårsfesten, spelat i mobilen av 4–16 personer. Regler: `docs/SPEC-v5.md`. Plan: `docs/PLAN.md`. Antaganden: `docs/OPEN-QUESTIONS.md`. Simulering: `docs/SIMULATION.md`.

Fas 1 (denna version): spelmotor, två världar, tester och ett appskal med startsida. Backend och övriga skärmar kommer i fas 2.

## Kom igång

```bash
npm install
npm run dev          # synkar designpaketet och startar Vite
npm test             # hela kravmatrisen (cirka 8 min på 4 kärnor)
npm run typecheck
npm run build        # PWA i dist/, relativ base för GitHub Pages
```

Node 22 eller senare.

## Kommandon

| Kommando | Vad det gör |
|---|---|
| `npm run sync:design` | Kopierar `design/tokens.css` → `src/theme/tokens.css`, `design/fonts/*` → `src/theme/fonts/`, `design/stickers-png/*.png` (SVG som reserv) → `public/stickers/`, `design/stickers-png/extra/*.png` → `public/stickers/extra/` och skriver `src/theme/stickers.manifest.json` (id = filnamn, färg = `--kt-<id>` ur tokens.css, ankare ur stilguidens tabell). Kopierar också MediaPipes wasm (ur `node_modules/@mediapipe/tasks-vision`) och Face Landmarker-modellen (`vendor/mediapipe/face_landmarker.task`) till `public/mediapipe/` för selfiens lokala ansiktsigenkänning (ingen CDN, ingen uppladdning). Kör om när Vizor uppdaterar. Körs automatiskt före `dev`, `build` och `test`. |
| `npm run generate -- --world <sökväg> --players <n> --seed <s> [--lang sv\|en]` | Genererar ett fall och skriver ut roller, alla rader renderade, falska rader och pusselbitar markerade, lösarens resultat och kontrollerna före start. **Visar lösningen** – bara för utvecklare och världsskrivare. Exempel: `npm run generate -- --world src/worlds/silvervik.json --players 14 --seed 7 --lang en` |
| `npm run validate:world -- <sökväg>` | Validerar en världsfil mot `docs/world/world.schema.json` (strikt ajv) och motorns krav: id-referenser, symmetriska dörrar, ankarfönster (`^anchor:([a-z0-9_-]+?)([+-]\d+)?$`), platshållare i mallar, exakt ett prop-kännetecken per karaktär, antal olika prop-stickers (sänker max antal spelare) och stickers som saknas i `public/stickers/` (varning). Exempel: `npm run validate:world -- docs/world/world.json` |
| `npm run e2e` | Playwright: ett helt spel med fyra flikar över `LocalTransport` (`?transport=local`) och Chromiums låtsaskamera, med skärmdumpar i `test-results/screens/`. Saknas Playwrights Chromium: `npx playwright install chromium`, eller peka `PW_CHROMIUM` på en lokal Chromium. |
| `npm run simulate [-- --cases 40 --plays 5]` | Spelar tusentals simulerade spel per värld och spelarantal och skriver `docs/SIMULATION.md` med rekommenderat `maxRounds`. |

## Världar

- `src/worlds/silvervik.json` – Lekas Villa Silvervik 1936 (kopia av `docs/world/world.json`). **Standardvärld i appen** (`src/worlds/index.ts`).
- `src/worlds/placeholder.json` – Ekholmens herrgård 1934, egen platshållarvärld för tester.

Alla tester körs mot båda. Generatorn är världsoberoende: en ny värld som klarar `validate:world` fungerar direkt.

Hård regel: i ett spel har alla karaktärer olika prop-sticker (Victors 16 fysiska props).

## Kontroller före start

Generatorn slumpar om tills alla håller. Testerna kontrollerar dem igen för 300 seeds × 4–16 spelare × båda världarna.

| Krav | Var |
|---|---|
| Exakt 10 iakttagelser per spelare | `checks.ts`, `tests/matrix.ts` |
| Olika prop-sticker för alla i spelet | `generator.ts` (`pickCast`) |
| Medhjälpare bara från 9 spelare | `DEFAULT_CONFIG.accompliceMinPlayers` |
| Varje falsk rad motsägs av ≥ 2 sanna rader hos olika oskyldiga | `contradictions()` |
| Varje avgörande pusselbit (senast sedd, ljud, hittad död, mördaren nära mordrummet, vapnet saknas) hos 2–3 spelare | `clueHolders()` |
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
src/net/      GameTransport + LocalTransport (minne/BroadcastChannel)
src/theme/    tokens (synkade), lokala typsnitt, klistermärken
src/i18n/     UI-texter sv/en
src/app/      appskalet
src/worlds/   världsfiler
scripts/      sync, generate, validate-world, simulate
supabase/     migrationer (skrivna, inte körda)
tests/        Vitest
```

## Grenar

Arbete sker på `dev`. `main` publiceras på GitHub Pages via `.github/workflows/pages.yml`. Inga hemligheter i repot; Supabase-nycklar kommer som miljövariabler i fas 2.

## Selfien

Kameran visar en huvudram där rollens kännetecken redan sitter (`src/app/game/sticker-anchors.ts`, tabellen `stickerAnchors` per märke, som Vizor kan finjustera). Efter bilden körs MediaPipe Face Landmarker en gång lokalt i webbläsaren (lazy chunk, förladdas medan kameran startar); märket glider till ansiktet om igenkänningen hinner på 1,5 s och flytten är högst 25 % av ramens bredd, annars ligger det kvar på ankaret. Karikatyren (`caricature.ts`) görs av samma landmärken utan nätanrop; utan ansikte blir det bara 30-talsfiltret. `npm run e2e` tar skärmdumpar med en låtsaskamera och en ansiktsbild i `test-results/selfie-ram/`.
