# Contributing

Bugs, ideas and corrections are welcome. [Open an issue](https://github.com/lukasjp11/dialektspillet/issues/new/choose) first if the change is large.

**No spoilers, please.** Do not write the answer of a clip in the title of an issue or a pull request. Many of the people who read them also play the game.

## Run the game

You need Node.js 22 or later, and Chrome for the tests.

```
npm install
npm run dev
npm test
```

There is no build step and no framework. `index.html?test` opens a short test game with sentences that are not in the real game. Use it for pictures too.

## Before you open a pull request

- Run `npm test`.
- Look at your change on a TV or a wide window, and on a phone.
- Keep the text in the game in Danish, and keep it short.
- Do not edit `public/js/map-data.js` or `public/js/chalk-letters.js`. The scripts in `tools/` make them.

## Add a recording

- The recording must come from an archive or a person who lets you use it. Write the source.
- The place must be known. If only the part of the country is known, use an area as the answer.
- The clip must not say the name of the place.

Clips are in `public/data/phrases.js`, and packs are in `public/data/packs.js`. A pack always has 10 clips. The [README](README.md#packs-clips-and-map) tells you more.

Your code gets the [MIT licence](LICENSE). Recordings keep the terms of their owner. Add them to [CREDITS.md](CREDITS.md).
