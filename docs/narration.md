# Demo narration

- Audio: [`narration.mp3`](narration.mp3), 75 seconds, 192 words
- Captions, timed to that audio: [`narration.srt`](narration.srt)
- Voice: synthetic. Kokoro-82M, an open text-to-speech model (Apache 2.0), with its stock voice `am_michael` at 0.93 speed. It isn't a recording of anyone on the project.

The video should say the narration is synthetic, on screen or in its description.

## Script

This is the text the audio was made from. The title is spelled the way it's said.

```text
Every night, while I'm asleep, something expires. An application. A hackathon. A scholarship. So I stay up to catch it, and the feed eats the hours I saved.

This is Red Eye. Every deadline is a train, and they all leave tonight.

You run along the roofs. Ride one to the engine, and you ship it. Take too long, and the cars let go behind you.

Fall, and the feed catches you. It even pays you a little. But down here, the clock runs four times faster.

The night has a Dispatcher, and it's Gemini. It reads what I shipped and what I dropped, then plans the last stretch around it. If Gemini can't answer, a local dispatcher steps in, and the night keeps moving.

Then the blue train comes. Pick one thing, and close your eyes. The others leave. When you wake up, the one you picked is still there, and you can run again. Here, sleep is a move.

You can type in your own list, too, and the Dispatcher builds the whole night from it.

At six, the sun comes up, and there's a note waiting.

One more night?
```

## Shots

| Time | Line starts | Shot |
|---|---|---|
| 0:00 | Every night, while I'm asleep | Title screen. The split-flap letters turn over to REDEYE, with the moon clock behind them |
| 0:12 | This is Red Eye | Press Run tonight's line. The ROOFTOP LINE sign drops in |
| 0:18 | You run along the roofs | Jump the first notification, reach the engine, launch. On "let go", a red train uncoupling behind the runner |
| 0:26 | Fall, and the feed catches you | Miss a gap on purpose. The drop slows, then THE FEED CAUGHT YOU and the clock spinning |
| 0:35 | The night has a Dispatcher | High Bridge. Start on the GEMINI LIVE lamp under the score, then the Dispatcher's line at the Last Coast |
| 0:50 | Then the blue train comes | THE SLEEPER sign, landing on the blue roof, diving into a hatch. Hold on the dark screen while the other names leave, then the wake up |
| 1:03 | You can type in your own list | Your Night. Type a real list and let the board flip to it |
| 1:08 | At six, the sun comes up | The 6:00 AM sign, the dawn, the tally flipping, the multiplier landing |
| 1:13 | One more night? | The morning note finished, cursor on One more night |

## Recording notes

- Record the Dispatcher and ending shots on [the Vercel build](https://redeye-gamma.vercel.app). The Pages copy has no server, so its lamp says LOCAL.
- The Sleeper's sign drops at about 12:30 AM on the game clock, 13 seconds in, and the train reaches you about 6 seconds later. The upper train ahead of it always ends just before it starts, so you can land on it from either track.
- Leave the game's sound in, about 12 dB under the voice. The music drops to a lullaby on the Sleeper, so "close your eyes" has space already.
- The times above come from the generated audio.
