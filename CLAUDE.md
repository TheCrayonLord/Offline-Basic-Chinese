# Chinese Practice Games

Offline Mandarin practice app for iPhone (installable web app). Three games share one word list and one progress record: Falling Characters, Noodle Stall and Journey. A fourth, Numbers, drills numbers, prices and clock times and keeps its own levels. TypeScript + Vite + vite-plugin-pwa. Live at https://thecrayonlord.github.io/Offline-Basic-Chinese/. This repo replaced the private `language-practice` repo.

The owner is a self-taught hobbyist who builds on a Windows 11 PC. Explain steps they have to do themselves in plain words.

## Commands

- Install: `npm install`
- Dev: `npm run dev`
- Unit tests: `npm test`
- Browser tests: `npm run e2e -- --trace off`
- Build: `npm run build`

## Rules

- It must keep working with no internet after the first visit; test offline behaviour when you change caching or loading.
- Progress is saved only on the phone.
- `base` in `vite.config.ts` must stay `/Offline-Basic-Chinese/` for GitHub Pages.

## Deploys

Pushing to `main` runs the tests, builds and publishes to GitHub Pages (`.github/workflows/deploy.yml`). A failing test stops the deploy.

## Branches and pull requests

- `main` is the real branch. Do the work on your own branch, then push it and open a pull request into `main` before you finish. Don't leave finished work only on a `claude/...` branch.
- Give the pull request a short, plain description of what changed and whether the tests passed.
- Never force-push to `main` or rewrite its history.

