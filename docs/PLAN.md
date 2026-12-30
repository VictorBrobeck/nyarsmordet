# Nyårsmordet – plan för den färdiga appen

Plan för en färdig, polerad app till nyårsfesten 31 december 2026. Spelreglerna står i `docs/SPEC-v5.md` och ändras inte här. Oklarheter och de antaganden som valts finns i `docs/OPEN-QUESTIONS.md`. Visuell stil: `design/stilguide.md` och `design/tokens.css` (Vizors stilpaket).

## 1. Faser

| Fas | Innehåll | Status |
|---|---|---|
| 1 | Plan, spelmotor (generator, lösare, tvingade kort, simulator), två världar, tester, appskal med startsida | Klar på `dev` |
| 2 | Supabase-backend, alla skärmar, selfie med klistermärken, lokal multiplayer för Playwright, GitHub Pages | Klar på `dev` (migreringen ska köras, se `supabase/README.md`) |
| 3 | Röktest i separata browser contexts med skärmdumpar och stilkontroll, stilrättningar, Pages-workflow, CSP, PWA-ikoner, README | Klar på `dev` |
| 4 | Polering: rörelse, tillgänglighet (axe), Lighthouse, Capacitor-paket för iPhone, utskrivbara kort | Efter premiären om tiden tar slut |

## 2. Arkitektur

```
 Värdens mobil                      Supabase                         Spelarnas mobiler
 ┌───────────────────┐  RPC     ┌──────────────────────┐  RLS/RPC  ┌──────────────────┐
 │ React-app          │────────▶│ Postgres + RLS       │◀──────────│ React-app        │
 │ motor (Web Worker) │          │ Realtime (ändringar) │──────────▶│ GameTransport    │
 │ GameTransport      │◀─────────│ selfies (tabell)     │           └──────────────────┘
 └───────────────────┘ Realtime  └──────────────────────┘
```

- **Klient:** Vite + React + TypeScript som PWA (vite-plugin-pwa). Statisk, utan server-only beroenden, så den kan paketeras med Capacitor. `base: '/'` (egen domän newyear.brobeck.it, `public/CNAME`) och `HashRouter` gör att samma bygge fungerar på domänen, lokalt och i Capacitor.
- **Motor (`src/engine/`):** ren TypeScript utan DOM/React, seedad PRNG. Världsoberoende: allt innehåll kommer ur världsfilen. Körs i värdens klient (i en Web Worker i fas 2 så att UI:t inte hackar; ett fall tar normalt 20–200 ms).
- **Nätverk:** allt går via gränssnittet `GameTransport` (`src/net/transport.ts`). Två implementationer:
  - `SupabaseTransport` (klar): alla läsningar och skrivningar via RPC:er `nm_*`; Realtime Broadcast + Presence på kanalen `nm:<KOD>` signalerar bara "ändrat", klienten hämtar sedan via RPC.
  - Val av transport (`src/net/select.ts`): Supabase om `VITE_SUPABASE_URL` och `VITE_SUPABASE_PUBLISHABLE_KEY` finns, annars lokal. `?transport=local` tvingar lokal (tester).
  - `LocalTransport` (klar): minnesbuss för Vitest och `BroadcastChannel` mellan flikar för Playwright och provspel på en dator.
- **Tillstånd i klienten:** serverns tillstånd (spel, spelare, tidslinje) speglas från Realtime och läses aldrig från lokala kopior som sanning. Klientens egna val (vald rad, språk, utkast till tidsfönster) är lokal UI-state. Spelkoden ligger i URL:en (`#/?code=KRAN`), så en delad länk fyller i koden.

### Värden genererar fallet

1. Värden trycker *Starta spelet*. Klienten kör `generateCase(world, {players, seed})` i en Worker. Seeden är slumpad och sparas, så fallet går att återskapa vid felsökning.
2. Klienten bygger per spelare: rollkort, egna 5 rader (7 vid 4 spelare, strukturerade), förberäknade tvingade kort (se 4.4). Lösning, falska markeringar och offrets tidslinje läggs i ett separat paket.
3. `host_seed_case()` laddar upp allt i en transaktion. Därefter släpper klienten fallet ur minnet och behåller bara värdens egen roll, precis som alla andra spelare.
4. Kvarvarande risk: en värd med utvecklarverktyg kan se fallet under de sekunder det genereras. Det är accepterat för ett sällskapsspel och står i OPEN-QUESTIONS. Om det blir viktigt flyttas genereringen till en Supabase Edge Function med samma motor.

