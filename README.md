# Smog to Stars (working title)

A daily League of Legends number game in the browser. Your airship climbs out of the sewers of Zaun, past Piltover, up to the stars, and the closer your answers are, the higher it gets.

**Play:** https://proszcorv.github.io/lol-airship/

## How to play

- Every day there are **7 rounds**, the same for everyone. They alternate between two kinds:
  - **Name it** (15 s): you get a target value (for example "attack range ≈ 550"), and you name the champion or item closest to it.
  - **How much?** (10 s): you get a champion or item, and you guess the number.
- Each answer lands in one of five bands: *Bullseye*, *So close*, *Not bad*, *Off*, *Way off*.
- Good answers in a row build a **combo**, and the climb grows with it, up to ×2.
- At the end you get a rank, your streak, and a spoiler-free result to share.
- **Endless mode** keeps going until the ship falls back into the sewer.

Only current-patch champions and Summoner's Rift items count.

## Development

```sh
npm install
npm run dev         # the game, with a dev panel
npm run db          # a browsable champion/item database (dev only)
npm test            # Vitest
npm run fetch-data  # refresh the data snapshot for the current patch
```

Built with Vite and TypeScript, using no framework and a 180 px tall pixel canvas. A push to `main` deploys the game to GitHub Pages.

## Data and credits

- Champion and item data comes from Riot's **Data Dragon**.
- Release dates, Blue Essence costs and skin data (release year, RP price, skin lines) come from the **League of Legends Wiki** (CC BY-SA 3.0).
- Champion heights and ages are fan estimates (Riot publishes no official list), averaged over several community charts: [esports.net (heights)](https://www.esports.net/news/lol/league-of-legends-champions-height), [esports.net (ages)](https://www.esports.net/news/lol/league-of-legends-champions-ages/), [esportstales](https://www.esportstales.com/league-of-legends/champions-heights-and-weights), [GameRiv](https://gameriv.com/league-of-legends-champion-height-and-weight-list/) and [LeagueFeed](https://leaguefeed.net/champion-weight-height-age-chart/). See `scripts/build-lore.ts`.
- Regions come from **Universe of League of Legends**.

Per-field sources are listed in `src/data/meta.json`.

Smog to Stars isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

This is a non-commercial hobby project.
