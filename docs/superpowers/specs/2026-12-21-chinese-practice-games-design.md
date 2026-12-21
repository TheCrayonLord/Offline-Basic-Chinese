# Chinese practice games — design

Date: 2026-12-21

## Intent

A game for practising basic Mandarin on an iPhone, playable with no signal
(commute, flights). The owner explicitly does not want flashcards with a
score on top: understanding Chinese should be the action you take to play.
Three games live in one app behind a menu, sharing one word list and one
progress record.

## Goals

- Works fully offline on an iPhone after the first load.
- Three distinct games, chosen from a menu: Noodle Stall, Falling
  Characters, Journey.
- A word practised in one game counts as practised in the others.
- Sessions of 2–5 minutes, one-handed, portrait.
- No account, no server, no tracking. Progress stays on the phone.

## Non-goals

- Handwriting, stroke order, typing pinyin.
- Traditional characters (simplified only).
- Grammar lessons or explanations beyond a one-line hint.
- Android or desktop polish (it will run there, but is not tuned for it).
- Syncing progress between devices.

## Anti-goals

- Any game that reduces to "see card, pick one of four, next card" with
  decoration. If a mode feels like that in play, it has failed.
- Punishing mistakes so hard a beginner quits. Losing a round costs the
  round, never saved progress.

## Constraints

- No Mac is available, so no native app. Built here on Linux.
- iPhone Safari, installed to the Home Screen.
- Audio must work offline with no bundled recordings.

## Approaches

**How it reaches the phone**

1. Web app added to the Home Screen (chosen). Opens full-screen, caches
   itself for offline use, needs no Mac, and can be built and tested in
   this environment. Cost: must be served once over HTTPS from somewhere;
   iPhone can clear stored data for web apps unused for a long time.
2. Native Swift app. Best feel and most durable storage, but needs a Mac,
   Xcode and a developer account. Ruled out by the constraints.
3. Wrapped web app (Capacitor). Same Mac requirement as 2 for no gain yet.

**What kind of game**

Three were sketched (stall, arcade, journey) with the stall recommended.
The owner chose to have all three in one app with a menu.