## 3. Mappstruktur

```
design/                 Vizors stilpaket (källa, rörs inte av appen)
docs/                   SPEC, PLAN, OPEN-QUESTIONS, SIMULATION, världsformat
public/stickers/        klistermärken (synkas från design/stickers)
scripts/
  sync-design.mjs       tokens, typsnitt, klistermärken + manifest
  generate.ts           npm run generate – skriv ut ett fall
  validate-world.ts     npm run validate:world – validera en världsfil
  simulate.ts           npm run simulate – skriver docs/SIMULATION.md
src/
  engine/               spelmotorn (ren TS)
    core.ts             PRNG, tid, intervall, versalisering
    world.ts            världstyper + index
    world-validate.ts   ajv (strikt) + semantiska kontroller
    sim.ts              kvällen minut för minut
    line-builder.ts     sanna och falska rader ur simuleringen
    lines.ts            tolkning (påståenden) och rendering sv/en
    generator.ts        roller, plan, rader, omslumpning
    solver.ts           lösaren
    checks.ts           kontroller före start
    forced-cards.ts     tvingade kort vid häktning
    playtest.ts         simulerade spelomgångar
  net/transport.ts      GameTransport + LocalTransport
  theme/                tokens.css (synkad), fonts.css, typsnitt, stickers.ts + manifest
  i18n/                 UI-texter sv/en, språkval
  app/                  rutter, skärmar, ui-komponenter
    ui/                 StickerMark, DecoFan, (fas 2) PhaseClock, ChoiceRow, PrimaryBar …
    lobby/ role/ timeline/ window/ vote/ verdict/ reveal/   (fas 2, en mapp per skärm)
  worlds/               silvervik.json (standard), placeholder.json (tester)
supabase/migrations/    SQL (skriven, inte körd)
tests/                  Vitest: kravmatris, världar, tvingade kort, transport
```

## 4. Datamodell

### 4.1 Världen

Följer `docs/world/world.schema.json` (valideras strikt med ajv). Standardvärld: `src/worlds/silvervik.json` (Lekas Villa Silvervik 1936, kopia av `docs/world/world.json`). Platshållarvärlden `src/worlds/placeholder.json` finns för tester. Alla Vitest-kontroller körs mot båda.

Hård regel: alla valda karaktärer i ett spel har olika prop-sticker. Världen måste ha minst lika många olika prop-stickers som max antal spelare; annars sänks max och valideringen varnar.

### 4.2 Fallet (`GeneratedCase`, `src/engine/types.ts`)

| Del | Innehåll | Vem ser det |
|---|---|---|
| `cast[]` | karaktär, roll, klockfel | karaktären: alla. Rollen: bara spelaren själv |
| `observations[]` | 5 rader per spelare (7 vid 4 spelare): mall-id + parametrar (tid som tidsfras + klockslag/ankare, rum, person som namn eller kännetecken, föremål, ljud) | egna rader: ägaren. Lagda rader: alla |
| `meta{}` | per rad: syfte, falsk/sann, vilken pusselbit | ingen före avslöjandet |
| `solution` | mördare, medhjälpare, vapen, mordrum, mordminut, härlett fönster | ingen före avslöjandet |
| `positions{}` | rum per minut per person | används för tvingade kort och avslöjandet |
| `victimTimeline[]` | offrets kväll i segment med sällskap | visas vid avslöjandet |

Rader lagras alltid som strukturerad data. `renderObservation(obs, lang)` skriver texten på läsarens språk, så samma tidslinje visas på svenska för en och engelska för en annan.

### 4.3 Supabase-tabeller

Se `supabase/migrations/20261229120000_init.sql` och `supabase/README.md` (tabellöversikt, ordning, test). Kort: `games`, `players`, `roles`, `case_secrets`, `timeline_lines`, `votes`, `detentions`, `selfies`. RLS är påslaget och tvingat på alla tabeller med en restriktiv deny-all-policy för `anon` och `authenticated`, och klientrollerna har inga tabellrättigheter. All åtkomst går via `security definer`-RPC:er (`set search_path = ''`) som kräver spelarens token eller värdens token; bara sha256-hashen av en token lagras.

