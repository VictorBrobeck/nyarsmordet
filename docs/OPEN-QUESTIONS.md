# Öppna frågor och valda antaganden

Allt som är oklart eller ej beslutat i `docs/SPEC-v5.md`, med det antagande appen använder. Inga regler är ändrade; antagandena är konfigurerbara där det går (`EngineConfig` i `src/engine/types.ts`, spelinställningar i `games.config`).

## Beslutat (Leka och Victor, 29 dec 2026)

| # | Beslut | Hur appen följer det |
|---|---|---|
| B1 | **a)** Varje avgörande pusselbit finns hos exakt 2 spelare (inte 3), för alla spelarantal (Victor via Leka 15:07). Hårda kravet: lösbart med alla rader och med valfri enskild häktad. Målet "≥ 80 % med 6 av 10 rader + 2 häktade" är struket; andelen mäts bara och redovisas per spelarantal i `docs/SIMULATION.md` och `docs/review/leka-2026-12-29/BEFORE-AFTER.md`. | Generatorn lägger varje pusselbit hos exakt 2; Vitest kräver de hårda villkoren för alla nivåer. |
| B2 | **b)** Bara 1 oskyldig utan alibi vid 4 spelare är OK. | `noAlibiTarget`. |
| B3 | **c)** Mördaren får aldrig match-kort. Match och tvetydiga kort ser exakt likadana ut i form och ton: samma prefix "{rum}, {fönster}: …", inga särskiljande ord, samma längd (±5 tecken i snitt) på sv och en. | Tvetydiga mallar omskrivna i samma ton och längd som raderna; test i `tests/forced-cards.test.ts`. |
| B4 | **d)** Övriga antaganden godkända. Försvarstal av som standard, men UI:t tystar aldrig den häktade: hen får prata och ljuga fritt, bara raderna grånar. | Inga UI-texter säger att den häktade ska vara tyst. |
| B5 | **A, justerad 15:23)** Namn bara i rader som till synes inte är avgörande, särskilt sociala möten (skålade/pratade/dansade med X) utanför mordets nyckelögonblick. Avgörande rader (rörelse till/från mordrummet, närvaro nära mordrummet i och kring mordfönstret, falska rader som ska sätta dit någon) använder bara signalement, med naturlig motivering (avstånd, mörker, ryggen vänd). Svårighetsprofilen styr hur många namngivna sociala rader som finns. | `namedSocialMax` per nivå; test i `tests/review-leka.test.ts`. |
| B6 | **C)** Svårighetsnivåer Lätt/Medel (medel förvalt) som värden väljer i lobbyn, byggda som en parameterprofil. | `src/engine/difficulty.ts`; ny nivå = en rad i tabellen. |
| B7 | **Punkt 3:** Lösaren (och simuleringen) antar att alla kännetecken – röst, doft, kläder, accessoar – är kända för alla. Appen visar dem i gästgalleriet (*Gäster*) under hela spelet. | `GuestsSheet`. |
| B8 | **Punkt 8: mord exakt kl. 00:00.** Ingen bugg och ingen klampning: mordminuten dras likformigt ur världens mordfönster, och Silverviks fönster är 22:40–00:00 *inklusive* slutminuten. 1 av 81 minuter är 00:00, alltså cirka 1,2 % eller 2 av 160 spel (mätt: 2 av 160). De 5 av 160 i Lekas mätning före rättningarna kom av att tidiga försök gjordes om oftare för sena mord. Vill vi undvika tolvslaget helt räcker det att sätta `murderWindow.to` till 23:59 i världen. | `makePlan` i `src/engine/generator.ts`. |
| B9 | **L4 (omtest 29 dec):** samma rad i omgång 1 och 2 är tillåtet enligt specen och ändras inte. | – |

## Regler och flöde

