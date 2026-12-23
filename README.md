# Danske dialekter

A Danish dialect game for the TV. One person reads a sentence aloud. Each team puts a pin in a printed map of Denmark. The closest pin gets the most points.

The game has 30 sentences. **Do not open `data/phrases.js` if you want to play. It contains the answers.**

## Play

1. Open `index.html`.
2. Click "Print kortene" and print one A4 map for each team.
3. Connect the PC to the TV with HDMI, and let the TV show the same as the PC.
4. Press F for full screen.

- The right arrow or the space bar goes to the next step.
- The keys 1 to 4 select a team.
- The sound of the dialects needs an internet connection.
- The game saves itself. Sentences that you have not played come first in the next game.

## Points

| The pin is | Points |
|---|---|
| In the correct zone | 3 |
| In a neighbour zone | 2 |
| Within 75 km | 1 |
| Closest of all the teams | 1 more |

Zones with a maximum of 5 km of water between them are also neighbours. Some islands have no neighbours. There, a pin within 25 km gives 2 points.

## Sources

The sentences, the translations and the recordings come from these sites:

- [Peter Skautrup Centret, Aarhus University](https://jysk.au.dk/samlinger/baandsamling/dialektproever): transcribed recordings from all of Denmark
- [dialekt.dk, University of Copenhagen](https://dialekt.ku.dk/): articles about the dialects
- [Trap Danmark, Lex](https://trap.lex.dk/): articles about the dialects in each municipality

The spelling is simplified: signs for length, stød and nasal vowels are removed. `data/phrases.js` has the source of each sentence.

The map uses these sources:

- [Eurostat GISCO](https://ec.europa.eu/eurostat/web/gisco): the coast, © EuroGeographics
- [Wikidata](https://www.wikidata.org/): the positions of the parishes
- [Danish Wikipedia](https://da.wikipedia.org/): the parishes in each herred, CC BY-SA

The zones are the historical herreder. They are calculated from the parishes, so the borders are approximate. `tools/build_map.py` makes `js/map-data.js`.

The fonts are Andika and Kalam, SIL Open Font License.
