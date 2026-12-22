# Video storyboard

The finished video is [`redeye-demo.mp4`](redeye-demo.mp4), 1920x1080 at 60 fps. Times on this page are narration times. In the finished file everything is 3.4 seconds later, because of the title card.

## How the finished video was rendered

Screen recording drops frames, so the video was drawn one frame at a time on a pretend clock, with the game's sound rendered on the same clock.

```bash
npm run dev
node scripts/render-demo.mjs frames out/frames 0 5088
node scripts/render-demo.mjs audio out/game.wav
python3 scripts/mix-demo.py out/game.wav docs/narration.mp3 docs/narration.srt out/mix.wav
```

ffmpeg then joins the frames and the mix. The mix keeps the game 18 dB under the voice, except on the Sleeper (12 dB) and at dawn (16 dB).

## Recording with demo mode

1. Open [redeye-gamma.vercel.app/?demo=1](https://redeye-gamma.vercel.app/?demo=1) in Chrome and make the window full screen. 1920x1080 works best. Leave the system's reduced-motion setting off.
2. Start the screen recorder with tab or system audio on.
3. Press Space. There is one second of black, then a title card for 3.4 seconds. Narration time 0:00 is when the card goes away.
4. Don't switch tabs. It ends on a card with the address, about 1:21 on the narration's clock. Stop recording there.
5. In the editor, put `narration.mp3` at the first frame after the title card. `narration.srt` uses the same clock.

Add `&voice=1` to play the narration along with the game, already mixed, and `&captions=1` to show the captions. That gives you a finished take from one recording: [redeye-gamma.vercel.app/?demo=1&voice=1](https://redeye-gamma.vercel.app/?demo=1&voice=1). Without it, set the game's sound about 12 dB under the voice.

R starts over and Escape leaves. Every other key and click is ignored. Nothing is saved, so your own best score and scarves are safe.

## What demo mode is

The nights are real: two fixed seeds, played by the bot from the tests through the same inputs a person has. The plan, the board and the morning note are answers Gemini gave to these exact nights on December 22, 2026. They are stored in [`src/demo/tape.json`](../src/demo/tape.json), so every take is the same. Because they are recorded, the lamp says GEMINI instead of GEMINI LIVE. At 0:44 the lamp goes to LOCAL and the local dispatcher speaks, using what it would have said about the same night.

Some things happen only here: the title and end cards, the words on the flap board before the title, the cuts between scenes, and a faster count at the end. The YOU NEED THE BLUE TRAIN prompt is left out, because the captions use that space. Say in the video's description that it uses demo mode with recorded Gemini answers. To show a live answer, record the pickup shot at the bottom of this page.

## Shots

| Time | Narration | On screen | By hand |
|---|---|---|---|
| 0:00.3 | Every night, while I'm asleep, something expires. | A blank flap board over the train yard | Title screen, nothing pressed |
| 0:03.7 | An application. A hackathon. A scholarship. | The board flips to each word as it's said | Add the words in the editor, or stay on the title |
| 0:06.9 | So I stay up to catch it, and the feed eats the hours I saved. | 11:48 PM, then 3:52 AM on "eats" | Stay on the title |
| 0:12.1 | This is REDEYE. | The title flips in | Reload, so the letters flip |
| 0:13.8 | Every deadline is a train, and they all leave tonight. | The title and its first line, then the ROOFTOP LINE sign | Click **Run tonight's line** at about 0:15.5 |
| 0:18.0 | You run along the roofs. | A clean first ride. DEMO VIDEO SHIPPED | Tap Space at the first notification |
| 0:19.8 | Ride one to the engine, and you ship it. | INTERVIEW PREP SHIPPED at 0:21.8 | Stay on until the engine |
| 0:22.8 | Take too long, and the cars let go behind you. | A red train. Two notifications slow the runner, and its cars go dark behind them | Land on a train with red trim and run into a notification |
| 0:26.6 | Fall, and the feed catches you. | UNCOUPLED, the slow fall, then the purple Reel at 0:27.2 | Press nothing when the car lets go |
| 0:28.8 | It even pays you a little. | Points tick up, and each one is worth less | Stay down |
| 0:31.0 | But down here, the clock runs four times faster. | The game clock goes from about 1:00 to 1:40 in under four seconds | Stay down, then hold Space to climb out |
| 0:35.0 | The night has a Dispatcher, and it's Gemini. | Cut to the High Bridge. The lamp under the score says GEMINI. Gemini's line starts at 0:37.3 | The bridge starts at 1:52 AM on the game clock |
| 0:38.2 | It reads what I shipped and what I dropped, | "I noticed you kept the fellowship open and switched it to a quick run." | Its line comes when the coast starts |
| 0:41.0 | then plans the last stretch around it. | The LAST COAST sign | The coast starts at 3:56 AM |
| 0:43.7 | If Gemini can't answer, a local dispatcher steps in, and the night keeps moving. | The lamp says LOCAL and the local line plays | Record this shot on the [Pages copy](https://aquatichan.github.io/lastlight/), which has no server |
| 0:50.1 | Then the blue train comes. | THE SLEEPER sign. FELLOWSHIP ships at 0:50.9, on the quick run Gemini gave it. Boots on the blue roof at 0:52.3 | Sleepers come at about 12:30, 2:26 and 4:16 AM. Drop to the lower track |
| 0:52.2 | Pick one thing, and close your eyes. The others leave. | Down the SCHOLARSHIP hatch at 0:54.3. Four other names drift off in the dark | Press Down over a lit hatch |
| 0:55.9 | When you wake up, the one you picked is still there, and you can run again. | Eyes open on a pink sky at 0:56.6, already on SCHOLARSHIP | Keep running |
| 1:00.5 | Here, sleep is a move. | SCHOLARSHIP WAITED FOR YOU, +3600, at 1:01.1 | Ride that train to its engine |
| 1:02.9 | You can type in your own list, too, | Your Night. The board flips while the list is typed | Title screen, **Make it your night**, then type |
| 1:05.0 | and the Dispatcher builds the whole night from it. | Gemini's board and its line | Press Enter |
| 1:08.7 | At six, the sun comes up, and there's a note waiting. | The last whistle, 6:00 AM, the counts, x1.5 for sleeping, then the note | Finish a night with at least one sleep |
| 1:12.9 | One more night? | The finished note, with **One more night** lit | Hold still |

A test (`tests/demo.test.ts`) plays the demo against the caption times and fails if a beat drifts off its line.

## Pickup shot: Gemini live

About ten seconds, to cut in at 1:03 or show at the end.

1. Open [redeye-gamma.vercel.app](https://redeye-gamma.vercel.app) and click **Make it your night**.
2. Type a list nobody could have prepared, such as something from tonight.
3. Press Enter and keep recording until the board flips a second time and a line appears. That second flip is Gemini. It usually takes 2 to 4 seconds, and a slow request can take 10.
4. Press **Board the train** and hold on the lamp. It should say GEMINI LIVE. If it says LOCAL, Gemini was slow, so take it again.
