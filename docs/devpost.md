# REDEYE: Devpost draft

**Tagline:** Every deadline is a train, and they all leave tonight.

## In two sentences

**The problem.** Hackathons, applications and scholarships keep opening and expiring while I sleep, so I stay up trying to catch all of them, and the feed takes the hours that are left.

**The solution.** REDEYE makes that night playable, then makes me solve it: choose the one thing that has to survive the night, sleep, and find it still there in the morning.

## Links

- Play it: https://redeye-gamma.vercel.app
- Backup copy, with the local Dispatcher only: https://aquatichan.github.io/lastlight/
- Code: https://github.com/aquatichan/lastlight

The repository keeps the name of the first concept, LASTLIGHT.

## What it does

It's 11:48 PM. Every opportunity is a train leaving now, and you run along the roofs. A night takes a little over two minutes.

You ship a train by riding it from the tail to the engine. Join partway, or trip over a notification, and it's only half done. The whistle launches you, and you pick the next train in the air. Red trains uncouple behind you. Notifications trip you. If you fall, the Reel train catches you and pays a little, while the clock runs four times faster.

You also get tired. Your eyelids close in, your hearing goes dull, and your score is multiplied by 0.4 if you never sleep. The cure is the blue Sleeper. It carries three upcoming trains, and you can dive into one hatch. The other two leave. You wake up beside the one you picked, rested, and it's worth triple.

You can play Tonight, which is the same night for everyone, or type what's on your own plate and run that.

## How to play

| | Jump | Dive |
|---|---|---|
| Keyboard | Space. Hold it after a launch to float | Down |
| Touch | right side of the screen | left side |

If you only have a minute: press Run tonight's line, jump the first notification, and dive into a hatch on the blue train. Then open Make it your night and type a real list.

## The AI Dispatcher

The Dispatcher is Gemini 3.5 Flash-Lite, called from a serverless function that is the only code able to read the key. It works at three points in a night:

1. **Your Night.** It turns free text into the night's trains, each with a size, an urgency and a stake, and writes the video titles that tempt you.
2. **The last act.** At 1:32 AM on the game clock it reads what you shipped, dropped, slept for and scrolled through. It plans the final stretch around that and gives its reason.
3. **The morning note.** It's written at 5:18 AM, so it's ready when the sun comes up.

The model proposes and the engine checks. Gemini returns trains and words, never coordinates. The simulation decides where everything goes, with gaps it knows can be jumped, so a strange reply can make a strange night but not an impossible one.

It fails in the open. Every reply is validated and clipped. If Gemini is slow or busy the game retries within a time limit, and a rules-based local director fills in through the same format, so a missing key or a rate limit never stops a run. A lamp under the score says GEMINI LIVE or LOCAL, and the ending says who wrote the note.

## How I built it

TypeScript, Vite, Canvas 2D and Web Audio, with no game engine or UI framework. The art is drawn in code and the sound is synthesized. The site runs on Vercel, with a static copy on GitHub Pages.

- **GPT** was the sparring partner for the first concept, LASTLIGHT.
- **Claude Code (Anthropic)** argued against that concept, proposed alternatives, and then wrote the code, art, sound and tests for the one I picked. I set the direction, played the builds and sent back notes.
- **Gemini** is the Dispatcher inside the game.

The simulation is separate from the drawing, so a bot can play whole nights in milliseconds through the same inputs a person uses. The tests check that a careful player never has to touch the feed, even on the harshest plan the format allows, and that never sleeping loses.

## What went wrong

The best bug was about the point of the game. On some dates a long train ran directly above the first Sleeper, and players rode over it without a chance to choose. Averages across random seeds looked fine. Testing real calendar dates with a deliberately clumsy player showed it: across 40 dates, that player got to sleep in 475 of 1,000 runs. After the fix it was 999.

My own playtest found that full fatigue closed the screen to a slit I couldn't read. Eyelids now stop outside a band that always holds both roofs. A script plays a night with no sleep and checks the pixels to confirm that no notification is ever covered.

## What I learned

I built a game about catching everything, and the version that felt right was the one where you choose what to lose.

## Judging criteria

| Criterion | Where to look |
|---|---|
| **Works, 40%** | Playable in a browser with nothing to install, on keyboard or touch, in portrait or landscape. It keeps working with Gemini switched off. The test suite plays full nights |
| **AI Execution and Craft, 30%** | Gemini writes the content of the night and answers how you played, with its reasons on the ending screen. Structured output, validation, retries and a labeled fallback. The art and sound are all made in code |
| **Speed and Scope, 20%** | One mechanic taken all the way: one night, three places, one choice that matters. The commit history shows it built in a single night |
| **Demo Clarity, 10%** | The first notification has a sign that teaches the jump, and the Sleeper gets a sign, a chime and a slow beat. The idea fits in one sentence: every deadline is a train |

## AI use disclosure

- Code, art direction, synthesized sound, tests and drafts of this text were made with Claude Code, under my direction.
- GPT was used for early concept discussion.
- Gemini generates trains, titles and notes while you play. Text typed into Your Night is sent to Google's Gemini API to do that. This app doesn't store it.
- The demo video's narration is synthetic speech from the open Kokoro-82M model (voice `am_michael`), not a live recording.
- The video was recorded in the game's demo mode, which replays Gemini's saved answers to two fixed nights. The live site asks Gemini every time.
