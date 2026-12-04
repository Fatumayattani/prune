# Prune

A daily bonsai puzzle for Reddit. Every day a new 3D tree grows in front of a paper screen with an outline drawn on it. Snip branches until every leaf fits inside the outline, keeping as many leaves as you can, in as few cuts as you can.

Built with [Devvit Web](https://developers.reddit.com/) and [three.js](https://threejs.org/) for Reddit's Game of the Day Hackathon.

## Screenshots

![Today's aspen with the hint on: the one branch outside the outline glows blue](https://raw.githubusercontent.com/Fatumayattani/prune/main/docs/images/game.png)

<p>
  <img
    src="https://raw.githubusercontent.com/Fatumayattani/prune/main/docs/images/how-to-play.png"
    width="260"
    alt="The how to prune card shown on the first visit"
  >
  <img
    src="https://raw.githubusercontent.com/Fatumayattani/prune/main/docs/images/grove-and-vote.png"
    width="260"
    alt="Result card with the leaderboard, today's grove and the vote on tomorrow's outline"
  >
</p>

![The post preview in the feed: the day's tree, its outline and your score](https://raw.githubusercontent.com/Fatumayattani/prune/main/docs/images/post-preview.png)

The leaderboard and grove here use sample players from a local test.

## How to play

1. **Tap a branch** to pick it. It and everything growing from it light up, and the hint line tells you how many leaves the cut would remove.
2. **Tap it again** to cut it. The branch falls onto the table and leaves a stump.
3. Keep going until **every leaf is inside the outline**. The outline flashes green, a chime plays, and your result appears.

**Undo** takes back the last cut. **Hint** makes the leaves that are still outside glow blue, for a 10 point penalty. The **?** button shows the rules again.

## Scoring

|        |                                                                                       |
| ------ | ------------------------------------------------------------------------------------- |
| Points | % of leaves kept, minus 5 for each cut over the target, minus 10 if you used the hint |
| ★      | The tree fits the outline                                                             |
| ★★     | ...within the target number of cuts                                                   |
| ★★★    | ...within 3% of the gardener's cut, without the hint                                  |

The **gardener's cut** is the hidden solution the outline was made from. Players can beat it.

## A week of trees

Every puzzle is generated from its date (UTC), so everyone gets the same tree. Puzzle #1 was 24 Nov 2026. Difficulty climbs through the week:

| Day       | Tree         | Starting target |
| --------- | ------------ | --------------- |
| Monday    | Oak          | 2 cuts          |
| Tuesday   | Ash          | 2 cuts          |
| Wednesday | Aspen (gold) | 3 cuts          |
| Thursday  | Oak          | 3 cuts          |
| Friday    | Ash          | 4 cuts          |
| Saturday  | Aspen (gold) | 4 cuts          |
| Sunday    | Oak          | 5 cuts          |

Cuts the outline doesn't need are dropped, so the real target can come out lower, but it's always at least 2.

## Community

- **One official result a day.** Your first finish counts; later rounds are practice.
- **Daily leaderboard.** Players with equal points share a rank.
- **Streaks.** Days in a row show as subreddit flair: 🌱 N-day pruning streak.
- **Today's grove.** The top players' pruned trees, side by side. It only appears once you've finished, so it can't spoil the puzzle.
- **Share in comments.** Posts your result on the day's post, written by the server from your saved score.
- **Vote on tomorrow's outline.** Finishers pick between three outlines for tomorrow's tree. The most votes wins when the new day starts.
- **A new post every day.** A scheduled job posts each puzzle just after midnight UTC, and the post preview shows the tree and who has played.

## How it works

**Puzzles.** `src/shared/puzzle/daily.ts` grows the day's tree with a seeded generator, prunes it in secret, and traces the pruned silhouette to make the outline (`silhouette.ts`): stamp the leaves onto a grid, grow the edge by a margin, trace it, then smooth and simplify. Different hidden prunings of the same tree give the outlines for the vote. Cuts the outline doesn't need are removed from the solution.

**Fair scores.** The client sends only the puzzle number, the branches it cut and whether it used the hint. The server rebuilds the same puzzle from the shared code, replays the cuts, and scores them itself.

**Storage.** Everything lives in Devvit's Redis:

| Key                                 | Holds                                      |
| ----------------------------------- | ------------------------------------------ |
| `results:<puzzle>`                  | Each player's official result              |
| `board:<puzzle>`                    | Leaderboard (sorted set of points)         |
| `cuts:<puzzle>`                     | Top players' cuts, for the grove           |
| `player:<userId>`                   | Last puzzle solved, streak, best streak    |
| `votes:<puzzle>`, `voters:<puzzle>` | Outline vote tally, one vote each          |
| `variant:<puzzle>`                  | The outline locked in for the day          |
| `post:<puzzle>`                     | The day's post, so it's never posted twice |
| `shared:<puzzle>`                   | Who has shared a result in the comments    |

**Lightweight preview.** The feed preview is a flat 2D sketch drawn from a small JSON payload. three.js only loads when you tap Play.

## Project layout

```text
src/
  shared/       Code the client and server both run
    tree/       Tree generator, cutting, undo history
    puzzle/     Daily puzzles, outlines, scoring, stars, sketches, vote choices
  server/       Devvit server: scoring, leaderboard, streaks, posts, votes
  client/       The game (three.js), the post preview, sounds
public/         game.html, splash.html, bark and leaf textures
devvit.json     App config: posts, menu item, scheduled job, permissions
```

## Running it

You need Node 24 or newer and a Reddit account with [Reddit Developers](https://developers.reddit.com/) set up.

1. Install dependencies.
```bash
npm install
```

2. Log in to Devvit.
```bash
npx devvit login
```

3. Run it on your test subreddit. This builds, uploads and installs the app there, and rebuilds when files change.
```bash
npm run playtest
```

4. On your test subreddit, open the `...` menu and choose **Post today's Prune**.

## Tests

```bash
npm test
```

This runs type checks, the Biome linter and formatter, the unit tests (Node's built-in test runner) and a full build. The tests cover the tree and cutting, scoring and stars, 120 days of generated puzzles, the outline vote, and the server against an in-memory Redis.

## Tech

Devvit Web, three.js 0.187, TypeScript, esbuild, Biome, `node:test`.

## Credits

The tree generator, bark and leaf textures and leaf wind shader are adapted from [EZ-Tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck (MIT). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE) © Fatuma Yattani
