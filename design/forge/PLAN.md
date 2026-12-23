# Forge: rebuild plan

**Status: plan only.** I could not find Forge on the account. I am assuming it is a tool where someone makes one thing at a time, works on it over several sessions and hands it off, and that it now has a dashboard shell with a side rail. Step 0 checks this. The visual system holds either way.

## The idea

Forge opens on the piece you are making. The list of your pieces is somewhere you go, and it is not wrapped around everything you do.

## Keep, kill, rebuild

| Keep | Kill | Rebuild |
|---|---|---|
| Data model, API and saved work | Side rail and top bar as a permanent shell | Home, which becomes your last piece |
| Existing URLs, redirected | Home dashboard: counters, recent activity, tips | Navigation, as three places |
| Keyboard shortcuts people use | Card grids of equal weight, chips, small labels, gradients | Status, as a word plus the colour of the piece |
| Working export code | Toasts for things visible on the piece | Empty, loading and error states, on the piece |
| Autosave, if it exists | Settings nobody changed in 90 days, if usage data exists | Create, as one field and one button |

## Information architecture

```
/            your last piece, or an empty bench on a first visit
/p/:id       Bench: one piece, centred
/shelf       Shelf: all pieces, one column, searchable
/p/:id/out   Handoff: the piece as its recipient will see it
```

The three places sit in one centred row above the work: **Shelf, Bench, Hand off**. Account, billing and settings go under **More**.

There is no side dashboard. One exception is allowed: **Compare**, which opens an earlier version beside the current one. It earns the space because both must be visible to judge a change. It opens on request, closes with Escape, and becomes a before/after switch below 900px.

Tools for the piece live in one row below it and change with the selection. The row shows five at most. The rest are in a command box opened with `/`.

## Visual system

The colours come from tempering: heated steel turns straw yellow and then blue. Straw means being worked and blue means finished.

| Token | Value | Job | Contrast |
|---|---|---|---|
| `--steel` | `#cfd8d3` | The field | |
| `--sheet` | `#f4f7f5` | The piece's own surface | |
| `--ink` | `#14211e` | Text and the main button | 11.4 on steel, 15.4 on sheet |
| `--quiet` | `#40524c` | Secondary text | 5.7 on steel, 7.7 on sheet |
| `--straw` | `#e8b93c` | Being worked. Fill only, with ink text | 9.0 under ink |
| `--blued` | `#1f4468` | Finished | 6.9 on steel, 9.3 on sheet |
| `--scale` | `#8f2b16` | Failed or destructive | 5.7 on steel, 7.7 on sheet |

Straw on steel is only 1.3:1, so it never marks an edge or an icon by itself. Status always has a word.

**Type:** Archivo variable, one family, self-hosted. Its width axis runs from 62 to 125.

| Role | Size / line | Width | Weight |
|---|---|---|---|
| Piece title | `clamp(44px, 8vw, 104px)` / 0.95 | 112 | 750 |
| Screen heading | 28 / 32 | 100 | 650 |
| Tools and buttons | 18 / 24 | 95 | 600 |
| Body | 17 / 26, 66 characters at most | 100 | 420 |
| Small, the floor | 14 / 20 | 100 | 480 |

**Space:** 4, 8, 16, 24, 40, 64, 104. Gaps inside a group stop at 16. Gaps between groups start at 40.

**Shape:** 4px corners on controls, square corners on the piece. There are no shadows except under Compare and the More menu: `0 12px 32px rgb(20 33 30 / .16)`.

**Motion:** press 90ms, close 150ms, open 420ms, all on `cubic-bezier(.16, 1, .3, 1)`. One authored moment: when a piece is finished, blue crosses it once from the edge last worked, in 700ms. Reduced motion shows the finished colour at once.

## Components

Eleven, and a twelfth needs a reason.

| Component | Notes |
|---|---|
| `Bench` | Centres the piece and owns its loading, empty and error states |
| `Piece` | The artifact. Selection happens on it |
| `ToolRow` | Five tools at most, set by the selection |
| `CommandBox` | `/` opens it and Escape closes it |
| `Places` | Shelf, Bench, Hand off, More |
| `ShelfRow` | Name at 28px, one status word, last touched. No thumbnail grid |
| `Button` | Main and plain |
| `Field` | Visible label, error in words underneath |
| `Status` | Word plus colour |
| `Compare` | The one side-by-side view |
| `Confirm` | For destructive actions that cannot be undone. Everything else gets Undo |

| State | On the bench |
|---|---|
| Empty | The outline of a piece with one field in it: "What are you making?" |
| Loading | The piece's title and outline from the last visit. A spinner only after 2s |
| Save failed | "Not saved since 14:02. Your work is still on this device." and a Retry button |
| Not found | "This piece was deleted or moved." and a link to the Shelf |

## Shipping order

Each step can ship alone and be turned off alone.

| Step | Ships | Done when |
|---|---|---|
| 0 | Nothing visible. Screenshot every screen, list every destination and run `doctrine-check.mjs` | Each screen is marked keep, kill or rebuild |
| 1 | **Bench flag.** `?bench=1` opens the last piece centred, with the rail replaced by a Shelf link. Same data and components | You can open, edit and save a real piece without the rail |
| 2 | Tokens and Archivo behind the flag. Delete gradients, chips, small labels and separators | The checker is clean on the bench |
| 3 | Shelf replaces the home dashboard | Any piece is two presses away or fewer |
| 4 | ToolRow and CommandBox | Every old toolbar action is reachable, checked against the step 0 list |
| 5 | Empty, loading, error and Undo states | Each one has been forced and photographed at 390 and 1440 |
| 6 | Hand off, then Compare | The recipient's view matches the bench |
| 7 | Flag on for everyone, old shell deleted two weeks later | No route imports the old shell |

**Ship step 1 first.** It is one route and one layout, it touches no data, and it answers whether people miss the rail before anything is rebuilt.

## Risks

| Risk | Guard |
|---|---|
| People who juggle many pieces lose speed | Add a "last five pieces" shortcut in step 1. Restore nothing until someone misses it |
| Features vanish with the rail | The step 0 list is the checklist for step 4 |
| Two shells drift apart | Freeze the old shell at step 2 and delete it on a date |
| Straw used as text or a border | Lint for `--straw` outside `background` |

## Open decisions

1. **What counts as a piece?** Recommended: the thing someone would hand to another person.
2. **Do people work on one piece or several in a session?** Recommended: design for one until step 1 shows otherwise.
3. **Does Forge need a dark theme?** Recommended: no, not in this rebuild.
