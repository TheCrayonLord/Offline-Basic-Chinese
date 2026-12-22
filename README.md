# Chinese Practice Games

A small app for practising basic Mandarin on your iPhone. It works with no internet once installed. It has four games behind one menu. The first three share one word list and one progress record; Numbers keeps its own levels.

- **Falling Characters**: words drop down the screen. Tap the right one before it lands.
- **Noodle Stall**: you run a street food stall. Customers order in Chinese and you serve them. Earn coins and spend them in the shop.
- **Journey**: travel along a map. Each stop is a short challenge that uses the words you have learned.
- **Numbers**: work the stall's till. Hear, read or pick numbers, prices and clock times across six levels.

## Install on iPhone

1. Open https://thecrayonlord.github.io/Offline-Basic-Chinese/ in Safari.
2. Tap Share, then Add to Home Screen.
3. Open the new icon once while you are online.

After that it works offline, including in airplane mode.

## Your progress

Progress is saved on the phone only. It is tied to that web address, so it does not move to another phone or browser. iPhone may clear data for Home Screen web apps you have not opened for several weeks, so open it now and then.

## Sound

The app uses the iPhone's built-in Chinese voice. If the app says it has no Chinese voice, go to Settings, Accessibility, Spoken Content, Voices, Chinese, and download one. Also check that the ring/silent switch is not on silent.

## Settings

Use the gear on the menu to change:

- Sound: on or off.
- Pinyin: always, only after a mistake, or never.
- Reset: erase all progress and start again.

## For developers

```
npm install
npm run dev
npm test
npm run e2e -- --trace off
npm run build
```

Pushing to `main` deploys to GitHub Pages through GitHub Actions. In the repository settings, Pages source must be set to "GitHub Actions".
