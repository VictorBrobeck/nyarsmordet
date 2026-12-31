# Simulering: 5 omgångar och slutröstning

Genererad av `npm run simulate` (40 fall × 5 genomspelningar per spelarantal, nivå och värld).

## Regler som simuleras (Victor 30 dec)

- Alltid **5 omgångar** och **5 iakttagelser per spelare** vid alla spelarantal, även 4 (en rad per omgång).
- Omgång 1–5: bara häktning (omgång 1 häkta, därefter häkta annan / behåll). Ingen dom mitt i spelet.
- Efter sista omgången: **obligatorisk slutröstning** bland dem som inte sitter häktade. Flest röster döms (ingen majoritet krävs). Lika röster eller inga röster: mördaren vinner.

## Sammanfattning, Silvervik (4 / 8 / 12 / 16 spelare)

| Nivå | Löst inför slutröstningen | Gruppen vinner slutröstningen | Lika röster | Kompakta fall |
|---|---|---|---|---|
| Medel | 33 % / 97 % / 99 % / 100 % | 48 % / 98 % / 100 % / 100 % | 16 % / 0 % / 0 % / 0 % | 100 % / 0 % / 0 % / 0 % |
| Lätt | 35 % / 98 % / 100 % / 100 % | 50 % / 99 % / 100 % / 100 % | 14 % / 0 % / 0 % / 0 % | 100 % / 0 % / 0 % / 0 % |

## Modell

- Varje omgång lägger alla som inte sitter häktade en slumpad egen rad (ingen strategi). Den häktades rader räknas inte.
- Gruppen kör lösaren på de synliga raderna. Häktning: ärliga röstar på gruppens främsta misstänkta (80 %), mördarsidan på ett nyckelvittne.
- Slutröstningen: ärliga röstar på lösarens svar (90 % om fallet är löst, annars 70 % på främsta misstänkta) och annars på någon annan; mördaren och medhjälparen röstar på den oskyldiga som gruppen misstänker mest.
- *Löst* = lösaren hittar mördare, rum, vapen och tidsfönster ur de synliga raderna inför slutröstningen. *Vinner* = mördaren får flest röster.
- *Kompakta fall*: generatorns reservnivå (`COMPACT_FALLBACK` i `src/engine/generator.ts`) när de strikta kraven inte går att uppfylla med 5 rader. Vid 4 spelare gäller det i praktiken alla fall: varje avgörande pusselbit finns hos en spelare (inte två), varje lögn motsägs av minst en sann rad (inte två), mördaren har 1–2 lögner, och fallet behöver inte gå att lösa om vilken spelare som helst sitter häktad. Fallet går fortfarande att lösa med alla rader.
- *Vapenrader*: sanna rader som placerar mordvapnet hos mördaren (signalement, aldrig namn) efter att det tagits och före mordet (punkt 7, 31 dec). Minst en per fall.
- "60 % av raderna": andel slumpade utfall där fallet går att lösa när varje spelare bara visar 3 av sina 5 rader och 2 spelare sitter häktade. Bara mätning (beslut B1).

Riktiga spelare väljer rader med avsikt och pratar ihop sig, så siffrorna är en försiktig undre gräns.

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Medel

| Spelare | Spel | Löst inför slutröstningen | Gruppen vinner | Lika röster | Kompakta fall | Vapenrader per fall | 60 % av raderna | Försök per fall |
|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 33 % | 48 % | 16 % | 100 % | 1.0 | 2 % | 20 |
| 5 | 200 | 89 % | 93 % | 2 % | 0 % | 1.4 | 18 % | 207 |
| 6 | 200 | 92 % | 94 % | 2 % | 0 % | 1.4 | 24 % | 126 |
| 7 | 200 | 96 % | 97 % | 0 % | 0 % | 1.5 | 37 % | 35 |
| 8 | 200 | 97 % | 98 % | 0 % | 0 % | 1.4 | 24 % | 383 |
| 9 | 200 | 97 % | 98 % | 0 % | 0 % | 1.7 | 31 % | 848 |
| 10 | 200 | 99 % | 100 % | 0 % | 0 % | 1.5 | 34 % | 671 |
| 11 | 200 | 98 % | 99 % | 0 % | 0 % | 1.7 | 32 % | 263 |
| 12 | 200 | 99 % | 100 % | 0 % | 0 % | 1.8 | 34 % | 160 |
| 13 | 200 | 100 % | 100 % | 0 % | 0 % | 1.7 | 34 % | 94 |
| 14 | 200 | 100 % | 100 % | 0 % | 0 % | 1.6 | 35 % | 81 |
| 15 | 200 | 100 % | 100 % | 0 % | 0 % | 1.8 | 36 % | 72 |
| 16 | 200 | 100 % | 100 % | 0 % | 0 % | 1.8 | 34 % | 58 |

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Lätt

