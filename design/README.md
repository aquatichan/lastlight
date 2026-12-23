# Design work, 23 December 2026

This folder is separate from REDEYE, the game in the rest of this repository. REDEYE's build ignores it.

| Path | What it is | Where it lands |
|---|---|---|
| `DOCTRINE.md` | The design rules for FRONTIER, Atlas and Forge | All three |
| `frontier-dismissed/index.html` | The Dismissed poster, standalone. Open it in a browser, no server needed | Review here |
| `frontier-dismissed/app.patch` | The same poster and a doctrine pass inside the real app | `aquatichan/dismissed-innovateher`, branch `frontier-2026` |
| `frontier-dismissed/QA.md` | What broke, what was fixed, what is left | Review here |
| `atlas-s2/PLAN.md` | First ten seconds of Atlas S2 | Needs the Atlas repository |
| `forge/PLAN.md` | Forge rebuild | Needs the Forge repository |
| `tools/doctrine-check.mjs` | Tests any URL against the doctrine at four widths | Any project |
| `tools/first-ten.mjs` | Times the first ten seconds of any URL on a slow phone | Any project |

No repository on the account is named Atlas or Forge, and a code search found neither. Both plans say which parts are assumptions.

## Run it

```sh
node design/frontier-dismissed/poster.check.mjs
node design/tools/doctrine-check.mjs design/frontier-dismissed/index.html
node design/tools/first-ten.mjs https://example.com --press "Start" --out frames
```

The scripts need Playwright with Chromium.

## Try the patch in the real app

```sh
git clone -b frontier-2026 https://github.com/aquatichan/dismissed-innovateher
cd dismissed-innovateher
git apply ../lastlight/design/frontier-dismissed/app.patch
npm ci && npm test && npm run dev
```

The patch leaves the committed `docs/` build alone. The hosted demo will not change until someone rebuilds that folder.
