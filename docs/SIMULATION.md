# Simulering av omgångar

Genererad av `npm run simulate` (40 fall × 5 genomspelningar per spelarantal och värld, tak 12 omgångar).

## Rekommendation

**Standard maxRounds = 5** (5–16 spelare), **7 vid exakt 4 spelare.** Värden kan ändra det när spelet skapas; sista omgången kräver dom.

- Varje spelare har 5 iakttagelser (7 vid 4 spelare) och lägger en per omgång, så fler omgångar än rader betyder att raderna tar slut.
- Simuleringen behöver upp till 6 omgångar för att gruppens vinstchans ska plana ut (95 % av bästa) vid 5–16 spelare, och 9 vid 4 spelare.
- Med cirka 5 minuter per omgång (lägg rad 1, diskutera 3, rösta 1) ryms 7 omgångar i målet på 35 minuter.
- Rekommendationen är det minsta av de tre, men minst 4. Det gör inget om spelet drar över när spänningen är hög.

## Per svårighetsnivå (Silvervik)

| Nivå | Behövs för att plana ut (5–16 spelare) | Förslag maxRounds | Vinst vid standard, 4 / 8 / 12 / 16 spelare |
|---|---|---|---|
| Medel | 6 | 5 | 54 % / 98 % / 100 % / 100 % |
| Lätt | 6 | 5 | 51 % / 98 % / 100 % / 99 % |

## Modell

- Varje omgång visar alla som inte sitter häktade en slumpad rad (ingen strategi).
- Gruppen använder lösaren på de synliga raderna. Är fallet löst försöker gruppen döma från omgång 2.
- Annars häktas gruppens främsta misstänkta (avslöjade lögnare, personer i mordrummet). Mördaren och medhjälparen röstar för att häkta ett nyckelvittne.
- Dom kräver mer än hälften av rösterna från de icke-häktade. Lika = ingen dom. Ärliga följer slutsatsen med 90 % (löst) eller 70 % (aning).
- Sista omgången kräver dom. Utan dom vinner mördaren.
- "60 %" är specens kontroll ("6 av 10"), skalad till 5 rader: andel slumpade utfall där fallet går att lösa när varje spelare bara visar 3 av sina 5 rader (5 av 7 vid 4 spelare) och 2 spelare sitter häktade. Bara mätning (beslut B1).

