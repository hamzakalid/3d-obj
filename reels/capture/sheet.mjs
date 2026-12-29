// Lays pictures side by side on paper, to look at them: node reels/capture/sheet.mjs out.jpg [--h 480] [--bg #6fb3c4] file ...
import {writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const h = Number(opt('h', 480)), bg = opt('bg', '#6fb3c4'), cols = Number(opt('cols', 8)), [out, ...files] = args;
const browser = await chromium.launch({args: ['--allow-file-access-from-files']});
const page = await browser.newPage({viewport: {width: 800, height: 600}});
const blank = resolve('reels/work/_sheet.html');
writeFileSync(blank, `<body style="margin:0;background:${bg};display:grid;grid-template-columns:repeat(${Math.min(cols, files.length)},max-content);width:max-content">${files.map(f => `<img src="${pathToFileURL(resolve(f))}" style="height:${h}px;display:block;outline:1px solid #0002">`).join('')}`);
await page.goto(pathToFileURL(blank).href);
await page.locator('img').evaluateAll(all => Promise.all(all.map(i => i.decode())));
const box = await page.locator('body').boundingBox();
await page.setViewportSize({width: Math.ceil(box.width), height: Math.ceil(box.height)});
writeFileSync(out, await page.screenshot({type: 'jpeg', quality: 88}));
await browser.close();
