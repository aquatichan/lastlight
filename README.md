# REDEYE

A night of deadlines, played on the roofs of moving trains.

**The problem.** Hackathons, applications and scholarships keep arriving and expiring while Aaron sleeps, so he stays up trying to catch all of them, and the feed takes the hours that are left.

**The solution.** REDEYE makes that night playable, then makes you solve it the way he does: triage, pick the one thing that has to survive the night, and sleep, because it will still be there in the morning.

## How it plays

It's 11:48 PM. Every opportunity is a train leaving now, and you run along the roofs.

- **Amber trains** are opportunities. Run from the tail to the engine without a stumble to ship one. Join partway, or trip over a notification, and it's only half done. The whistle launches you, and you choose the next train in the air.
- **Red** means a deadline. Cars uncouple behind you, and a stumble can leave you on one.
- **Notifications** sit on the roofs. Jump them or they trip you.
- **The violet Reel train** runs under everything. If you fall, the feed catches you. It pays, less each time, while the clock runs four times faster.
- **You get tired.** Eyelids close in from the edges and sound goes dull. A band holding both roofs always stays clear, and you never lose control.
- **The blue Sleeper** has hatches named after upcoming trains. Dive into one, lose the others, and wake up beside it, rested. A train you slept for is worth triple.
- At 6:00 AM your score is multiplied by how much you slept. With no sleep that's x0.4. The board counts each train once, by the best you did with it: shipped, half done or let go.

The night crosses three places. The Rooftop Line has the most notifications, the wind on the High Bridge carries your launches further, and the Last Coast is quieter with shorter fuses.

| | Jump | Dive | Pause | Mute | Restart |
|---|---|---|---|---|---|
| Keyboard | Space, W or Up (hold for higher; hold after a launch to float) | Down or S | P or Esc | M | R |
| Touch | right half | left half | button | button | pause menu |

**Tonight** is the same night for everyone until midnight UTC. **Your Night** builds the trains from whatever you type. Best scores, streak and unlocked scarves are kept in your browser.

## The AI Dispatcher

`api/dispatch.ts` is a serverless function and the only code that reads the Gemini key. It calls Google's Gemini API (`gemini-3.5-flash-lite` by default) three times a night:

| When | What Gemini gets | What changes in the game |
|---|---|---|
| Your Night, on submit | your list, as typed | every train, its size, urgency and stake, and the Reel titles written to tempt you |
| 1:32 AM, for the last act at 3:56 | what you shipped, abandoned and slept through | the final trains and Reel titles, plus a line saying what it noticed |
| 5:18 AM, for the ending at 6:00 | the whole night | the morning note |

Each reply has one shape: `{ trains: [{ label, kind, urgency, stake }], reel_titles, line, because }`. `because` is the evidence for the decision, and the ending screen lists all of them.

**Gemini sets intent and the engine sets geometry.** The model never returns positions. `src/sim/world.ts` turns a plan into track with bounded gaps and spaced hazards, so no reply can create an impossible jump.

**The game never waits.** Your Night is playable from a local parser immediately, and Gemini's version replaces it when it lands, even mid-run. The final act is requested before you reach the bridge, one whole place before it's needed, and the note is requested about 15 seconds before dawn. If either is slow, the browser keeps asking for as long as the answer could still be used. A note that arrives after the ending has started replaces the local one.

**The fallback** (`shared/director.ts`) is a rules-based director that returns the same schema through the same validation. A busy Gemini (503) gets two quick retries first. The fallback takes over when there is no key, on a timeout (9s for plans, 6s for the note), a rate limit, an upstream error or an invalid reply. A lamp under the score says `GEMINI LIVE` or `LOCAL`, and the ending says who wrote the note.

**Safety.** Replies are validated, clipped and drawn as text, never as HTML. Player text is passed as data, capped at 280 characters, and not stored by this app. Requests are limited per client and per instance, and other origins are refused. If someone types something that sounds like a crisis, the Dispatcher doesn't make a game of it.

### Is it live?

- `GET /api/dispatch` returns `{"dispatcher":"gemini"}` or `{"dispatcher":"fallback"}`. This only says whether a key is set.
- Every `POST` reply carries `x-dispatch-source`, and `x-dispatch-reason` when it fell back.
- The browser console logs each call with its source and time.

## Built with

- Claude Code (Anthropic) for design critique, code, art direction and tests
- Google Gemini API for the Dispatcher
- TypeScript, Vite, Canvas 2D and Web Audio, with no game engine or framework
- [Big Shoulders Display](https://fontsource.org/fonts/big-shoulders-display) (OFL)

All art is drawn in code and all sound is synthesised. The game has no image or audio files besides the icon. The only recordings in the repo are the demo video ([`docs/redeye-demo.mp4`](docs/redeye-demo.mp4)) and its narration, which is synthetic speech ([`docs/narration.md`](docs/narration.md)). `?demo=1` plays that video in the game itself ([`docs/storyboard.md`](docs/storyboard.md)).

## Run it

```bash
npm install
```

```bash
npm run dev
```

It works with no key. For live Gemini, copy `.env.example` to `.env` and set `GEMINI_API_KEY`. `GEMINI_MODEL` is optional.

### Hosting

| Host | Dispatcher | Set up |
|---|---|---|
| GitHub Pages | local only, there is no server | `.github/workflows/pages.yml` tests, builds and deploys every push to `main` |
| Netlify | live Gemini | import the repo and set `GEMINI_API_KEY`; `netlify/functions/dispatch.ts` wraps the same handler |
| Vercel | live Gemini | import the repo and set `GEMINI_API_KEY`; `api/dispatch.ts` runs as is |

```bash
npm test
```

The tests play whole nights with a bot that uses the same inputs a person has. Across dozens of seeded nights, plus the harshest plans the schema allows, they check that there is always a route that never touches the feed, that never sleeping loses, and that a clumsy first-timer can find and use the first Sleeper on every date.

With the dev server running, `node scripts/fair.mjs` plays a night without sleep in a real browser and checks the pixels: no notification may be covered, and the track must stay readable at full fatigue.

The demo script and the submission draft are in [`docs/`](docs).