| # | Fråga | Antagande | Konfigurerbart |
|---|---|---|---|
| 1 | Kan fler än en sitta häktad samtidigt? (spec öppen fråga 2) | Nej, en åt gången. Häktas någon annan kommer den förra tillbaka. | `maxDetained` (fas 2), standard 1 |
| 2 | Försvarstal vid häktning (förslag, ej beslutat) | Av som standard. Värden kan slå på cirka 20 sekunder. | `defenseSeconds`, standard 0 |
| 3 | Gräns för medhjälpare (9, kan justeras till 8) | 9 spelare. | `accompliceMinPlayers` |
| 4 | Lika röster vid häktning | Ingen ny häktas den omgången; den som satt häktad blir kvar. (Specen: "häktas ingen ny person".) | nej (regel) |
| 5 | Lika eller ingen majoritet vid dom | Frikänd, ingen döms, spelet fortsätter. Sista omgången: utan dom vinner mördaren. | nej (regel) |
| 6 | Får den häktade rösta? | Om häktning: ja. Om dom: nej, eftersom "mer än hälften av rösterna från de spelare som inte sitter häktade". | nej |
| 7 | Hur många omgångar? (spec öppen fråga 3) | Standard `maxRounds = 7` enligt `docs/SIMULATION.md` (5 min per omgång ger 7 inom 35 min). Värden kan ändra i lobbyn. Sista omgången kräver dom. | `max_rounds` |
| 8 | Fasernas längd | Lägg rad 60 s, diskutera 180 s, rösta 60 s, häktningsfråga 60 s. Nedräkningen stannar på 0:00 och låser inget; värden går vidare. | per fas |
| 9 | Vem byter fas? | Värden. Spelarna kan inte driva spelet framåt. | nej |
| 10 | "Häkta annan / behålla / döma" – en eller flera omröstningar? | En omröstning med tre lika stora val; för "Häkta annan" och "Döm" väljs också en person. Flest röster bland de tre valen vinner; "Döm" kräver dessutom mer än hälften av de icke-häktade för den valda personen. | nej |
| 11 | Får man lägga samma rad igen? | Ja (specen tillåter det). En rad per spelare och omgång; ångra tills omgången går vidare. | nej |
| 12 | Hur väljs tidsfönstret i häktningsfrågan? | Rum + fönster i steg om 5 min, längd 10–30 min, inom världens mordfönster ±30 min. Korten förberäknas för alla sådana frågor (PLAN 4.4). | stegen |
| 13 | Vem sätter gruppens tidsfönster? | Alla kan justera; senaste ändringen gäller och syns för alla. | nej |
| 14 | Vad står på utskrivbara kort? (spec öppen fråga 4) | Fas 3: namn, kännetecken, motiv och hemlighet, utan iakttagelser (de genereras per spel). | – |

## Generatorn och kontrollerna

