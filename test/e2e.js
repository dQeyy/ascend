const { chromium, devices } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path'); const fs = require('fs'); const assert = require('assert');
const url = 'file://' + path.resolve(__dirname, '../docs/index.html');
const shots = path.resolve(__dirname, '../shots'); fs.mkdirSync(shots, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('dialog'); d.dismiss(); });
  const clean = async (tag) => { const t = await page.textContent('#app'); assert.ok(!/NaN|undefined|Infinity|\[object/.test(t), tag + ': ' + (t.match(/.{40}(NaN|undefined|Infinity|\[object).{20}/) || [''])[0]); };
  const noOverflow = async (tag) => assert.ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'overflow ' + tag);
  await page.goto(url); await page.waitForTimeout(400);
  await page.screenshot({ path: shots + '/v2-01-welcome.png' });
  await page.tap('[data-go=setup]');
  await page.tap('button[type=submit]'); assert.ok((await page.textContent('#ferr')).includes('Age'));
  await page.fill('#f_name', 'Deniel'); await page.fill('#f_age', '25'); await page.fill('#f_h', '178'); await page.fill('#f_w', '90'); await page.fill('#f_goal', '10');
  await page.tap('[data-seg=units] [data-val=imperial]'); assert.strictEqual(await page.inputValue('#f_hft'), '5');
  await page.tap('[data-seg=units] [data-val=metric]'); assert.strictEqual(await page.inputValue('#f_w'), '90');
  await page.screenshot({ path: shots + '/v2-02-setup1.png', fullPage: true });
  await page.tap('button[type=submit]');
  await page.tap('[data-rest="5"]'); await page.tap('[data-rest="2"]'); // default Sat+Sun -> Wed+Sun
  await page.tap('[data-seg=equipment] [data-val=gym]');
  for (let i = 0; i < 3; i++) await page.tap('[data-min="5"]');
  assert.strictEqual(await page.inputValue('#f_min'), '60');
  await page.selectOption('#f_cardio', 'row');
  await page.screenshot({ path: shots + '/v2-03-setup2.png', fullPage: true });
  await page.tap('button[type=submit]');
  await page.tap('[data-seg=mealsPerDay] [data-val="3"]'); await page.tap('button[type=submit]');
  await page.tap('button[type=submit]');
  await page.waitForSelector('.questhead'); await page.waitForTimeout(400);
  await clean('today'); await noOverflow('today');
  await page.screenshot({ path: shots + '/v2-04-today.png', fullPage: true });
  const prof = await page.evaluate(() => JSON.parse(localStorage.getItem('ascend.v2')).profile);
  assert.deepStrictEqual(prof.restDays, [2, 6]); assert.strictEqual(prof.equipment, 'gym'); assert.strictEqual(prof.cardioType, 'row'); assert.strictEqual(prof.mealsPerDay, 3); assert.strictEqual(prof.dailyMinutes, 60);
  if (await page.$('[data-flag=restOk]')) await page.tap('[data-flag=restOk]');
  else {
    const w = await page.$('.winput'); if (w) { await w.fill('60'); await w.dispatchEvent('change'); }
    const n = (await page.$$('[data-ex-key]')).length;
    for (let i = 0; i < n; i++) { const b = (await page.$$('[data-ex-key]'))[i]; await b.scrollIntoViewIfNeeded(); await b.tap(); }
  }
  const nm = (await page.$$('[data-meal]')).length;
  for (let i = 0; i < nm; i++) await page.tap(`[data-meal="${i}"]`);
  await page.fill('#wIn', '89.6'); await page.tap('#wSave');
  await page.tap('[data-seg=sleep] [data-val="7.5"]');
  assert.ok((await page.textContent('.questhead')).includes('Quest complete'));
  await page.screenshot({ path: shots + '/v2-05-today-done.png', fullPage: true });
  await page.tap('[data-meal="0"]'); assert.ok(!(await page.textContent('.questhead')).includes('Quest complete')); await page.tap('[data-meal="0"]');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('ascend.v2'));
    const t = new Date(); const f = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    s.profile.createdAt = f(new Date(t - 20 * 864e5));
    for (let i = 20; i >= 1; i--) { const k = f(new Date(t - i * 864e5)); s.entries[k] = { date: k, weightKg: +(90 - (20 - i) * 0.08).toFixed(1), sleepH: 7.5, meals: { 0: true, 1: true, 2: true }, kcal: 2000, done: {}, weights: { Barbell_Squat: 50 + (20 - i) } }; }
    localStorage.setItem('ascend.v2', JSON.stringify(s));
  });
  await page.reload(); await page.waitForSelector('.questhead');
  let found = false;
  for (let i = 0; i < 7; i++) { if (await page.$('.penalty')) { found = true; break; } await page.tap('#prevDay'); await page.waitForTimeout(50); }
  assert.ok(found, 'penalty shown');
  await clean('penalty'); await page.screenshot({ path: shots + '/v2-06-penalty.png', fullPage: true });
  await page.tap('.penalty [data-ex-key=penalty]'); assert.ok(await page.$('.penalty .excard.on'));
  await page.tap('[data-go=status]'); await page.waitForSelector('.rank'); await page.waitForTimeout(400);
  await clean('status'); await noOverflow('status'); assert.ok(await page.$('svg.chart'));
  assert.ok((await page.textContent('#app')).includes('missed workout'));
  await page.screenshot({ path: shots + '/v2-07-status.png', fullPage: true });
  await page.tap('[data-go=plan]'); await page.waitForTimeout(300); await clean('plan-training'); await noOverflow('plan');
  await page.screenshot({ path: shots + '/v2-08-plan.png', fullPage: true });
  await page.tap('[data-seg=planTab] [data-val=meals]'); await clean('plan-meals'); await page.tap('[data-mday="4"]');
  await page.tap('[data-seg=planTab] [data-val=numbers]'); await clean('plan-numbers');
  await page.tap('[data-go=settings]'); await clean('settings');
  await page.tap('[data-seg=unitsS] [data-val=imperial]'); assert.ok((await page.textContent('#app')).includes(' lb'));
  await page.tap('[data-go=today]'); await clean('today-imperial');
  await page.screenshot({ path: shots + '/v2-09-today-lb.png', fullPage: true });
  await page.tap('[data-go=settings]'); await page.tap('#editProfile'); for (let i = 0; i < 4; i++) await page.tap('button[type=submit]');
  await page.waitForSelector('.questhead');
  await page.tap('[data-go=settings]'); await page.tap('#editProfile'); for (let i = 0; i < 3; i++) await page.tap('button[type=submit]');
  await page.check('#f_ed'); await page.tap('button[type=submit]'); assert.ok((await page.textContent('#app')).includes('Access restricted'));
  await page.tap('#editProfile'); for (let i = 0; i < 3; i++) await page.tap('button[type=submit]'); await page.uncheck('#f_ed'); await page.tap('button[type=submit]');
  await page.waitForSelector('.questhead');
  await page.tap('[data-go=settings]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.tap('#exp')]);
  const backup = fs.readFileSync(await dl.path(), 'utf8'); assert.ok(JSON.parse(backup).profile);
  const hostile = JSON.parse(backup); const k0 = Object.keys(hostile.entries)[0];
  hostile.profile.name = '<img src=x onerror=alert(1)>'; hostile.entries[k0].weights = { '<img>': 5, Barbell_Squat: '<b>' }; hostile.entries[k0].done = { '<x>': true, squat: 'yes' }; hostile.entries[k0].sleepH = 'abc';
  fs.writeFileSync('/tmp/hostile2.json', JSON.stringify(hostile)); fs.writeFileSync('/tmp/partial2.json', '{"profile":{"age":30},"entries":{}}');
  await page.setInputFiles('#imp', '/tmp/partial2.json'); await page.waitForTimeout(200); assert.ok((await page.textContent('#derr')).includes('not a valid'));
  await page.setInputFiles('#imp', '/tmp/hostile2.json'); await page.tap('#impYes'); await page.waitForSelector('.questhead');
  for (const v of ['status', 'plan', 'settings', 'today']) { await page.tap(`[data-go=${v}]`); await clean('hostile-' + v); }
  assert.strictEqual(await page.$$eval('img[src="x"]', x => x.length), 0);
  await page.tap('[data-go=settings]'); await page.tap('#reset'); await page.tap('#reset'); assert.ok((await page.textContent('#app')).includes('You have been chosen'));
  await page.evaluate(() => localStorage.setItem('ascend.v2', '{bad')); await page.reload(); assert.ok((await page.textContent('#app')).includes('You have been chosen'));
  assert.deepStrictEqual(errors, []);
  console.log('E2E v2 OK'); await browser.close();
})().catch(e => { console.error('E2E FAIL', e); process.exit(1); });