### 4.4 Tvingade kort i backend

Frågan är rum + tidsfönster. UI:t låter gruppen välja fönster i steg om 5 minuter inom mordfönstret ±30 min och längd 10–30 min. Värden förberäknar kort för varje (rum, start, längd, gång 1/2) per spelare och laddar upp dem i `roles` (`src/game/queries.ts`) (cirka 10 rum × 25 starter × 5 längder × 2 ≈ 2 500 små poster per spelare, komprimerat några tiotal kB). `ask_detention` hämtar exakt det kortet. Gång 2 är genererad med gång 1:s mall som använd, så en dubbelhäktning aldrig visar samma mall.

## 5. Branch-strategi och driftsättning

- `main`: alltid spelbar. GitHub Pages byggs från `main` med GitHub Actions (`.github/workflows/pages.yml`): `npm ci`, `npm run sync:design`, `npm run typecheck`, `npm test`, `npm run build`, publicera `dist/`. Pull requests mot `main` byggs och testas utan att publiceras.
- `dev`: arbetsgren. Allt utvecklas här i små commits med konventionella meddelanden (`feat:`, `fix:`, `test:`, `docs:`).
- Sammanslagning `dev → main` via pull request när tester, typkontroll och bygge är gröna. Den som pushar och mergar är en människa.
- Supabase-URL och publicerbar nyckel ligger som GitHub Actions-*variabler* (`vars.VITE_SUPABASE_URL`, `vars.VITE_SUPABASE_PUBLISHABLE_KEY`) och läses via `import.meta.env.VITE_*`. Inga nycklar i repot. Nyckeln är offentlig per design; säkerheten ligger i RLS.

## 6. UI/UX per skärm

Gemensamt för alla skärmar (stilguiden):

- **Mobil först, 390 px**, fungerar ned till 320 px och upp till surfplatta. Kvällsläge: bakgrund `--nm-bg`, kort `--nm-surface`, upphöjt `--nm-raised`, text `--nm-text`, dämpad `--nm-text-muted`. Bara tokens, inga hårdkodade färger.
- **Raden "vad du ska göra nu"** överst på varje skärm (`role=status`), t.ex. "Välj en rad om tiden runt fyrverkerierna". Den följer fasen och spelarens roll i fasen (häktad, värd, väntar).
- **Fasnedräkning och totalklocka** i en tunn rad under "nu"-raden: fasens nedräkning stannar på 0:00 och blir dämpad, men inget låses; värden går vidare när gruppen är redo. Totalklockan räknar upp från spelstart. Båda räknas ur serverns tidsstämplar (`phase_ends_at`, `game_started_at`) så att alla mobiler visar samma tid.
- **En primärhandling per vy**, guldfylld (`--nm-accent`, text `--nm-on-accent`), minst 52 px, längst ner, nåbar utan scroll. Sekundärknappar tonade. Guld är enda accenten och bara på klickbart; mässing bara déco-dekor.
- **Valt läge = fyllning**, aldrig bockar. Storlek och position ändras inte vid val. Tryckytor minst 44 × 44 px.
- **Klistermärken:** en spelare visas i listor och på tidslinjen som sitt klistermärke (minst 32 px) med signaturfärgen `--kt-<id>` som liten prick. Märket syns alltid, inte bara färgen. Signaturfärger aldrig på klickbart. `lappar-glans` ritas alltid med sin ljusa kontur (SVG:n används orörd). Listan och färgerna läses ur manifestet från `npm run sync:design`.
- **Inga interna id:n** i UI. Spelkoden är det enda som visas.
- **Språk:** UI-texter i `src/i18n/strings.ts`; svenska och engelska blandas inte i samma vy utom språkvalet *Svenska / English*.
- **Rörelse:** 120–200 ms, studs när ett märke släpps, déco-solfjäder vid avslöjandet. `prefers-reduced-motion` stänger av.

