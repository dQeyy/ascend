const assert = require('assert');
const E = require('../src/engine.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const base = { sex: 'male', age: 30, heightCm: 180, weightKg: 100, goalLossKg: 15, dailyMinutes: 60, trainingDays: 5,
  equipment: 'gym', experience: 'beginner', dietStyle: 'balanced', foodPref: 'any', pace: 'steady' };

t('Mifflin male', () => assert.strictEqual(E.ree(base), 10*100 + 6.25*180 - 5*30 + 5));
t('Mifflin female', () => assert.strictEqual(E.ree({ ...base, sex: 'female' }), 10*100 + 6.25*180 - 150 - 161));
t('activity 5 days -> light (one level lower)', () => assert.strictEqual(E.activityLevel(base), 'light'));
t('activity 6 days -> moderate', () => assert.strictEqual(E.activityLevel({ ...base, trainingDays: 6 }), 'moderate'));
t('activity 2 days -> sedentary', () => assert.strictEqual(E.activityLevel({ ...base, trainingDays: 2 }), 'sedentary'));
t('physical job +1', () => assert.strictEqual(E.activityLevel({ ...base, physicalJob: true }), 'moderate'));
t('steady deficit 500', () => { const n = E.nutrition(base, 100); assert.strictEqual(n.deficitKcal, 500); assert.strictEqual(n.targetKcal, Math.round(E.ree(base)*1.375 - 500)); });
t('max pace capped at 0.9 kg/wk', () => { const n = E.nutrition({ ...base, pace: 'max' }, 100); assert.ok(n.weeklyLossKg <= 0.9 + 1e-9); assert.strictEqual(n.deficitKcal, Math.round(0.9*7700/7)); });
t('max pace capped at 1% for light person', () => { const n = E.nutrition({ ...base, sex: 'female', weightKg: 60, heightCm: 165, goalLossKg: 5, pace: 'max' }, 60); assert.ok(n.weeklyLossKg <= 0.6 + 1e-9); });
t('floor clamp female 1200', () => { const p = { ...base, sex: 'female', age: 60, heightCm: 150, weightKg: 55, goalLossKg: 3, trainingDays: 1, dailyMinutes: 15 }; const n = E.nutrition(p, 55); assert.ok(n.targetKcal >= 1200); assert.ok(n.clampedToFloor); });
t('floor clamp male 1500', () => { const p = { ...base, age: 70, heightCm: 160, weightKg: 58, goalLossKg: 3, trainingDays: 1, dailyMinutes: 15 }; const n = E.nutrition(p, 58); assert.ok(n.targetKcal >= 1500); });
t('maintenance = TDEE', () => { const n = E.nutrition(base, 85, { maintenance: true }); assert.strictEqual(n.deficitKcal, 0); assert.strictEqual(n.targetKcal, n.tdeeKcal); });
t('protein 1.6 g/kg non-obese', () => { const n = E.nutrition({ ...base, weightKg: 80, goalLossKg: 5 }, 80); assert.strictEqual(n.proteinG, 128); });
t('protein trained 2.2', () => { const n = E.nutrition({ ...base, weightKg: 80, goalLossKg: 5, experience: 'trained' }, 80); assert.strictEqual(n.proteinG, 176); });
t('protein obese uses goal weight', () => { const n = E.nutrition({ ...base, weightKg: 120, goalLossKg: 30 }, 120); assert.strictEqual(n.proteinRefKg, 81); assert.strictEqual(n.proteinG, Math.round(1.6*81)); });
t('macros add up', () => { for (const ds of ['balanced','lowcarb','lowfat','fasting']) { const n = E.nutrition({ ...base, dietStyle: ds }, 100); const k = n.proteinG*4 + n.carbG*4 + n.fatG*9; assert.ok(Math.abs(k - n.targetKcal) < 15, ds + ' ' + k + ' vs ' + n.targetKcal); assert.ok(n.carbG >= 0 && n.fatG >= 0); } });
t('screen blocks', () => {
  assert.ok(!E.screen({ ...base, age: 16 }).ok);
  assert.ok(!E.screen({ ...base, weightKg: 55 }).ok); // BMI 17
  assert.ok(!E.screen({ ...base, pregnant: true }).ok);
  assert.ok(!E.screen({ ...base, eatingDisorder: true }).ok);
  assert.ok(!E.screen({ ...base, diabetesMeds: true }).ok);
  assert.ok(E.screen({ ...base, diabetesMeds: true, clinicianCleared: true }).ok);
  assert.ok(!E.screen({ ...base, eatingDisorder: true, clinicianCleared: true }).ok);
  assert.ok(E.screen(base).ok);
});
t('goal below BMI 18.5 rejected', () => { const g = E.goalCheck({ ...base, goalLossKg: 45 }); assert.ok(!g.ok); assert.ok(E.goalCheck(base).ok); assert.ok(!E.goalCheck({ ...base, goalLossKg: 0 }).ok); });
t('projection', () => { const n = E.nutrition(base, 100); const p = E.projection(100, 15, n); assert.strictEqual(p.fastWeeks, Math.ceil(15 / n.weeklyLossKg)); assert.ok(p.slowWeeks > p.fastWeeks); const p2 = E.projection(100, 30, n); assert.strictEqual(p2.slowWeeks, null); });
t('milestones', () => assert.deepStrictEqual(E.milestones(100).map(m => m.weightKg), [95, 90, 85]));
t('training all combos', () => {
  for (const eq of ['none','dumbbells','gym']) for (let d = 1; d <= 7; d++) for (const m of [10, 20, 30, 45, 60, 90, 120]) for (const ex of ['beginner','trained']) {
    const tr = E.training({ ...base, equipment: eq, trainingDays: d, dailyMinutes: m, experience: ex });
    assert.strictEqual(tr.week.length, 7);
    assert.strictEqual(tr.week.filter(x => x.type !== 'rest').length, d);
    assert.strictEqual(tr.week.filter(x => x.type === 'strength').length, tr.strengthPerWeek);
    assert.ok(tr.strengthPerWeek >= Math.min(2, d));
    assert.strictEqual(tr.week.reduce((a, x) => a + x.cardioMin, 0), tr.cardioMinWeek);
    tr.week.forEach(x => { const keys = x.exercises.map(e => e.key); assert.strictEqual(new Set(keys).size, keys.length);
      x.exercises.forEach(e => { assert.ok(e.id && e.name); if (e.kind !== 'cardio') assert.ok(e.sets > 0 && e.reps); else assert.ok(e.minutes >= 10); }); });
  }
});
t('rest days respected', () => {
  const tr = E.training({ ...base, restDays: [2, 6], dailyMinutes: 45 });
  assert.deepStrictEqual(tr.week.filter(x => x.type === 'rest').map(x => x.idx), [2, 6]);
  assert.strictEqual(E.activityLevel({ ...base, restDays: [2, 6] }), 'light');
  const s = tr.week.filter(x => x.type === 'strength').map(x => x.idx); assert.strictEqual(s.length, 3);
  assert.ok(E.smallestGap(tr.week.filter(x => x.focus).map(x => ({ day: x.idx, kind: x.focus }))) >= 2, JSON.stringify(s));
});
const titles = p => E.training({ ...base, ...p }).week.map(d => d.type === 'rest' ? '-' : d.title);
t('push/pull week: Monday push, Tuesday pull', () => {
  assert.deepStrictEqual(titles({ restDays: [5, 6] }), ['Push day', 'Pull day', 'Cardio', 'Full body day', 'Cardio', '-', '-']);
  assert.deepStrictEqual(titles({ restDays: [5, 6], experience: 'trained' }), ['Push day', 'Pull day', 'Leg day', 'Upper body day', 'Cardio', '-', '-']);
  assert.deepStrictEqual(titles({ restDays: [3, 4, 5, 6] }), ['Push day', 'Pull day', 'Leg day', '-', '-', '-', '-']);   // back-to-back fallback
});
t('split: any rest days, 48 h between the same muscles, twice a week', () => {
  for (let m = 0; m < 127; m++) for (const experience of ['beginner', 'trained']) for (const equipment of ['none', 'dumbbells', 'gym']) {
    const restDays = [0, 1, 2, 3, 4, 5, 6].filter(d => m >> d & 1), tag = JSON.stringify(restDays) + experience + equipment;
    const tr = E.training({ ...base, restDays, experience, equipment, dailyMinutes: 60 });
    const st = tr.week.filter(d => d.focus);
    assert.strictEqual(st.length, Math.min(7 - restDays.length, experience === 'trained' ? 4 : 3), tag);
    assert.ok(E.smallestGap(st.map(d => ({ day: d.idx, kind: d.focus }))) >= 2, tag);
    const hits = {}; st.forEach(d => new Set(d.exercises.filter(x => x.kind === 'lift').map(x => /push|pull/.test(x.group) ? x.group : 'legs')).forEach(g => { hits[g] = (hits[g] || 0) + 1; }));
    if (tr.twicePerWeek) ['push', 'pull', 'legs'].forEach(g => assert.ok(hits[g] >= 2, tag + g));
    else assert.ok(st.length === 1 || tr.notes.some(n => /back to back/.test(n)), tag);
  }
});
t('push day only pushes, pull day only pulls (plus one squat and core)', () => {
  for (const equipment of ['none', 'dumbbells', 'gym']) for (const dailyMinutes of [15, 30, 60, 120]) {
    const wk = E.training({ ...base, equipment, dailyMinutes, restDays: [5, 6] }).week;
    const g = i => wk[i].exercises.filter(x => x.kind === 'lift').map(x => x.group);
    assert.ok(g(0).every(x => x === 'push' || x === 'squat')); assert.ok(g(0).filter(x => x === 'push').length >= 2);
    assert.ok(g(1).every(x => x === 'pull')); assert.ok(g(1).length >= 2);
  }
});
t('new schedule keeps old history', () => {
  const pl = E.buildPlan({ ...base, restDays: [5, 6] });
  const keys = ['squat', 'push', 'hinge', 'pull', 'lunge', 'finisher'], done = {}; keys.forEach(k => done[k] = true);
  const old = { date: '2026-12-14', keys, done, meals: {} }, dp = pl.training.week[0];
  assert.strictEqual(E.stats({ '2026-12-14': old }, pl, '2026-12-14', '2026-12-14').xp, 5 * 5 + 10);   // finished today, then updated
  const st = E.stats({ '2026-12-14': old }, pl, '2026-12-15', '2026-12-14'); assert.strictEqual(st.xp, 35); assert.strictEqual(st.misses, 0);
  assert.strictEqual(E.dayPlanFor(dp, { keys, done: { squat: true } }, false), dp);                      // unfinished today -> new list
  assert.ok(E.dayPlanFor(dp, { keys, done: { squat: true } }, true).logged);
  assert.strictEqual(E.dayPlanFor(dp, { keys: [], done: {}, restOk: true }, true).type, 'rest');
});
t('penalty', () => {
  const pl = E.buildPlan({ ...base, restDays: [6] }); const wk = pl.training.week;
  // 2026-12-14 is a Monday
  assert.strictEqual(E.weekdayOf('2026-12-14'), 0);
  const ents = {};
  assert.ok(E.penaltyFor('2026-12-15', wk, ents, '2026-12-14'));            // Monday missed
  assert.strictEqual(E.penaltyFor('2026-12-14', wk, ents, '2026-12-14'), null); // before start
  const done = {}; wk[0].exercises.forEach(x => done[x.key] = true); ents['2026-12-14'] = { date: '2026-12-14', done };
  assert.strictEqual(E.penaltyFor('2026-12-15', wk, ents, '2026-12-14'), null);
  assert.strictEqual(E.penaltyFor('2026-12-20', wk, ents, '2026-12-14'), null); // Sunday rest: no penalty
  assert.ok(E.penaltyFor('2026-12-21', wk, ents, '2026-12-14'));               // Sat missed -> Mon penalty (skips rest)
  const st = E.stats(ents, pl, '2026-12-16', '2026-12-14'); assert.strictEqual(st.misses, 1);
  // snapshot keys: a plan edit doesn't turn a finished day into a miss
  const old = { date: '2026-12-15', keys: ['cardio'], done: { cardio: true } };
  const pl2 = E.buildPlan({ ...base, restDays: [6], dailyMinutes: 90 });
  assert.ok(E.workoutDone(pl2.training.week[1], old));
  // XP never goes below 0 and a long break doesn't create hidden debt
  const empty = E.stats({}, pl, '2026-12-28', '2026-12-14'); assert.strictEqual(empty.xp, 0); assert.ok(empty.misses > 5);
  const after = E.stats({ '2026-12-28': { date: '2026-12-28', weightKg: 90, done: {}, meals: {} } }, pl, '2026-12-28', '2026-12-14'); assert.strictEqual(after.xp, 10);
  // penalty XP only when a penalty applies
  const fake = { '2026-12-14': { date: '2026-12-14', done, penaltyDone: true, meals: {} } };
  assert.strictEqual(E.stats(fake, pl, '2026-12-14', '2026-12-15').xp, E.stats({ '2026-12-14': { ...fake['2026-12-14'], penaltyDone: false } }, pl, '2026-12-14', '2026-12-15').xp);
});
t('meal plan near targets', () => {
  for (const ds of ['balanced','lowcarb','lowfat','fasting']) for (const fp of ['any','vegetarian']) for (const p of [base, { ...base, sex: 'female', weightKg: 70, heightCm: 165, goalLossKg: 8 }, { ...base, weightKg: 140, goalLossKg: 40 }]) {
    const pp = { ...p, dietStyle: ds, foodPref: fp };
    const n = E.nutrition(pp, pp.weightKg); const mp = E.mealPlan(pp, n);
    assert.strictEqual(mp.days.length, 7);
    mp.days.forEach(d => {
      assert.ok(Math.abs(d.total.kcal - n.targetKcal) / n.targetKcal < 0.12, `${ds}/${fp} kcal ${d.total.kcal} vs ${n.targetKcal}`);
      assert.ok(d.total.protein >= n.proteinG * 0.85, `${ds}/${fp} ${d.day} protein ${d.total.protein} vs ${n.proteinG}`);
      d.meals.forEach(m => m.items.forEach(i => assert.ok(i.g > 0 && i.g < 1000, JSON.stringify(i))));
      if (fp === 'vegetarian') d.meals.forEach(m => m.items.forEach(i => assert.ok(!/chicken|beef|salmon|tuna/i.test(i.name))));
    });
  }
});
t('trend EMA', () => { const tr = E.trend([{ date: '2026-01-02', weightKg: 99 }, { date: '2026-01-01', weightKg: 100 }]); assert.strictEqual(tr[0].trendKg, 100); assert.ok(Math.abs(tr[1].trendKg - 99.9) < 1e-9); });
t('analyze rate alert + recalibration', () => {
  const es = []; for (let i = 0; i < 40; i++) es.push({ date: E.addDays('2026-01-01', i), weightKg: 100 - i * 0.3, kcal: 1500, sleepH: 6 });
  const a = E.analyze(base, es, E.addDays('2026-01-01', 39));
  assert.ok(a.alerts.some(x => x.level === 'danger'));
  assert.ok(a.alerts.some(x => /sleep/.test(x.text)));
  assert.ok(a.recalibration && a.recalibration.observedTdee > 1500);
  const slow = es.map((e, i) => ({ ...e, weightKg: 100 - i * 0.05, sleepH: 8 }));
  const b = E.analyze(base, slow, E.addDays('2026-01-01', 39)); assert.strictEqual(b.alerts.length, 0);
});
t('analyze empty', () => { const a = E.analyze(base, [], '2026-01-01'); assert.strictEqual(a.currentKg, 100); });
t('levels', () => { assert.strictEqual(E.levelFromXp(0).level, 1); assert.strictEqual(E.levelFromXp(100).level, 2); assert.strictEqual(E.levelFromXp(224).level, 2); assert.strictEqual(E.levelFromXp(225).level, 3); assert.strictEqual(E.levelFromXp(-50).level, 1); assert.strictEqual(E.levelFromXp(0).rank, 'E'); });
t('streak', () => { assert.strictEqual(E.streak([{ date: '2026-01-03' }, { date: '2026-01-02' }, { date: '2026-01-05' }], '2026-01-05'), 1); assert.strictEqual(E.streak([{ date: '2026-01-03' }, { date: '2026-01-04' }], '2026-01-05'), 2); });
t('xp + quest status', () => {
  const pl = E.buildPlan(base); const dp = pl.training.week[0], meals = pl.meals.days[0].meals;
  const done = {}; dp.exercises.forEach(x => done[x.key] = true); const m = {}; meals.forEach((_, i) => m[i] = true);
  const e = { date: '2026-12-14', weightKg: 99, done, meals: m, sleepH: 7.5 };
  assert.ok(E.questStatus(e, null, dp, meals).all);
  assert.ok(E.xpForEntry(e, dp, meals) > 25 + 10 + 10);
});
t('buildPlan', () => { const p = E.buildPlan(base); assert.strictEqual(p.goalWeightKg, 85); assert.ok(p.nutrition.targetKcal > 1500); });
t('QA: floor above TDEE flagged', () => { const n = E.nutrition({ ...base, heightCm: 160, weightKg: 55, age: 80, goalLossKg: 2, trainingDays: 1, dailyMinutes: 10 }, 55); assert.ok(n.noSafeDeficit); });
t('QA: protein capped and sane for obese', () => {
  for (const ex of ['beginner','trained']) { const p = { ...base, sex: 'female', heightCm: 165, weightKg: 130, goalLossKg: 10, experience: ex }; const n = E.nutrition(p, 130);
    assert.ok(n.proteinG * 4 <= n.targetKcal * 0.4 + 4); assert.ok(n.fatG > 0); assert.ok(n.proteinRefKg <= 69); }
});
t('QA: underweight now forces maintenance', () => { const pl = E.buildPlan({ ...base, heightCm: 178, weightKg: 70, goalLossKg: 10 }, 58); assert.ok(pl.underweightNow); assert.strictEqual(pl.nutrition.deficitKcal, 0); });
t('QA: recalibration after a gap stays sane', () => {
  const es = [{ date: '2026-09-01', weightKg: 100 }]; for (let i = 0; i < 15; i++) es.push({ date: E.addDays('2026-12-01', i), weightKg: 90, kcal: 2000 });
  const a = E.analyze(base, es, '2026-12-15'); assert.ok(a.recalibration); assert.ok(a.recalibration.observedTdee < 2300, a.recalibration.observedTdee);
  assert.strictEqual(a.weeklyChangeKg !== null && a.weeklyChangeKg < -1, false);
});
t('QA: sparse weigh-ins still track', () => {
  const es = []; for (let w = 0; w <= 8; w++) es.push({ date: E.addDays('2026-01-01', w * 7), weightKg: 100 - w * 0.5 });
  const tr = E.trend(es); assert.ok(tr[tr.length - 1].trendKg < 97.5, tr[tr.length - 1].trendKg);
});
t('QA: short strength session is a circuit', () => { const tr = E.training({ ...base, dailyMinutes: 10, trainingDays: 3 }); const s = tr.week.find(d => d.type === 'strength'); assert.ok(/Circuit/.test(s.note)); assert.strictEqual(s.exercises.length, 3); });
t('QA: meal plan within 10% of target across a sweep', () => {
  for (const sex of ['male','female']) for (const w of [50, 70, 95, 130, 180]) for (const ex of ['beginner','trained']) for (const ds of ['balanced','lowcarb','lowfat','fasting']) for (const fp of ['any','vegetarian']) for (const pace of ['steady','max']) {
    const h = sex === 'male' ? 178 : 165; const goal = Math.max(1, Math.min(w * 0.15, w - 19 * (h/100)**2)); if (w < 18.5 * (h/100)**2) continue;
    const p = { ...base, sex, weightKg: w, heightCm: h, goalLossKg: goal, experience: ex, dietStyle: ds, foodPref: fp, pace };
    const n = E.nutrition(p, w); const mp = E.mealPlan(p, n);
    mp.days.forEach(d => { const r = d.total.kcal / n.targetKcal; assert.ok(r < 1.10 && r > 0.85, `${sex} ${w} ${ex} ${ds} ${fp} ${pace} ${d.day}: ${d.total.kcal} vs ${n.targetKcal}`);
      d.meals.forEach(m => m.items.forEach(i => assert.ok(i.g <= (/potato|rice|pasta|quinoa/i.test(i.name) ? 500 : 400) || /Spinach|Broccoli|Peppers/.test(i.name), i.g + ' ' + i.name))); });
  }
});
t('meals per day by eating style', () => {
  const m = (ds, mpd) => E.buildPlan({ ...base, dietStyle: ds, mealsPerDay: mpd }).meals.days[0].meals;
  assert.strictEqual(m('fasting', 2).length, 2); assert.strictEqual(m('fasting', undefined).length, 2); assert.strictEqual(m('fasting', 3).length, 3);
  assert.ok(m('fasting', 2).every(x => x.time >= '12:00' && x.time <= '20:00'));
  assert.deepStrictEqual(m('balanced', 3).map(x => x.label), ['Breakfast', 'Lunch', 'Dinner']);
  assert.strictEqual(m('balanced', 4).length, 4);
  for (const sex of ['male', 'female']) for (const w of [60, 90, 130]) { const p = { ...base, sex, weightKg: w, goalLossKg: 5, dietStyle: 'fasting', mealsPerDay: 2 }; const n = E.nutrition(p, w);
    E.mealPlan(p, n).days.forEach(d => { const r = d.total.kcal / n.targetKcal; assert.ok(r > 0.85 && r < 1.1, sex + w + ' ' + d.total.kcal + '/' + n.targetKcal); }); }
});
t('two-week blocks: dates', () => {
  // 2026-12-18 is a Friday; its Monday is 2026-12-14
  assert.strictEqual(E.blockIndex('2026-12-18', '2026-12-18'), 0); assert.strictEqual(E.blockIndex('2026-12-18', '2026-12-27'), 0);
  assert.strictEqual(E.blockIndex('2026-12-18', '2026-12-28'), 1); assert.strictEqual(E.blockIndex('2026-12-18', '2027-01-11'), 2);
  assert.strictEqual(E.blockIndex('2026-12-18', '2026-12-01'), 0); assert.strictEqual(E.blockIndex(undefined, '2026-12-01'), 0);
  assert.deepStrictEqual(E.blockInfo('2026-12-18', '2026-12-30'), { index: 1, start: '2026-12-28', next: '2027-01-11' });
  const p = { ...base, restDays: [5, 6], createdAt: '2026-12-18' };
  assert.strictEqual(E.buildPlan(p, 100, { today: '2026-12-28' }).training.block, 1); assert.strictEqual(E.buildPlan(p).training.block, 0);
});
t('two-week blocks: workouts change, structure and main lifts do not', () => {
  for (const equipment of ['none', 'dumbbells', 'gym']) for (const experience of ['beginner', 'trained']) for (const dailyMinutes of [15, 45, 60, 120]) for (const restDays of [[1, 2, 3, 4, 5, 6], [2, 3, 5, 6], [2, 3, 4, 5, 6], [1, 3, 5, 6], [5, 6]]) {
    const p = { ...base, equipment, experience, dailyMinutes, restDays }, tag = JSON.stringify([equipment, experience, dailyMinutes, restDays]);
    for (let b = 1; b < 12; b++) {
      const a = E.training(p, false, b - 1), c = E.training(p, false, b);
      assert.deepStrictEqual(c.weeklySets, a.weeklySets, tag); assert.strictEqual(c.cardioMinWeek, a.cardioMinWeek);
      c.week.forEach((d, i) => {
        assert.deepStrictEqual(d.exercises.map(x => x.key), a.week[i].exercises.map(x => x.key), tag);   // same keys: ticks, XP and history stay valid
        const ids = d.exercises.map(x => x.id); assert.strictEqual(new Set(ids).size, ids.length, tag + ids);
        d.exercises.forEach((x, k) => { if (x.main) assert.strictEqual(x.id, a.week[i].exercises[k].id); });
        if (d.focus) assert.ok(d.exercises.some(x => x.fresh), tag + ' block ' + b + ' ' + d.title + ' has nothing new');
      });
    }
  }
});
t('two-week blocks: every movement gets its turn and has photos', () => {
  global.window = {}; require('../src/exdata.js'); const all = new Set();
  for (const eq of Object.keys(E.EX)) for (const g of Object.keys(E.EX[eq])) {
    const list = E.EX[eq][g], seen = new Set();
    for (let b = 0; b < 12; b++) for (let i = 0; i < 2; i++) seen.add(E.pickMovement(eq, g, i, b)[1]);
    list.forEach(m => { assert.ok(seen.has(m[1]), eq + g + m[0]); assert.strictEqual(global.window.EXDB[m[1]].img.length, 2); all.add(m[1]); });
  }
  assert.strictEqual(all.size, 48);
});
console.log(n, 'tests passed');
