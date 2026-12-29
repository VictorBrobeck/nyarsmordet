# Simulering av omgångar

Genererad av `npm run simulate` (40 fall × 5 genomspelningar per spelarantal och värld, tak 12 omgångar).

## Rekommendation

**Standard maxRounds = 7.** Värden kan ändra det i lobbyn; sista omgången kräver dom.

- Simuleringen behöver upp till 11 omgångar för att gruppens vinstchans ska plana ut (95 % av bästa) i standardvärlden.
- Med cirka 5 minuter per omgång (lägg rad 1, diskutera 3, rösta 1) ryms 7 omgångar i målet på 35 minuter.
- Rekommendationen är det mindre av dessa två, men minst 4. Det gör inget om spelet drar över när spänningen är hög; nedräkningarna stannar på 0:00 och låser inget.

## Per svårighetsnivå (Silvervik)

| Nivå | Behövs för att plana ut | Förslag maxRounds | Vinst vid standard, 4 / 8 / 12 / 16 spelare |
|---|---|---|---|
| Medel | 11 | 7 | 53 % / 66 % / 68 % / 76 % |
| Lätt | 11 | 7 | 54 % / 74 % / 72 % / 76 % |

## Efter Lekas omtest 29 dec

Utfyllnaden är nere på 20 % och raderna spridda över fler rum (se `docs/review/leka-2026-12-29/BEFORE-AFTER.md`). Simuleringen ändrar inte rekommendationen: standard maxRounds förblir 7 på båda nivåerna, eftersom 35-minutersmålet begränsar före utplaningen (11 omgångar). Andelen "6 av 10 rader + 2 häktade" mäts bara (beslut B1 i `docs/OPEN-QUESTIONS.md`).

## Modell

- Varje omgång visar alla som inte sitter häktade en slumpad rad (ingen strategi).
- Gruppen använder lösaren på de synliga raderna. Är fallet löst försöker gruppen döma från omgång 2.
- Annars häktas gruppens främsta misstänkta (avslöjade lögnare, personer i mordrummet). Mördaren och medhjälparen röstar för att häkta ett nyckelvittne.
- Dom kräver mer än hälften av rösterna från de icke-häktade. Lika = ingen dom. Ärliga följer slutsatsen med 90 % (löst) eller 70 % (aning).
- Sista omgången kräver dom. Utan dom vinner mördaren.
- "6 av 10" är specens kontroll: andel slumpade utfall där fallet går att lösa när varje spelare bara visar 6 slumpade rader och 2 spelare sitter häktade.

