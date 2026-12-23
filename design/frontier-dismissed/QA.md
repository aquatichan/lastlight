# Dismissed: QA log

Checked in Chromium at 320, 360, 390, 768, 844x390, 1440 and 1920 pixels wide, with mouse, touch, keyboard and reduced motion. Not checked in Safari or Firefox, on a real phone, or with a screen reader.

## The poster

"Dismissed" stands as nine stretched letters. Each letter belongs to something a patient said. **Let her finish** opens the lines one by one until the word is gone. **Interrupt her** folds everything back. Pressing a line shows how a clinician reads it, with the guideline.

The readings and sources come from the app's `dismissals.ts`. The nine lines were written for the poster, and the app's extractor identifies all nine correctly, each as a different symptom type. `tests/poster.test.mjs` in the patch enforces that.

| Found | Fix |
|---|---|
| Pressing one letter could open its neighbour's line. The stretched letters had invisible hit boxes up to three rows tall | Letters no longer take presses, the row does. A test samples nine points in every row |
| The buttons were cut off below the fold | The poster includes its padding in its height |
| The longest caption pushed the word up on phones | The tallest caption is measured and its space reserved |
| On slow 4G the poster drew open, then snapped shut (layout shift 0.155) | Only the field shows until the font arrives, for three seconds at most. Shift is now 0.011 |
| The font was blocked when the file was opened from disk | Removed the standalone page's preload |
| The `i` was too wide to read as a letter | Narrowed to 40% of the column |
| Button hover used magenta, which is reserved for her words | Hover inverts the button |
| Nothing said the patient is invented | The ending says "This patient is fictional" |
| A double-click started and interrupted her at once | The second click is ignored |
| Links fell below the fold at 360px in the app | Smaller links under 380px |

## The app, before and after

| | Live branch | With the patch |
|---|---|---|
| Doctrine findings on the first screen at 320 / 390 / 768 / 1440 | 19 / 22 / 30 / 8 | 0 / 0 / 0 / 0 |
| Destinations in view on arrival | 11 in a side rail | 3 actions on the poster |
| Layout shift, slow 4G phone | 0.064 | 0.011 |
| First pixels, slow 4G phone | 1.34s | 1.66s |
| Tests | 27 pass | 30 pass |

The first pixels are later because the poster waits for its font. These are single runs on an uncompressed local server, so read them as a comparison and not as field numbers.

Bugs already in the app, fixed in the patch:

- The floating letter button covered **Download PDF** on phones. It now sits at the end of the page.
- **Quick exit** sat in the middle of the phone header. It is now at the right edge.
- Most controls were 36px tall. All are now at least 44px.
- An empty brief took a third of the desktop on every screen. The brief now has its own screen.
- Two background gradients were dead code because the CSS was invalid. They are deleted.

Also changed: the side rail became Note, When they say…, Brief and More. Source chips became links, visit chips became sentences, and middots are gone from the screens and the PDF. The three counters on the note screen were removed.

One doctrine finding remains. The Trends screen has a gradient, and it is the legend of the pain scale, so it stays.

## Left to decide or do

- The garden and teddy only show on windows 1720px or wider, because the rail they stood in is gone.
- One existing test checked for middots in visit lines. It now checks for "Told:" and "Tried:".
- `docs/`, the hosted build, needs a rebuild before the demo changes.
- `FRONTIER.md` discloses Codex and Muse. If this patch ships, it has to disclose Claude Code too.
