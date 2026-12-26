![Dialektspillet](.github/images/logo.png)

# Dialektspillet

A Danish dialect game for the TV. The TV plays a short clip of a person who speaks a dialect. The players use their phones to put a pin in a map of Denmark, where they think the person comes from. The closest pin gets the most points.

**[Play the game](https://dialektspillet.pages.dev)** (in Danish, for 1 to 12 players)

![The TV shows a sentence in dialect, and the phone shows a map with a pin](.github/images/question.webp)

![The TV shows the answer and all the pins, and the phone shows the points](.github/images/answer.webp)

I made the game for fun. It is free, it has no ads, and I do not earn money from it.

The game has 4 sets with 10 clips each. **Do not open `public/data/phrases.js` if you want to play. It contains the answers.** The pictures are from the test game.

## Play

1. Open [the game](https://dialektspillet.pages.dev) on a PC and connect it to the TV with HDMI. Let the TV show the same as the PC.
2. Press F for full screen.
3. Select a set and a level, and click "Videre".
4. Scan the QR code with each phone, or go to the address on the screen and write the four letters. There is space for 12 players.
5. Click "Start spillet".

The phones show only the map. Tap to put the pin, pinch to zoom, and drag the pin to move it. You can also zoom the map with the answer. The TV shows the answer when all players have locked their pins, when the time is up, or when you click "Vis stedet". A phone that loses the connection comes back to the same place.

### Printed maps

Click "Spil uden telefoner", write the names of the teams and click "Print kortene". On this page you select the number of maps, the level, the colours, A4 or A3, the town names and the points. The printed maps must have the same level as the game.

### Keys

- The right arrow or the space bar goes to the next step.
- The keys 1 to 4 select a team when you play with printed maps.
- The rail between the board and the map sets the volume.
- If a recording does not load, read the sentence aloud.
- The game saves itself. The dots on a set are full when you have played it, and the next set is selected for you.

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

`public/index.html` works directly from the folder, but only with printed maps. The phones need the server, which runs on Cloudflare Workers:

```
npm install
npm run dev -- --ip 0.0.0.0
```

Open the game with the IP address of the computer, and not with `localhost`. Then a phone on the same Wi-Fi can scan the code.

A push to `main` that changes the game also publishes it. `npm install` sets a git hook that runs the tests before each push to `main`.

`npm run deploy` publishes two things with the same files: the Worker, which has the rooms, and the Pages site with the short address, which uses the rooms of the Worker.

`npm test` checks the packs, the rooms and a full game with a TV and phones. It needs Chrome.

| Part | Files |
|---|---|
| The TV | `public/index.html`, `public/js/app.js`, `public/css/style.css` |
| The phone | `public/deltag.html`, `public/js/deltag.js`, `public/css/deltag.css` |
| The rooms | `server/`, `pages/`, `public/js/room.js` |
| The points | `public/js/rules.js` |
| The map and the pins | `public/js/map.js`, `public/js/pins.js` |

The TV owns the game and counts the points. A room only sends messages between the TV and the phones, and it deletes itself after 6 hours without a new screen. The phones get the other pins and the answer when the TV shows them.

## Packs, clips and map

- `public/data/phrases.js` has the clips. A clip has a place (`lon`, `lat`) or an area (`omraade`) as its answer.
- `public/data/packs.js` has the packs. The game shows each pack as a "Sæt". To add a pack, add a list of 10 clip ids.
- `tools/make_sounds.py` makes the sound file of each new clip.
- `tools/build_map.py` makes `public/js/map-data.js`. `tools/areas.csv` puts the historical herreder of Svær together to the areas of Normal and Let.
- A clip with `tjek: true` is a clip that nobody has listened to.

## Sources and licence

The recordings and their texts come from two archives, and the archives own them:

- [Peter Skautrup Centret, Aarhus University](https://jysk.au.dk/samlinger/baandsamling/dialektproever)
- [dialekt.dk, University of Copenhagen](https://dialekt.ku.dk/dialektkort/)

Map: © EuroGeographics for the administrative boundaries. The areas come from Danish Wikipedia and Wikidata.

The code has the [MIT licence](LICENSE). The licence does not include the recordings, the texts, the map data or the fonts. [CREDITS.md](CREDITS.md) has the owner and the terms of each part.

Do you want to help? Read [CONTRIBUTING.md](CONTRIBUTING.md).
