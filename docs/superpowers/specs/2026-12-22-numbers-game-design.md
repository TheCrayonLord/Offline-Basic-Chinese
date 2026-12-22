# Numbers game: short design

## Intent
A fourth game on the menu, 数字 Numbers, for drilling numbers on their own until hearing and
reading them is automatic. Today numbers only appear as small prices and quantities at the stall.

## Goals
- Three question kinds, mixed: hear a number and type it; see characters and type digits;
  see digits and pick the characters from four.
- Six levels, each opening at 8 of 10 right: 0–10; 11–99; 100–999 (with the 零 rule);
  1,000–9,999; 万 numbers (10,000–999,999); prices (三块五) and clock times (三点半).
- Rounds of 10, a timer per question, best score per level.
- A wrong answer shows the right reading with pinyin and the question returns later in the round.
- Wrong choices are near misses (四十 / 十四), not random numbers.
- With sound off or no Chinese voice, listening questions become reading ones.
- Styled as the stall's cash till; drawn art, no emoji; same palette.

## Non-goals
Dates, phone numbers, measure words. No effect on word levels: the game keeps its own progress
(`save.numbers`: highest open level, best score per level).

## Anti-goals
Accepting a wrong reading as right, or marking a correct reading wrong (二 vs 两 rules, 零, 一十).

## Approaches
1. A separate game with its own generator and progress (chosen): numbers are generated, not a
   word list, so the word scheduler does not fit them.
2. Add number words to the word list and reuse the three games: only covers a few fixed
   numbers, no typing, no large numbers.
3. A number mode inside the Noodle Stall: ties numbers to prices only.

## Shape
- `src/games/numbers/logic.ts`: pure. Reading (characters and pinyin) for numbers, prices and
  times; question generation per level with rng; near-miss choices; round state (answer,
  timeout, requeue, score, pass mark). Time and rng injected.
- `src/games/numbers/view.ts`: level list, question screen with keypad or four choices,
  feedback panel, round summary.
- Menu entry, router registration, save field with repair on load.

## Left to the builder
Exact timer lengths, scoring numbers, layout details, pinyin for readings.
