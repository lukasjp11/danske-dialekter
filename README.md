# Danske dialekter

A Danish dialect game for the TV. The TV shows a sentence and plays a short clip of a person who says it. Each team puts a pin in a printed map of Denmark. The closest pin gets the most points.

The game has 30 sentences. All have a recording. **Do not open `data/phrases.js` if you want to play. It contains the answers.**

## Play

1. Open `index.html`.
2. Click "Print kortene" and print one map for each team. On this page you select the number of maps, the level, the colours, A4 or A3, the town names and the points. The printed maps must have the same level as the game.
3. Connect the PC to the TV with HDMI, and let the TV show the same as the PC.
4. Press F for full screen.

- The right arrow or the space bar goes to the next step.
- The keys 1 to 4 select a team.
- The rail between the board and the map sets the volume.
- If a recording does not load, read the sentence aloud.
- The game saves itself. Sentences that you have not played come first in the next game.

## Test game

Open `index.html?test` for a short game with 3 sentences: one from Jutland, one from Funen and one from Zealand. These sentences are not in the real game, and the test game does not change a game that you have saved.

## Levels

You select the level on the first page. It does not change during a game.

| Level | Areas on the map | 1 point within |
|---|---|---|
| Let | 7 regions and Bornholm | 75 km |
| Normal | 50 parts of the country | 50 km |
| Svær | 154 historical herreder | 25 km |

## Points

| The pin is | Points |
|---|---|
| In the correct area | 3 |
| In a neighbour area | 2 |
| Within the distance of the level | 1 |
| Closest of all the teams | 1 more |

To play alone, remove teams until one is left. One player does not get the extra point, and the last page shows the points and how close the pins were.

Areas with a maximum of 5 km of water between them are also neighbours. Some islands have no neighbours. There, a pin within 25 km gives 2 points.

## Sources

The sentences, the translations and the recordings come from these sites:

- [Peter Skautrup Centret, Aarhus University](https://jysk.au.dk/samlinger/baandsamling/dialektproever): transcribed recordings from all of Denmark
- [dialekt.dk, University of Copenhagen](https://dialekt.ku.dk/dialektkort/): the dialect map, with transcribed recordings

The spelling is simplified: signs for length, stød and nasal vowels are removed. `data/phrases.js` has the source of each sentence.

The two archives own the recordings. The files in `lyd/` are copies with a higher and more equal sound level, made by `tools/make_sounds.py`.

The map uses these sources:

- [Eurostat GISCO](https://ec.europa.eu/eurostat/web/gisco): the coast, © EuroGeographics
- [Wikidata](https://www.wikidata.org/): the positions of the parishes
- [Danish Wikipedia](https://da.wikipedia.org/): the parishes in each herred, CC BY-SA

The areas of Svær are the historical herreder. They are calculated from the parishes, so the borders are approximate. `tools/areas.csv` puts the herreder together to the areas of Normal and Let. `tools/build_map.py` makes `js/map-data.js`.

The fonts are Andika and Kalam, SIL Open Font License. `tools/make_chalk.py` makes the strokes of the chalk letters in `js/chalk-letters.js` from Kalam.
