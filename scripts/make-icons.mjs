// Generates PNG icons by screenshotting a red rounded square with a white 中.
// Usage: node scripts/make-icons.mjs  (uses the pre-installed Chromium)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch();
for (const size of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:#c8442c">
    <div style="width:${size}px;height:${size}px;background:#c8442c;
      display:flex;align-items:center;justify-content:center;color:#fff;
      font:700 ${size * 0.65}px 'PingFang SC','Noto Sans CJK SC','Noto Sans SC',sans-serif">中</div></body>`);
  await page.screenshot({ path: `public/icons/icon-${size}.png` });
  await page.close();
}
await browser.close();