| Skärm | Värd | Spelare | Nu-raden (exempel) |
|---|---|---|---|
| Start/anslutning (klar) | Skapa ett spel | Kod (ifylld från länk), namn, språk, *Gå med* | "Skriv spelkoden och ditt namn." |
| Lobby | Stor spelkod, anslutna med kännetecken och namn, *Starta spelet* (aktiv från 4 spelare; fråga om någon inte valt kännetecken) | Väljer kännetecken (först till kvarn, tagna visar vem), kan byta språk | "Välj ditt kännetecken. Först till kvarn." |
| Roll och selfie | Ser vilka som är klara, inte roller | Rollkort (namn, motiv, kännetecken, hemlighet). Kamera, märkesrad med *Ditt kännetecken* först (rubrik + fyllning), ett tryck lägger märket på ankarpunkten, sedan dra/skala/rotera med två fingrar. *Klar med selfien*; tonad *Hoppa över* om kameran krånglar | "Ta en selfie och sätt på ditt kännetecken." |
| Tidslinje | Samma som spelarna + *Nästa fas* | *Mina iakttagelser* (ark), välj rad (fyllning), *Lägg på tidslinjen*, *Ångra* tills omgången går vidare. Tidslinjen: tid, rum, text, avsändarens klistermärke och namn. Filter på rum och tid. Gruppen drar rader i egen ordning. Häktads rader grånar med ordet *Häktad* | "Välj en rad om tiden runt fyrverkerierna." |
| Tidsfönster | Ser fönstret | Två reglage (från/till) på en tidsaxel med ankare (gongen, tangon, fyrverkerierna, tolvslaget); alla kan justera, senaste vinner | "Sätt gruppens fönster för mordet." |
| Häktning och röstning | Startar och stänger röstning | Omgång 1: personer som lika stora rader. Från omgång 2: tre lika stora val överst – *Häkta någon annan*, *Behåll*, *Döm*. *Rösta* går att ändra tills stängning. Efteråt: "Din röst är inne. Ingen ser vem du röstade på." och antal röster. Frågan till den häktade: rum + fönster; det tvingade kortet visas i samma kortstil för alla | "Rösta om vem som ska häktas." |
| Dom | Startar domröstningen | Samma röstvy. Dom kräver mer än hälften av de icke-häktade; lika eller ingen majoritet = frikänd, spelet fortsätter. Sista omgången kräver dom | "Rösta: ska vi döma någon nu?" |
| Avslöjande | *Spela igen* (tonad) | Utfallet i en mening, mördare och ev. medhjälpare, om gruppens fönster stämde, offrets tidslinje med *Mordet* utmärkt med ord, falska rader markerade med ord, hemligheter och falska spår förklarade | "Fallet är avslöjat." |

Profilen (namn, intro, kännetecken, selfie, hemlig roll) nås i alla vyer via den fasta knappen *Min profil*.

## 7. i18n

- Varje spelare väljer språk; förval är telefonens språk om det är svenska eller engelska, annars svenska. Valet sparas lokalt (`nm.lang`) och i `players.lang`.
- UI-texter: typade ordlistor `STRINGS.sv` / `STRINGS.en`.
- Spelinnehåll: världsfilen har allt på båda språken. Tidslinjerader, rollkort och tvingade kort lagras som strukturerad data (mall-id + parametrar) och renderas på läsarens språk av motorn (`renderObservation`, `renderForcedCard`).
- Renderingsregler (Lekas noteringar): varje rad får versal först om den börjar med en bokstav; rumsnamn får liten första bokstav mitt i meningen; `{object}` alltid i bestämd form.

## 8. Säkerhet

- **Hemligheter per spelare:** roll och egna rader i `roles`, lämnas bara ut till ägaren av `nm_get_role(token)`. Lösning och falska markeringar i `case_secrets`; lämnas ut av `nm_reveal` först i fasen `reveal`.
- **Falska rader ser likadana ut:** tidslinjen innehåller bara strukturerade rader utan metadata. Personer som nämns via kännetecken lagras som kännetecken, inte som karaktärs-id, så klienten kan inte slå upp vem som avses.
- **Anonyma röster:** `votes` lagrar en saltad hash av väljaren (förhindrar dubbelröst) och rösten, aldrig vem i läsbar form; raderna raderas när omgången räknats. Klienten ser bara hur många som röstat.
- **Förfalskning:** spelare kan bara lägga rader ur sin egen lista (`nm_add_line` kopierar från spelarens egen roll), bara rösta som sig själva, och bara värden kan byta fas.
- **Selfies:** komprimerad JPEG (max 512 px, cirka 60 kB) som data-URL i tabellen `selfies` via `nm_upload_selfie`, läsbar för spelare i samma spel via `nm_get_selfies`, raderas av `nm_host_end_game` och `nm_cleanup_expired` (pg_cron varje timme om tillägget finns); spel löper ut efter 12 timmar. Avvikelse mot Storage-bucket: se OPEN-QUESTIONS 31.
- **Inmatning:** namn 1–24 tecken, kod `^[A-Z]{4}$`, språk `sv|en`, valideras både i klient och i SQL.
- **CSP** på Pages via `<meta http-equiv>`: `default-src 'self'`; `connect-src` bara Supabase-projektets domän; inga externa typsnitt eller skript.
- **Inga hemligheter i repot eller loggar.** `.env*` är ignorerade; `npm run generate` skriver ut lösningen och är bara ett utvecklarverktyg.

