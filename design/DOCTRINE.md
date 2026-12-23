# Doctrine

One page, one thing. A stranger should be able to describe the screen an hour later in a sentence, and the sentence should be about the subject, never the layout.

## Do

1. **Put one artifact in the centre.** It takes at least half the height of the first screen. If two things compete, one of them belongs on another screen.
2. **Rank by size and position.** Boxes, shadows and tinted panels are what you reach for when size and position have failed.
3. **Leave the space empty.** The field around the artifact stays blank, with no texture and no second idea.
4. **Make the artifact the interface.** Touching it has to change what it says. In Dismissed, opening a line takes a letter out of the word and gives it back to her sentence. If an effect could be removed without losing meaning, remove it.
5. **Give every colour one job.** In Dismissed, magenta is her words and dark plum is everything the record says. Buttons do not borrow magenta because it looks good.
6. **Use the product's real words.** Poster copy comes from real content and is tested against the real code where that is possible. Fiction is labelled as fiction on the same screen.
7. **Name buttons for what happens.** "Let her finish", "Interrupt her", "Close the chart".

## Banned

| Banned | Do this |
|---|---|
| Decorative blobs and gradients, purple and blue above all | One flat field. A gradient that is a measured scale, such as a pain legend, is data and may stay |
| A small label above a heading | Delete it. If the heading needs help, rewrite the heading |
| Pills, chips and badges | A word in a sentence, or underlined text if it is a link |
| `·`, `•` or `\|` between facts | A comma, a full stop or a new line |
| Link-farm footers | One sentence, or nothing |
| Side rails and dashboard shells | Up to three steps in a row above the work, and one More menu |
| Floating buttons over content | Put the button where the reader finishes |

A side panel needs a written case: people compare it with the artifact while editing, and it stays closed until they ask for it.

## Floor

- Text contrast is 4.5:1, or 3:1 at 24px and up. Tap targets are 44px. Nothing scrolls sideways at 320px.
- Everything works by keyboard with a visible focus ring. Hover never holds anything a finger cannot reach.
- Reduced motion goes straight to the result. Opening may take 420ms and closing takes 150ms.
- If a script or font fails, the content is readable.
- The first press changes the screen within 100ms, and layout shift stays under 0.02.

`tools/doctrine-check.mjs` tests the banned list, contrast, tap targets and sideways scroll. It cannot tell whether the artifact is any good. A person looks at it for that.
