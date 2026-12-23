# Scrambled egg coach: MVP spec

Decisions as of December 22, 2026.

## Product

A mobile web app that talks a complete beginner through fluffy, diner-style scrambled eggs, watching through the phone camera.

| Decision | Choice |
| --- | --- |
| User | Has never cooked before |
| Scope | Ingredient check, crack and whisk, cook, review |
| Voice | Constant companion, in short sentences |
| Phones | iPhone (Safari) and Android (Chrome) |
| Build | Vibecoded, solo, starting now |
| Cost | $0, no billing account |

## Recipe

2 eggs, a pinch of salt, 1 tablespoon butter, nonstick pan, spatula, bowl, fork. Medium heat. Cook until no liquid egg remains.

## Cooking flow

The phone moves only once, before the heat goes on.

| Stage | Phone position | Coach watches for | Moves on when |
| --- | --- | --- | --- |
| 1. Gather | Counter, facing the workspace | Eggs, butter, salt, bowl, pan, spatula, fork | All seen, or user taps Next |
| 2. Crack and whisk | Same | Shell in bowl, streaks of white | Mixture looks evenly yellow |
| 3. Move phone | Propped beside the stove, angled down into the pan | Whole pan visible | User confirms |
| 4. Melt butter | Stove | Melting, foaming, browning | Butter melted and foaming |
| 5. Cook | Stove | Setting edges, need to stir, browning | No visible liquid egg |
| 6. Plate and review | Held over the plate | Color and texture | Coach gives one thing to try next time |

Every stage has a Next button, so a wrong guess never traps the user.

## Coach behavior

- One instruction at a time, under 15 words while the heat is on.
- Explain cooking words. A beginner may not know what “fold” means.
- Stop talking when the user speaks. Provide a mute button.
- If the view is unclear, say so and ask. Never guess.
- Never declare food safe. Tell the user to check that no liquid egg remains.

## How it works

- **Front end:** Next.js on Vercel. Camera and mic in the browser, one frame per second.
- **AI:** Gemini Live API (Gemini 4 Live) with proactive video on.
- **Server:** one route that issues temporary tokens, so the API key stays private.
- **Stages:** the app holds the current stage. The model requests a change by calling `next_stage()`.
- **Sessions:** turn on context window compression and reconnect with the current stage.
- **Storage:** none on a server for now.

## Safety and privacy

- Before the camera starts, say that video goes to Google and free-tier data can be used to improve its products.
- Adults only for testing.
- Remind users to keep the phone away from heat and splatter. The app does not watch for fire or injury.

## Build order

1. Today: cook eggs with AI Studio’s live camera and note what it misses or says too late.
2. Camera and voice working on one iPhone and one Android phone.
3. Stages and Next buttons.
4. Coaching prompt, tuned over repeated cooks.
5. Review screen and a recorded demo video.

## Done when

- 8 of 10 beginners finish without help from you.
- Browning warnings usually arrive while there is still time to act.
- Most testers say they would use it again.

## Not in version 1

Accounts, other recipes, a custom vision model, a skill map.

## Open risks

- The model may miss fast changes in the pan.
- A talkative coach may use up free limits sooner.
- Steam, glare and phone angle may hide the eggs.

## First build prompt

Paste this into your coding tool:

```
Build a mobile-first Next.js app that coaches a beginner through scrambled eggs using the Gemini Live API (gemini-4-live). Check the current official docs before writing API code. Step 1 only: a Start button that opens the rear camera and mic, sends 1 JPEG frame per second, and plays the model's voice. Keep the API key on the server and give the browser temporary tokens. Turn on proactive video and context window compression. Keep the screen awake. It must work in iPhone Safari and Android Chrome.
```