## 8b. Flermobilspel utan Supabase

`LocalTransport` fungerar bara mellan flikar i samma webbläsare på samma enhet (`BroadcastChannel`). För att flera mobiler ska spela utan Supabase skulle det krävas en annan tillståndsägare:

- **Värdens mobil som server över WebRTC:** värden håller `LocalServer` och spelarna ansluter med datakanaler. Kräver signalering (QR-kod med SDP-erbjudande och svar fram och tillbaka, eller en liten signalserver) och STUN; i samma wifi räcker oftast värdnamn, men iOS Safari och gästnät blockerar ibland.
- **Liten egen server i det lokala nätet** (t.ex. Node med WebSocket på en dator): `LocalServer` körs där oförändrad bakom ett WebSocket-transportlager. Kräver att alla når datorn och att sidan serveras över http i nätet (PWA-kamera kräver då https eller localhost).
- I båda fallen gäller samma säkerhetsmodell (token per spelare, lösningen bara i avslöjandet) eftersom `LocalServer` redan implementerar reglerna.

Inget av detta byggs i fas 2; Supabase är vägen för flera mobiler.

## 9. Spelmotorn i korthet

1. **Plan:** karaktärer (olika prop-sticker), mördare, medhjälpare från 9 spelare, offer, vapen och dess rum, mordrum, mordminut i världens mordfönster, rummet där offret sågs senast och utgångsrummet.
2. **Simulering minut för minut** med fasta åtaganden (hemliga ärenden ur `secret.room/window`, offret, mördaren, vittnen, lockbete, oskyldiga utan alibi) och förbjudna zoner (ingen annan i mordrummet runt mordet, de utan alibi är ensamma). Resten vandrar mellan intilliggande rum med dragning mot salongen.
3. **Rader:** avgörande pusselbitar hos 2–3 spelare var (senast sedd, ljud, hittad död, mördaren ut ur mordrummet, vapnet saknas), lockbete, falska rader (byt person i en sann iakttagelse) med 2–3 motsägande vittnen, startmisstankar, vardagsrader. Nära mordet bara ungefärliga eller relativa tider; 1–2 klockor går fel.
4. **Lösaren** tolkar raderna som påståenden ("X var i rum R under hela intervallet I"), stryker minsta mängd rader som gör resten motsägelsefri och kräver att alla tolkningar ger samma mördare, rum, vapen och fönster.
5. **Kontroller före start** (`checks.ts`), slumpa om tills de håller: se tabellen i `README.md`.
6. **Simulator:** `npm run simulate` → `docs/SIMULATION.md`. Rekommenderat standardvärde `maxRounds = 5` (7 vid 4 spelare).

## 10. Testning

- Vitest (klar): kravmatris 2 världar × 4–16 spelare × 300 seeds, världsvalidering, tvingade kort statistiskt på båda språken, transport.
- Playwright (klar): röktest med värd + 4 spelare i egna browser contexts (390 × 844, mörkt läge) över en in-memory-server i testprocessen (`?transport=bridge`), skärmdumpar av varje skärm i `shots/` och stilguiden som mätbara regler (`e2e/style-audit.ts`); samma spel i flikar över `LocalTransport`; selfiens huvudram; `PW_DIST=1` kör mot produktionsbygget med CSP.
- Kvar (fas 4): skärmdumpar vid 320/768 px, axe-kontroller, `prefers-reduced-motion`, Firefox/Safari.
- Lighthouse på startsidan och tidslinjen; budget enligt mobil-PWA (JS < 150 kB gz för första vyn).
