/** 把一张星图 HTML 截成 PNG，用来肉眼验收。用法：node shot.mjs 文件 输出 [宽] [高] */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const require = createRequire('C:/Users/H1621/.dsh/profiles/desktop/node_modules/');
const { chromium } = require('playwright-core');

const file = resolve(process.argv[2]);
const out = resolve(process.argv[3] || 'shot.png');
const width = Number(process.argv[4] || 1440);
const height = Number(process.argv[5] || 900);
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const browser = await chromium.launch({ executablePath: edge, headless: true });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.screenshot({ path: out });
await browser.close();
console.log(out);