| Spelare | Spel | Löst inför slutröstningen | Gruppen vinner | Lika röster | Kompakta fall | Vapenrader per fall | 60 % av raderna | Försök per fall |
|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 35 % | 50 % | 14 % | 100 % | 1.0 | 3 % | 33 |
| 5 | 200 | 91 % | 93 % | 3 % | 0 % | 1.4 | 20 % | 269 |
| 6 | 200 | 96 % | 98 % | 1 % | 0 % | 1.5 | 23 % | 93 |
| 7 | 200 | 97 % | 98 % | 0 % | 0 % | 1.6 | 31 % | 22 |
| 8 | 200 | 98 % | 99 % | 0 % | 0 % | 1.6 | 32 % | 15 |
| 9 | 200 | 99 % | 99 % | 0 % | 0 % | 1.6 | 34 % | 83 |
| 10 | 200 | 99 % | 99 % | 0 % | 0 % | 1.7 | 42 % | 37 |
| 11 | 200 | 100 % | 100 % | 0 % | 0 % | 1.7 | 43 % | 26 |
| 12 | 200 | 100 % | 100 % | 0 % | 0 % | 1.8 | 46 % | 19 |
| 13 | 200 | 100 % | 100 % | 0 % | 0 % | 1.8 | 43 % | 15 |
| 14 | 200 | 99 % | 99 % | 0 % | 0 % | 1.8 | 46 % | 17 |
| 15 | 200 | 99 % | 99 % | 0 % | 0 % | 1.7 | 48 % | 16 |
| 16 | 200 | 100 % | 100 % | 0 % | 0 % | 1.6 | 50 % | 16 |

## Nyårsnatten på Ekholmens herrgård (`placeholder`), nivå Medel

| Spelare | Spel | Löst inför slutröstningen | Gruppen vinner | Lika röster | Kompakta fall | Vapenrader per fall | 60 % av raderna | Försök per fall |
|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 33 % | 49 % | 17 % | 100 % | 1.0 | 3 % | 24 |
| 5 | 200 | 90 % | 92 % | 3 % | 0 % | 1.3 | 20 % | 248 |
| 6 | 200 | 94 % | 95 % | 1 % | 0 % | 1.4 | 22 % | 149 |
| 7 | 200 | 96 % | 97 % | 1 % | 0 % | 1.4 | 33 % | 35 |
| 8 | 200 | 98 % | 99 % | 0 % | 0 % | 1.5 | 26 % | 532 |
| 9 | 200 | 98 % | 98 % | 0 % | 0 % | 1.4 | 32 % | 883 |
| 10 | 200 | 99 % | 99 % | 1 % | 0 % | 1.6 | 35 % | 744 |
| 11 | 200 | 100 % | 100 % | 0 % | 0 % | 1.6 | 33 % | 437 |
| 12 | 200 | 100 % | 100 % | 0 % | 0 % | 1.5 | 35 % | 251 |
| 13 | 200 | 100 % | 100 % | 0 % | 0 % | 1.7 | 33 % | 134 |
| 14 | 200 | 100 % | 100 % | 0 % | 0 % | 1.7 | 37 % | 93 |
| 15 | 200 | 100 % | 100 % | 0 % | 0 % | 1.8 | 39 % | 86 |
| 16 | 200 | 100 % | 100 % | 0 % | 0 % | 1.8 | 40 % | 89 |
