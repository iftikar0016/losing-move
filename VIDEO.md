# The film

`video/losing-move.mp4`: 101 seconds, 4K, 24 frames a second, captions in the picture. `video/losing-move-1080p.mp4` is the same film, smaller. `video/losing-move.srt` holds the captions as text.

A miniature town, told like a stop-motion film. The town is a model, but what it shows is real: the Sentry screens, the page, the command and every number come from the recorded runs.

## What happens

Times follow the music, which runs at exactly 110 beats a minute.

| Time | Picture | Narration |
|---|---|---|
| 0:00 | A cottage under a big moon. Inside, a cake, a card that says "breakfast at 8:00!", and an empty chair. | Tomorrow morning, a little girl turns six. Her mother promised to be home by eight. |
| 0:09 | The departures board flips to CANCELLED, on the beat. | Then came the storm. Maya has three hundred dollars, and an AI agent, with one night to get her home. |
| 0:17 | The same board becomes the agent's trace. Each step flips to OK. | It searches for flights. It holds a seat. It puts her on a plane. |
| 0:25 | 08:20. The candles are out and the chair is still empty. | And she gets home too late. |
| 0:28 | The losing step in Sentry: `status ok`. Then the whole trace, hung over the town like a drive-in screen. | Every step said OK. So which one lost the night? |
| 0:33 | The real command loads the run. The four steps leave the screen, land, and become houses. | Losing Move opens the trace from Sentry, like a saved game, and plays on from every step, forty times. |
| 0:39 | Windows light in time with the music, and every light flies home. | Each window is one replay. If it's lit, she made it home. |
| 0:46 | The music stops. The last house has seven lights, then none. | Step three. It held a seat on a reliable flight. Then boarded the other one. |
| 0:52 | 49 of 80 windows, then 19. | Before that choice, forty-nine of eighty replays got her home. After it, nineteen. |
| 0:59 | The board runs backwards. On the real page, someone takes over and buys the seat. | So go back. Take over, from that exact moment. Buy the seat. |
| 1:04 | The other plane, at sunrise. The door opens. Breakfast. | And she's home for breakfast. |
| 1:10 | What the replays did next, then the line that was added to the agent's instructions. 61% becomes 86%. | Most of the winning replays did just that. So the agent was told to copy them. Sixty-one percent of nights became eighty-six. |
| 1:21 | The conversation in Sentry, down to `verdict: losing_move`. | And the verdict goes back into Sentry, right beside the run. |
| 1:27 | The page, which turns into the town it was drawn from. Sunrise, and the balloon lets go. | Every step said OK. Now you can see which one didn't. |

## How it is made

Every frame is drawn from the clock alone, so any moment can be rendered on its own.

| File | What it does |
|---|---|
| `video/src/film.js` | The timeline: every shot, camera move and light, tied to the bars of the music. |
| `video/src/stage.js` | The camera. Each frame averages 80 to 192 exposures, which gives real depth of field, motion blur and soft shadows. |
| `video/src/kit.js`, `flap.js`, `fly.js`, `ice.js` | The props: paper houses, peg dolls, the split-flap board, planes, cotton clouds, the frozen road. |
| `video/src/scenes/` | The sets: street, breakfast room, airport, above the clouds, the 120 nights. |
| `video/src/type.js` | Captions, numbers and pen strokes. |
| `video/sound/mix.py` | The soundtrack. The effects are made from scratch and placed by the same clock. |
| `video/assets/` | Captures of Sentry and of the page, and the command's own output. |

## Make it again

```
cd video && npm install
node sheet.mjs out 10,20,30          # look at a few moments
node master.mjs out/master 2 64 2    # render everything in 4K, about half an hour on an M6
sh finish.sh out/master              # add the sound and write the two films
```

The soundtrack needs the music file, which is not included. `video/sound/mix.py` says where it looks for it.

## Text for the upload

**Title:** Losing Move: every step said OK. Which one lost the night?

**Description:**

> An AI agent had one night to get Maya home for her daughter's sixth birthday. It failed, and its trace was perfectly green.
>
> Losing Move opens a failed agent run from its Sentry trace like a saved game, plays on from every step, and finds the one that lost it. Then you can take over from there.
>
> The runs, the replays and the numbers are real. The storm is invented.
>
> Made for the DEV Sentry Agent Tracing Challenge. Music: "Amalgam" by Rockot. The narrator is a synthetic voice.

**Thumbnail:** `images/thumbnail.jpg`. The captions are already in the picture, so `losing-move.srt` is only needed for translations.

## Credits

Music: "Amalgam" by Rockot. The narrator is a synthetic voice (Gemini TTS). Fonts: Overpass and Gaegu.