**How the three fit together** (builder's call, made here)

1. One app, shared core, three game modules (chosen). One word list, one
   progress store, one audio helper; each game is a screen that asks the
   core for words and reports results back.
2. Three separate apps. Triples install and loses shared progress.

## Decided by the owner

- iPhone, offline.
- Basic Chinese.
- More game than flashcards.
- All three games in one app, with a menu to choose.

## Calls made by the designer (owner has seen 1–4 in conversation, not objected)

1. Home Screen web app rather than native.
2. Level (owner's answer): some familiarity with Mandarin, Duolingo
   score about 14, i.e. knows common greetings, numbers, family and food
   words but is still a beginner. Content (owner asked for more words):
   about 300 words, simplified, with pinyin (tone marks) and English:
   all of HSK 1, about 120 of the most useful HSK 2 words, and roughly 30
   everyday food and stall words (面, 碗, 饺子, 包子 and similar).
   Because the owner already knows some words, the first three sets are
   open from the start, and a word answered correctly the first time it
   is ever met skips the taught introduction and starts at strength 3,
   so known words get out of the way quickly.
3. Audio: the phone's built-in Chinese voice (Web Speech synthesis,
   `zh-CN`). Cannot be tested here; needs a check on the real phone.
   Sound is the intended way to play, but silent play (muted, or no
   Chinese voice found) must work: listening tasks are swapped for reading
   tasks (see the character, choose the meaning or item), and tone tasks
   are skipped entirely, never shown with the tone marks that would give
   them away. Every Journey stage must be passable silent. The app says
   once that tone practice needs sound.
4. Progress saved on the phone only.
5. Stack: TypeScript, Vite, no UI framework; DOM for menu and stall,
   canvas for falling characters. Vitest for logic, Playwright (iPhone
   viewport, offline mode) for end-to-end. Service worker precaches every
   asset; no network requests at runtime. System fonts only (PingFang SC
   is on every iPhone).
6. Build order: core + menu + Falling Characters, then Noodle Stall, then
   Journey. Each step ships playable.

## Look (owner's decisions)

Warm street-market feel. No emoji used as art anywhere: everything is
original drawn vector artwork in one stylised look, like paper-cut market
posters: flat shapes, thick dark outlines, a small palette of cream, ink,
red, mustard, jade and dusk blue. The emoji in the sketches in this
document are placeholders for that artwork. Pinyin shows only after a
mistake by default.

## Shared core

**Words.** A single data file. Each word: id, characters, pinyin, English,
tags (theme such as food/number/family/time/place/verb), and optional
stall data (emoji icon, measure word, price) for items that can be
ordered. Words are grouped into 12 themed sets of about 25, matching the
12 Journey stages; the first three sets are open from the start.

**Unlocking and first meeting.** The core is the only authority on which
words are in play. Two things open words: passing a Journey gatekeeper
opens the next whole set, and buying a stall menu item opens that one
word early. From the open words, the core introduces at most six new
ones per session. In the first three sets a new word is met untaught
once, as a check: right means it is treated as known; wrong means it is
taught next time. Beyond those sets a word is never tested cold. A
taught first appearance is inside the game rather than on a card: the
character appears with its meaning or icon and is spoken, and the player
makes the obvious move (in Falling, the new character falls slowly,
labelled, as the only match; at the stall, the new menu button pulses
with its icon and the first customer orders just that; on the Journey,
a villager hands you the item and names it). Only after that does it
enter normal play.

**Progress.** Per word: a strength level 0–5, last seen, and next due.
A correct use raises the level and pushes the due date out (minutes →
1 day → 3 → 7 → 21 days); a miss drops it two levels and makes it due
now. Each game asks the core "give me N words to use", and gets a mix of
due words, weak words and at most six new ones per session. Stored in
localStorage under one versioned key. Also stored: streak (days played),
coins and stall upgrades, journey position, high scores, settings.

**Audio.** `say(word)` using the Chinese system voice, slightly slowed.
Unlocked by the first tap, as iPhone requires. A mute switch in settings.

**Menu.** App name, streak, three large cards (one per game, each with
its own best score or progress), and a small "words" page listing every
unlocked word with its strength, tappable to hear it. Settings: sound,
show pinyin (always / on mistake / never; default on mistake), reset.

```
┌──────────────────────┐
│ 学中文         🔥 4   │
│                      │
│ ┌──────────────────┐ │
│ │ 🍜 Noodle Stall  │ │
│ │ Day 3 · ¥46      │ │
│ └──────────────────┘ │
│ ┌──────────────────┐ │
│ │ ⬇ Falling        │ │
│ │ Best 1,240       │ │
│ └──────────────────┘ │
│ ┌──────────────────┐ │
│ │ 🗺 Journey       │ │
│ │ Stage 2 of 12    │ │
│ └──────────────────┘ │
│   Words 34/300   ⚙   │
└──────────────────────┘
```

## Game 1: Falling Characters

Characters fall from the top in three lanes. A prompt at the bottom is
either spoken (speaker icon, tap to replay) or shown in English. Tap the
falling character that matches before it reaches the line. Right: it
pops, combo grows, score rises. Wrong tap or a matching character
landing: lose one of three lives and the answer is shown with pinyin for
a beat. Speed and number of characters on screen rise slowly. A run ends
at zero lives; score and best are shown, plus the words missed.
Every third prompt is a tone prompt: the same syllable falls with
different tone marks and you tap the one you heard.

## Game 2: Noodle Stall

You run a street stall, one day at a time. A day is 6–10 customers.

- A customer arrives and orders in Chinese, spoken and written, e.g.
  "两碗面，一杯茶". A patience bar drains.
- You tap menu items onto a tray (tap again on the tray to remove) and
  press serve. Exactly right: paid in full plus a tip scaled by patience
  left. Wrong: the customer repeats the order with pinyin shown, you get
  one more try for half pay, then they leave.
- Menu buttons show character plus icon at first; once a word reaches
  strength 3 its icon disappears and only the character remains.
- Between days, coins buy new menu items (new words) and stall upgrades
  (longer patience, bigger tray).
- Customer types are introduced over days and bring new language:
  plain orders (food, numbers 1–10, measure words 个/碗/杯), paying (the
  customer hands over money, you tap the right change: 块, larger
  numbers), greetings and thanks you answer by tapping the right reply,
  "not that" orders (不要), family groups (爸爸要…, 妈妈要…), and time
  ("三点来" pre-orders you must have ready at the right clock time).
- Three missed customers in a day ends the day early; coins earned are
  kept.
- Rush hour: an optional endless mode with short orders and fast
  patience, for a high score.

## Game 3: Journey

A path of 12 stages from village to city, each stage 5 encounters and a
gatekeeper. To avoid being flashcards in costume, each encounter type is
a different kind of task with a different input:

- Signpost: a fork with two or three signs in characters; you are told in
  English where you want to go; pick the road.
- Eavesdrop: hear a word or short phrase, then tap the picture or
  meaning among several on the scene.
- Tone bridge: planks labelled with the same syllable in four tones; hear
  it and step on the right plank, several in a row.
- Market swap: a traveller wants an item by name; pick it from your pack
  (drag or tap) to trade for a key item.
- Gatekeeper: a short timed mix of the above using that stage's words;
  passing unlocks the next stage and its word set.

You have three hearts per stage. Running out restarts the stage, not the
journey. Finished stages can be replayed for stars (0–3 by hearts left).
Stage themes follow the word sets (greetings and home, food and drink,
numbers and money, family and people, time and dates, places and
directions, everyday verbs, describing things, shopping, weather and
body, school and work, city and travel).

## Left to the builder

- Exact word list and set order (about 300, with enough food, number
  and measure words in the first three sets for the stall).
- Exact drawings, animation and sound effects (synthesised, not files),
  within the Look above. Characters must stay readable at large size.
- Exact timings, speeds, prices and scoring numbers; tune by playing.
- File layout and internal interfaces.
- Icon and splash image.

## Hosting (owner's decision)

The repository is made public and the app is served by GitHub Pages at
`https://thecrayonlord.github.io/Offline-Basic-Chinese/`, deployed by a
GitHub Actions workflow on push to `main`. The base path is
`/Offline-Basic-Chinese/` for the build, service worker scope and manifest.
This address is permanent: progress and the Home Screen install are tied
to it.

## Success

- With the phone in airplane mode, the installed app opens, all three
  games play, and Chinese audio speaks.
- Progress survives closing and reopening the app.
- After a week of short daily sessions a beginner recognises, by sight
  and by ear, about 40 words they did not know before.
