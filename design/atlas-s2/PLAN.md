# Atlas S2: the first ten seconds

**Status: plan only.** I could not find Atlas on the account, so nothing here describes its current behaviour. Three working assumptions:

- S2 means season 2, and most arrivals never saw season 1.
- Atlas runs in a browser and people arrive from a shared link, often on a phone.
- There is a map-like or explorable main surface. If that is wrong, keep the timings and change the nouns.

Three blanks decide most of this. Fill them in first:

| Blank | Meaning | Test |
|---|---|---|
| **The S2 thing** | The one object that is new this season | A stranger can point at it |
| **The first move** | One press or drag on that object | It needs no instruction longer than four words |
| **The first win** | What visibly changes because of the move, and stays changed | You could screenshot before and after |

## Second by second

### 0 to 1s: "Something is here"

- **Sees:** the S2 thing, large and centred on a flat field. One line under it says what this is. No logo animation or season banner.
- **Does:** nothing yet.
- **Feels:** this is a real place, and it loaded.
- **Likely failures:** a blank screen while the whole world downloads. A spinner. A "Welcome to Season 2" dialog. A sign-in wall.

### 1 to 3s: "I can touch it"

- **Sees:** the thing shows it can be moved by moving once, 6 to 10px, at about 1.5s. A label of up to four words names the first move.
- **Does:** makes the first move, anywhere on the thing.
- **Feels:** it answered me.
- **Likely failures:** three buttons of equal weight. The press arrives before the code does and is lost. The label says "Explore" or "Get started". A cookie or sound prompt covers the thing.

### 3 to 10s: "I did that"

- **Sees:** the first win by second 6 and its consequence by second 8, such as a region that opens or a route that draws. Then exactly one next move.
- **Does:** makes a second move without being told how.
- **Feels:** I know what this is for, and I have started something.
- **Likely failures:** the win is a toast or points that change nothing on the surface. A tour interrupts the second move. Sign-up appears as the reward. Season 1 terms appear without a meaning. Reloading loses the win.

## Fixes, ranked

Impact and effort are my estimates until the code is open. Effort: S is under half a day, M is one to two days, L is more.

| # | Moment | Fix | Impact | Effort |
|---|---|---|---|---|
| 1 | 0s | Open straight onto the S2 thing. Move sign-in, season news and settings behind the first win | High | S |
| 2 | 1s | Put the thing's first frame in the HTML as SVG or a small image under 40 KB. The live version replaces it in the same position | High | M |
| 3 | 1 to 3s | Catch presses from the first paint and replay the last one when the code is ready. Show a pressed state within 100ms either way | High | S |
| 4 | 3 to 6s | Make the first move impossible to get wrong. Any press on the thing counts, and the nearest valid target takes it | High | M |
| 5 | 6s | Show the win on the surface itself, permanently. Cut the toast | High | M |
| 6 | 1 to 3s | Leave one action on screen. Everything else goes under one More control | Medium | S |
| 7 | 6 to 10s | Keep the first win in local storage. A reload at second 10 returns to it | Medium | S |
| 8 | 8s | Offer one next move, placed where the win happened | Medium | M |
| 9 | any | Explain each season 1 term where it first appears, in one clause, or replace it | Medium | S |
| 10 | 0s | For returning players, open where they stopped with one line on what S2 added | Medium | M |

Start with 1, 3 and 6. They mostly remove or reorder things, so they can ship in a day and show what is left. Fix 2 is next if the first paint is still over a second.

For fix 2, hold the paint for a font only if the thing is drawn in that font. The Dismissed poster needed that hold to stop a visible snap, and it cost about 0.3s.

## Acceptance: under a minute, on a phone

Use a private window on mobile data, with someone who has not seen S2 if possible.

1. Open the link and count "one". The S2 thing is on screen and no dialog is.
2. Press it straight away. It reacts to that press.
3. By six seconds, something on the surface has changed because of you.
4. Ask "what did you just do?" The answer names the thing, not a button.
5. Reload. The change is still there.
6. Turn on reduced motion and repeat steps 1 to 3. The result is the same without the movement.

One "no" is a fail. Then run the numbers:

```sh
node design/tools/first-ten.mjs <atlas url> --press "<first move>" --out frames
```

| Measure, slow 4G phone | Limit |
|---|---|
| First pixels | 1.0s |
| First control on screen | 1.5s |
| Main content settled | 2.5s |
| Layout shift | 0.02 |
| Press to visible change | 100ms |

These limits are reachable. REDEYE, the game in this repository, gets first pixels at 0.43s with zero shift on the same test. The recorder presses real buttons, so a canvas-only surface needs step 2 checked by hand.

## First hour with the Atlas repository

1. Run the recorder on the live S2 and save the frames as the "before".
2. Fill in the three blanks from what is really there.
3. List everything that appears before the first move, and mark each one keep, after the win, or delete.
4. Ship fixes 1, 3 and 6, then record the "after".