| # | Fråga | Antagande |
|---|---|---|
| 15 | "Minst 2–3 oskyldiga utan alibi" vid 4 spelare | Vid 4 spelare finns bara 3 oskyldiga, och minst 2 måste vara vittnen till de avgörande pusselbitarna nära mordet. Därför krävs 1 oskyldig utan alibi vid 4 spelare, 2 vid 5–9 och 3 vid 10–16 (`noAlibiTarget`). |
| 16 | "Löses med 6 slumpade av 10 rader och 2 häktade" | Beslutat (B1): inget mål, bara mätning. Med exakt 2 innehavare per pusselbit försvinner ofta båda när två spelare är häktade och resten slumpar bort sina rader. Andelen redovisas per spelarantal i `docs/SIMULATION.md`. Hårda villkor som alltid gäller: lösbart med alla rader och med valfri enskild spelare häktad. |
| 17 | Vad räknas som "unikt härledbart"? | Lösaren tolkar varje rad som "person X var i ett av rummen S under hela intervallet I". Den stryker minsta möjliga mängd rader så att resten är motsägelsefri; finns flera lika små alternativ måste alla ge samma mördare, mordrum och vapen. Mordfönstret = [senast sedd levande / ljud, ljud / hittad död] och får vara högst 40 min brett. Mördaren = den enda som placeras i mordrummet strax före eller inom fönstret. |
| 18 | Hur tolkas ungefärliga tider? | "kl. 23:10" = ±5 min (klockor kan gå fel), "runt 23:10" = ±10 min, "strax före/efter X" = 15 min före/efter ankaret, "under X" = ankarets längd, "kring X" = ±10 min. Samma tolkning i generator och lösare. |
| 19 | Vapnets ljud när ankaret dränker ljud | Om mordet sker medan fyrverkerierna pågår (`masksSound`) hörs inget, precis som för tysta vapen; då finns ingen ljudpusselbit och fönstret ringas in av senast sedd + hittad död. |
| 20 | Vem räknas som "nära mordplatsen"? | Mordrummet och rum med dörr dit, vid mordminuten. Krav: minst 3 personer (mördaren och vittnena i utgångsrummet). |
| 21 | "Startmisstankar 1–2 andra" | Varje spelares rader pekar ut 1–2 andra som "misstänkta": sedda med offret, i eller intill mordrummet nära mordet, eller i ett konstigt falskt spår. Generatorn lägger till en sådan rad om den saknas och slumpar om om någon pekar ut fler än 2. |
| 22 | Mördarens tvingade kort vs oskyldigas | Mördaren får alltid ett tvetydigt kort (eller "inga iakttagelser" om inget tvetydigt går att fylla sant). Oskyldiga får sin sanna rad om den finns (även om hemligheten avslöjas), annars "inga iakttagelser" eller ett tvetydigt kort (60 %). Tvetydiga kort byggs av samma funktion och samma mallar för alla roller, och testerna visar samma mallfördelning och längd på båda språken. En kvarstående, regelbunden effekt: oskyldiga kan få match-kort, mördaren aldrig. Det följer direkt av specen (mördarens "särskilda" kort) och dämpas av att oskyldiga ofta saknar en rad just där. |
| 23 | Mördarens egna sanna rader | Mördaren har inga vanliga rader nära mordet (då skulle de avslöja hen). Samma gäller de oskyldiga utan alibi, så avsaknaden avslöjar inte mördaren. |
| 24 | Klockor som går fel | 1–2 personer per spel har en klocka som går 2–4 min fel; det påverkar bara deras exakta klockslag, som aldrig används nära mordet. |

## Design och innehåll

| # | Fråga | Antagande |
|---|---|---|
| 25 | Source Sans 3 i 600/700 | Löst: Vizor levererade 600 och 700 som woff2 (latin + latin-ext) 29 dec; 400 är kvar som ttf. Limelight syntetiseras aldrig (`font-synthesis: none`). |
| 26 | Klistermärken som byts ut | Listan och färgerna läses ur `design/` vid `npm run sync:design`. Ankarpunkt och bredd läses ur stilguidens tabell; okända id:n får en gissad kategori ur filnamnet och en varning. |
| 27 | Vem genererar fallet – risk att värden fuskar | Värdens klient genererar och laddar upp fallet och släpper det sedan ur minnet/state (bara värdens egen roll behålls). Värden har alltså tekniskt haft hela fallet, inklusive lösningen, i minnet under några sekunder, och en värd med utvecklarverktyg kan i teorin se det. Accepterat; alternativet är en Edge Function med samma motor (PLAN 2). |
| 28 | Epok (spec öppen fråga 6) | 1930-tal, beslutat i stilguiden. |
| 29 | Världen (spec öppen fråga 5) | Lekas Villa Silvervik 1936 är standardvärld. Platshållarvärlden används i testerna. |
| 30 | Visuell kontroll i webbläsare | Löst för 390 × 844: röktestet skärmdumpar varje skärm i `shots/` och kontrollerar stilguidens mätbara regler. 320 och 768 px är inte skärmdumpade än. |
| 31 | Selfies: Storage-bucket eller tabell? | Avvikelse från "privat Storage-bucket": en privat bucket kräver inloggade användare för sina policyer, och appen har inga konton. Det enklaste säkra är en komprimerad JPEG (stående 384 × 512 px, cirka 60 kB, högst 120 000 tecken som data-URL) i tabellen `selfies` bakom RLS deny-all, skriven och läst via RPC med spelarens token och bara inom samma spel. Raderas av *Avsluta spelet* och av `nm_cleanup_expired` (pg_cron om det finns, annars för hand). |
