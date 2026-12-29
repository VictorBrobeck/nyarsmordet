# Lekas granskning 29 dec – före och efter

Rådata och Lekas skript ligger i den här mappen (`stats.ts`, `mp.ts`, `pos.ts`, `stats.json`, `hand-p14-s77-sv.txt`, `npmtest.log`). Lekas skript pekar på sökvägar i Lekas miljö; samma mätmetod finns i repot som `npm run review:metrics` (`scripts/review-metrics.ts`):

- punkt 1, 4, 6, 7, 8 och "6 av 10": spelare 4, 5, 6, 8, 9, 12, 14, 16 × seed 1–20 = 160 spel (som `stats.ts`),
- punkt 2: spelare 4, 6, 9, 14, 16 × seed 1–40 = 200 spel (som `mp.ts`), riktning ur mallen ("gick ut mot" = room → room2, "kom in från" = room2 → room).

Värld: Lekas språkrättade `world.json` (kopierad till `src/worlds/silvervik.json` och `docs/world/world.json`). Platshållarvärlden i parentes.

## Före (dev @ 6adf679 + Lekas world.json)

| Punkt | Mått | Silvervik | (Platshållare) |
|---|---|---|---|
| 1 | Spel där mördaren nämns vid namn i en närvarorad | 74 % | (71 %) |
| 1 | Spel med minst en rad som ensam pekar ut mördaren (namn eller unikt kännetecken, till/från/i mordrummet nära mordet) – en sådan + "hittad död" räcker | 100 % | (100 %) |
| 1 | Sådana rader per spel från 6 spelare | 2,96 | (2,97) |
| 1 | Namn i avgörande rader eller rader i/kring mordfönstret | 1 347 | (1 363) |
| 2 | Närvarorader om mördaren utan riktig övergång i `positions` | 321 av 560 (57 %) | (315 av 560, 56 %) |
| 2 | Närvarorader om mördaren daterade efter fyndet | 28 | (26) |
| 2 | Alla sanna rörelserader utan riktig övergång | 393 av 690 | (403 av 706) |
| 4 | Utfyllnad (generiska rader) | 68 % | (68 %) |
| 4 | Dubbletter (samma person, rum och överlappande tid hos samma spelare) | 799 | (737) |
| 4 | Identisk text i samma spel | 184 | (251) |
| 4 | Samma mall mer än 2 ggr hos en spelare (överskott) | 1 276 | (2 359) |
| 4 | Spelare med fler än 3 tidiga generiska rader (före M−60) | 1 027 | (1 039) |
| 6 | Snittlängd match-kort sv / en (mordrummet, M±10) | 121 / 134 | (106 / 121) |
| 6 | Snittlängd tvetydiga kort sv / en | 69 / 74 | (57 / 62) |
| 6 | Mördarens kort / oskyldigas kort sv (Lekas 71 vs 81) | 72 / 82 | (59 / 69) |
| 7 | Spel utan röd tråd / spel från 9 spelare med färre än 2 | 12 / 2 | (10 / 3) |
| 8 | Mord kl. 00:00 | 5 av 160 | (5 av 160) |
| a | 6 av 10 rader + 2 häktade, per spelarantal 4/5/6/8/9/12/14/16 | 24/35/45/55/55/62/67/71 % | (24/21/48/51/51/59/63/69 %) |

## Efter

Fylls i när rättningarna är klara.