Riktiga spelare väljer rader med avsikt, så siffrorna är en försiktig undre gräns för hur snabbt gruppen kan lösa fallet.

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Medel

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 8 | 11 | 17 % | 43 % | 53 % | 91 % | 94 % | 31 % | 21 % |
| 5 | 200 | 7 | 11 | 19 % | 45 % | 61 % | 98 % | 100 % | 43 % | 33 % |
| 6 | 200 | 7 | 11 | 29 % | 52 % | 63 % | 99 % | 100 % | 45 % | 31 % |
| 7 | 200 | 7 | 10 | 26 % | 57 % | 69 % | 99 % | 100 % | 49 % | 34 % |
| 8 | 200 | 7 | 10 | 27 % | 56 % | 66 % | 99 % | 100 % | 46 % | 35 % |
| 9 | 200 | 7 | 10 | 18 % | 47 % | 65 % | 97 % | 100 % | 42 % | 32 % |
| 10 | 200 | 7 | 10 | 24 % | 49 % | 66 % | 99 % | 100 % | 43 % | 37 % |
| 11 | 200 | 7 | 10 | 22 % | 53 % | 67 % | 99 % | 100 % | 46 % | 34 % |
| 12 | 200 | 7 | 10 | 30 % | 51 % | 68 % | 99 % | 100 % | 44 % | 36 % |
| 13 | 200 | 7 | 10 | 24 % | 51 % | 71 % | 99 % | 100 % | 44 % | 38 % |
| 14 | 200 | 7 | 9 | 25 % | 56 % | 73 % | 95 % | 100 % | 48 % | 38 % |
| 15 | 200 | 7 | 10 | 31 % | 56 % | 67 % | 99 % | 100 % | 47 % | 40 % |
| 16 | 200 | 7 | 9 | 25 % | 56 % | 76 % | 97 % | 100 % | 49 % | 40 % |

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Lätt

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 8 | 11 | 23 % | 45 % | 54 % | 91 % | 96 % | 37 % | 23 % |
| 5 | 200 | 7 | 10 | 24 % | 51 % | 61 % | 94 % | 98 % | 48 % | 32 % |
| 6 | 200 | 7 | 11 | 30 % | 56 % | 67 % | 99 % | 100 % | 47 % | 32 % |
| 7 | 200 | 7 | 10 | 28 % | 54 % | 68 % | 95 % | 100 % | 50 % | 33 % |
| 8 | 200 | 6 | 9 | 30 % | 58 % | 74 % | 95 % | 100 % | 52 % | 35 % |
| 9 | 200 | 6 | 10 | 30 % | 59 % | 72 % | 98 % | 100 % | 55 % | 42 % |
| 10 | 200 | 7 | 10 | 24 % | 53 % | 67 % | 99 % | 100 % | 45 % | 43 % |
| 11 | 200 | 6 | 9 | 34 % | 61 % | 74 % | 95 % | 100 % | 56 % | 47 % |
| 12 | 200 | 6 | 10 | 33 % | 57 % | 72 % | 98 % | 100 % | 53 % | 44 % |
| 13 | 200 | 6 | 10 | 32 % | 62 % | 75 % | 100 % | 100 % | 58 % | 47 % |
| 14 | 200 | 6 | 9 | 31 % | 65 % | 74 % | 95 % | 100 % | 56 % | 46 % |
| 15 | 200 | 6 | 9 | 36 % | 56 % | 78 % | 95 % | 100 % | 53 % | 50 % |
| 16 | 200 | 6 | 10 | 33 % | 64 % | 76 % | 100 % | 100 % | 57 % | 48 % |

## Nyårsnatten på Ekholmens herrgård (`placeholder`), nivå Medel

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 8 | 12 | 30 % | 39 % | 55 % | 94 % | 94 % | 31 % | 21 % |
| 5 | 200 | 7 | 11 | 18 % | 46 % | 59 % | 98 % | 100 % | 43 % | 24 % |
| 6 | 200 | 7 | 11 | 27 % | 46 % | 65 % | 98 % | 100 % | 40 % | 38 % |
| 7 | 200 | 7 | 10 | 27 % | 51 % | 68 % | 98 % | 100 % | 47 % | 29 % |
| 8 | 200 | 6 | 10 | 24 % | 54 % | 71 % | 98 % | 100 % | 52 % | 35 % |
| 9 | 200 | 6 | 10 | 24 % | 56 % | 69 % | 98 % | 100 % | 52 % | 36 % |
| 10 | 200 | 7 | 10 | 21 % | 56 % | 67 % | 97 % | 100 % | 50 % | 41 % |
| 11 | 200 | 7 | 10 | 23 % | 54 % | 67 % | 98 % | 100 % | 48 % | 34 % |
| 12 | 200 | 7 | 10 | 26 % | 51 % | 67 % | 100 % | 100 % | 45 % | 37 % |
| 13 | 200 | 7 | 10 | 26 % | 50 % | 66 % | 99 % | 100 % | 46 % | 40 % |
| 14 | 200 | 7 | 10 | 29 % | 60 % | 68 % | 99 % | 100 % | 49 % | 40 % |
| 15 | 200 | 7 | 9 | 28 % | 56 % | 75 % | 98 % | 100 % | 50 % | 43 % |
| 16 | 200 | 6 | 10 | 29 % | 59 % | 78 % | 99 % | 100 % | 53 % | 41 % |
