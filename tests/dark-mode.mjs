// Dark mode (Profile → Appearance): Light, Dark or Match my phone; remembered; applied before the
// first paint; follows the phone live; text stays readable (AA) on the main surfaces.
import { chromium } from './pw.mjs';
import { coverSvg } from './mockcovers.mjs';
const S = process.argv[2] || new URL('./.fixtures', import.meta.url).pathname; // test images and screenshots
const b = await chromium.launch();
const errors = [];
const expect = (ok, what) => { if (!ok) errors.push(what); };

const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: 'light' });
await ctx.route('https://**', (r) => r.fulfill({ status: 404, body: '' }));
await ctx.route('https://covers.openlibrary.org/**', (r) => r.fulfill({ body: coverSvg(r.request().url().slice(-22, -6)), contentType: 'image/svg+xml' }));
await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => document.getElementById('splash')?.remove()));
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(e.message));
await p.goto('http://localhost:8123/?demo');
await p.waitForTimeout(900);

const theme = () => p.evaluate(() => document.documentElement.dataset.theme || 'light');
const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const openAppearance = async () => { await p.click('.tab[data-go="profile"]'); await p.click('.hub-row[data-go="appearance"]'); await p.waitForTimeout(200); };

// WCAG contrast of an element's text against a solid colour behind it.
const contrastOf = (sel, behind) => p.evaluate(([q, back]) => {
  const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = ([r, g, b2]) => [r, g, b2].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const el = document.querySelector(q);
  const fg = parse(getComputedStyle(el).color);
  const bgc = parse(back || getComputedStyle(el).backgroundColor);
  const [hi, lo] = [lum(fg), lum(bgc)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}, [sel, behind]);

expect((await theme()) === 'light' && (await bg()) === 'rgb(255, 246, 243)', 'should start light');
await openAppearance();
const labels = await p.locator('#themePicker .chip').allTextContents();
console.log('theme choices:', labels.join(' / '), '| chosen:', await p.locator('#themePicker [aria-pressed="true"]').innerText());
expect(labels.join() === 'Light,Dark,Match my phone', 'theme choices wrong');

// Dark
await p.locator('#themePicker .chip', { hasText: 'Dark' }).click();
await p.waitForTimeout(300);
console.log('dark: theme', await theme(), '| background', await bg(), '| status bar', await p.getAttribute('meta[name="theme-color"]', 'content'));
expect((await theme()) === 'dark' && (await bg()) === 'rgb(20, 19, 27)', 'dark not applied');
expect((await p.getAttribute('meta[name="theme-color"]', 'content')) === '#1E1D27', 'status bar colour not dark');
await p.screenshot({ path: `${S}/D-appearance.png` });

// Readable text in dark (solid surfaces: the page and the chosen tint chip)
const checks = [
  ['title on the page', '[data-screen="appearance"] .app-title', 'rgb(20, 19, 27)'],
  ['body text on the page', '[data-screen="appearance"] .body-text', 'rgb(20, 19, 27)'],
  ['chosen chip', '#themePicker [aria-pressed="true"]', null],
];
for (const [what, sel, behind] of checks) {
  const c = await contrastOf(sel, behind);
  console.log(`  contrast, ${what}: ${c}:1`);
  expect(c >= 4.5, `${what} below AA in dark (${c})`);
}
// Every accent's chosen chip stays AA in dark.
for (const accent of ['Berry', 'Plum', 'Forest', 'Teal', 'Cobalt']) {
  await p.locator('.swatch', { hasText: accent }).click();
  await p.waitForTimeout(150);
  const c = await contrastOf('#themePicker [aria-pressed="true"]', null);
  const fill = await p.evaluate(() => {
    const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = ([r, g, b2]) => [r, g, b2].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    const btn = getComputedStyle(document.querySelector('#scanBtn'));
    const [hi, lo] = [lum(parse(btn.color)), lum(parse(btn.backgroundColor))].sort((x, y) => y - x);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  });
  console.log(`  ${accent}: chosen chip ${c}:1, icon on scan button ${fill}:1`);
  expect(c >= 4.5 && fill >= 4.5, `${accent} below AA in dark`);
}

// Remembered, and applied before the app's code runs (no flash of light).
await p.reload();
const early = await p.evaluate(() => document.documentElement.dataset.theme);
await p.waitForTimeout(700);
console.log('after reopening: theme', await theme(), '| set before the app code:', early === 'dark');
expect((await theme()) === 'dark' && early === 'dark', 'dark not remembered');

// Screens in dark, for a look
await p.click('.tab[data-go="home"]'); await p.waitForTimeout(300);
await p.screenshot({ path: `${S}/D-home.png` });
const homeTitle = await contrastOf('[data-screen="home"] .app-title', 'rgb(30, 29, 39)');
expect(homeTitle >= 4.5, 'home title below AA in dark');
await p.locator('#libraryShelves .book').first().click(); await p.waitForTimeout(500);
await p.screenshot({ path: `${S}/D-book.png` });
await p.click('#detail [data-close]'); await p.waitForTimeout(300);
await p.click('.tab[data-go="games"]'); await p.waitForTimeout(200);
await p.screenshot({ path: `${S}/D-activities.png` });
await p.click('[data-game="spinner"]'); await p.waitForTimeout(400);
await p.screenshot({ path: `${S}/D-wheel.png` });
await p.click('#spinner [data-close]');
await p.click('[data-game="series"]'); await p.waitForTimeout(400);
await p.screenshot({ path: `${S}/D-series.png` });
await p.click('#seriesDlg [data-close]');
await p.click('.tab[data-go="profile"]'); await p.click('.hub-row[data-go="stats"]'); await p.waitForTimeout(200);
await p.screenshot({ path: `${S}/D-stats.png` });

// Match my phone: follows the phone's setting, live.
await openAppearance();
await p.locator('#themePicker .chip', { hasText: 'Match my phone' }).click();
await p.waitForTimeout(200);
const whenLight = await theme();
await p.emulateMedia({ colorScheme: 'dark' });
await p.waitForTimeout(200);
const whenDark = await theme();
await p.emulateMedia({ colorScheme: 'light' });
await p.waitForTimeout(200);
console.log('match my phone: phone light ->', whenLight, '| phone dark ->', whenDark, '| back to light ->', await theme());
expect(whenLight === 'light' && whenDark === 'dark' && (await theme()) === 'light', 'Match my phone does not follow the phone');

// Back to Light: exactly the guide's look again.
await p.locator('#themePicker .chip', { hasText: 'Light' }).click();
await p.waitForTimeout(200);
expect((await theme()) === 'light' && (await bg()) === 'rgb(255, 246, 243)' && (await p.getAttribute('meta[name="theme-color"]', 'content')) === '#FFFFFF', 'light not restored');

console.log('errors:', errors);
await b.close();
