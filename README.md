# Danske dialekter

A Danish dialect game for the TV. The TV shows a sentence and plays a short clip of a person who says it. The players put a pin in a map of Denmark on their phones, or in a printed map. The closest pin gets the most points.

The game has 4 packs with 10 sentences each. All have a recording. **Do not open `data/phrases.js` or `tjek.html` if you want to play. They contain the answers.**

## Play

1. Open the game on a PC and connect it to the TV with HDMI. Let the TV show the same as the PC.
2. Press F for full screen.
3. Select a pack and a level, and click "Videre".
4. Scan the QR code with each phone, or go to the address on the screen and write the four letters. There is space for 12 players.
5. Click "Start spillet".

The phones show only the map. Tap to put the pin, pinch to zoom, and drag the pin to move it. The round ends when all players have locked their pins, when the time is up, or when you click "Vis stedet". A phone that loses the connection comes back to the same place.

### Printed maps

Click "Spil uden telefoner", write the names of the teams and click "Print kortene". On this page you select the number of maps, the level, the colours, A4 or A3, the town names and the points. The printed maps must have the same level as the game.

### Keys

- The right arrow or the space bar goes to the next step.
- The keys 1 to 4 select a team when you play with printed maps.
- The rail between the board and the map sets the volume.
- If a recording does not load, read the sentence aloud.
- The game saves itself. A pack that you have played gets a tick, and the next pack is selected for you.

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
| Closest of all | 1 more |

To play alone, use one phone, or remove teams until one is left. One player does not get the extra point, and the last page shows the points and how close the pins were.

For some recordings, the answer is a larger area, for example a part of the country. All of that area is then correct. For the other pins, the distance goes to the nearest border of the area.

Areas with a maximum of 5 km of water between them are also neighbours. Some islands have no neighbours. There, a pin within 25 km gives 2 points.

## Run it on your computer

`index.html` works directly from the folder, but only with printed maps. The phones need the server, which runs on Cloudflare Workers:

```
npm install
npm run dev -- --ip 0.0.0.0
```

Open the game with the IP address of the computer, and not with `localhost`. Then a phone on the same Wi-Fi can scan the code.

`npm test` checks the packs, the rooms and a full game with a TV and phones. It needs Chrome.

| Part | Files |
|---|---|
| The TV | `index.html`, `js/app.js`, `css/style.css` |
| The phone | `deltag.html`, `js/deltag.js`, `css/deltag.css` |
| The rooms | `server/index.js`, `js/room.js` |
| The points | `js/rules.js` |
| The map and the pins | `js/map.js`, `js/pins.js` |

The TV owns the game and counts the points. A room only sends messages between the TV and the phones, and it deletes itself after 6 hours without a new screen. The phones get the other pins and the answer when the TV shows them.

## Packs and clips

- `data/phrases.js` has the clips. A clip has a place (`lon`, `lat`) or an area (`omraade`) as its answer.
- `data/packs.js` has the packs. To add a pack, add a list of 10 clip ids.
- `tools/make_sounds.py` makes the sound file of each new clip.
- A clip with `tjek: true` is a clip that nobody has listened to. A person who does not play opens `tjek.html`, listens to these clips and copies the result. The result does not contain the answers.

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

The QR code comes from [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT. The fonts are Andika and Kalam, SIL Open Font License. `tools/make_chalk.py` makes the strokes of the chalk letters in `js/chalk-letters.js` from Kalam.