Riktiga spelare väljer rader med avsikt, så siffrorna är en försiktig undre gräns för hur snabbt gruppen kan lösa fallet.

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Medel

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 5 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 60 % av raderna |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 6 | 9 | 35 % | 70 % | 54 % | 98 % | 100 % | 65 % | 33 % |
| 5 | 200 | 4 | 6 | 62 % | 96 % | 87 % | 96 % | 100 % | 97 % | 17 % |
| 6 | 200 | 4 | 6 | 75 % | 100 % | 94 % | 100 % | 100 % | 100 % | 25 % |
| 7 | 200 | 4 | 5 | 80 % | 100 % | 99 % | 99 % | 100 % | 100 % | 30 % |
| 8 | 200 | 4 | 5 | 84 % | 100 % | 98 % | 98 % | 100 % | 100 % | 19 % |
| 9 | 200 | 4 | 5 | 71 % | 100 % | 97 % | 97 % | 100 % | 100 % | 30 % |
| 10 | 200 | 4 | 5 | 80 % | 100 % | 97 % | 97 % | 100 % | 100 % | 31 % |
| 11 | 200 | 4 | 5 | 84 % | 100 % | 99 % | 99 % | 100 % | 100 % | 31 % |
| 12 | 200 | 4 | 5 | 86 % | 100 % | 100 % | 100 % | 100 % | 100 % | 34 % |
| 13 | 200 | 4 | 5 | 84 % | 100 % | 100 % | 100 % | 100 % | 100 % | 37 % |
| 14 | 200 | 4 | 5 | 80 % | 100 % | 98 % | 98 % | 100 % | 100 % | 34 % |
| 15 | 200 | 4 | 5 | 85 % | 100 % | 99 % | 99 % | 100 % | 100 % | 36 % |
| 16 | 200 | 4 | 5 | 83 % | 100 % | 100 % | 100 % | 100 % | 100 % | 38 % |

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Lätt

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 5 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 60 % av raderna |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 6 | 9 | 35 % | 65 % | 51 % | 98 % | 100 % | 59 % | 28 % |
| 5 | 200 | 4 | 6 | 77 % | 99 % | 94 % | 99 % | 100 % | 99 % | 22 % |
| 6 | 200 | 4 | 5 | 74 % | 100 % | 98 % | 98 % | 100 % | 100 % | 28 % |
| 7 | 200 | 4 | 5 | 79 % | 100 % | 96 % | 96 % | 100 % | 100 % | 35 % |
| 8 | 200 | 3 | 5 | 85 % | 100 % | 98 % | 98 % | 100 % | 100 % | 30 % |
| 9 | 200 | 3 | 5 | 83 % | 100 % | 99 % | 99 % | 100 % | 100 % | 40 % |
| 10 | 200 | 3 | 5 | 83 % | 100 % | 97 % | 97 % | 100 % | 100 % | 42 % |
| 11 | 200 | 3 | 5 | 86 % | 100 % | 100 % | 100 % | 100 % | 100 % | 40 % |
| 12 | 200 | 3 | 5 | 88 % | 100 % | 100 % | 100 % | 100 % | 100 % | 46 % |
| 13 | 200 | 3 | 5 | 89 % | 100 % | 100 % | 100 % | 100 % | 100 % | 45 % |
| 14 | 200 | 3 | 5 | 87 % | 100 % | 100 % | 100 % | 100 % | 100 % | 50 % |
| 15 | 200 | 3 | 5 | 82 % | 100 % | 98 % | 98 % | 100 % | 100 % | 46 % |
| 16 | 200 | 3 | 5 | 83 % | 100 % | 99 % | 99 % | 100 % | 99 % | 52 % |

## Nyårsnatten på Ekholmens herrgård (`placeholder`), nivå Medel

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 5 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 60 % av raderna |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 6 | 9 | 32 % | 64 % | 48 % | 97 % | 100 % | 56 % | 21 % |
| 5 | 200 | 4 | 6 | 63 % | 97 % | 87 % | 97 % | 100 % | 97 % | 20 % |
| 6 | 200 | 4 | 6 | 79 % | 99 % | 94 % | 99 % | 100 % | 99 % | 26 % |
| 7 | 200 | 4 | 5 | 80 % | 100 % | 98 % | 98 % | 100 % | 100 % | 32 % |
| 8 | 200 | 4 | 5 | 77 % | 100 % | 98 % | 98 % | 100 % | 100 % | 23 % |
| 9 | 200 | 4 | 5 | 76 % | 100 % | 98 % | 98 % | 100 % | 100 % | 27 % |
| 10 | 200 | 4 | 5 | 81 % | 100 % | 99 % | 99 % | 100 % | 100 % | 34 % |
| 11 | 200 | 4 | 5 | 80 % | 100 % | 99 % | 99 % | 100 % | 100 % | 35 % |
| 12 | 200 | 4 | 5 | 80 % | 100 % | 98 % | 98 % | 100 % | 100 % | 35 % |
| 13 | 200 | 4 | 5 | 85 % | 100 % | 100 % | 100 % | 100 % | 100 % | 36 % |
| 14 | 200 | 3 | 5 | 86 % | 100 % | 100 % | 100 % | 100 % | 100 % | 40 % |
| 15 | 200 | 4 | 5 | 85 % | 100 % | 100 % | 100 % | 100 % | 100 % | 37 % |
| 16 | 200 | 4 | 5 | 83 % | 100 % | 99 % | 99 % | 100 % | 100 % | 40 % |
