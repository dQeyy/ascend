/* ASCEND v2 UI: phone-first. Depends on window.Engine and window.EXDB. Data stays on the device (localStorage). */
(function () {
  'use strict';
  var E = window.Engine, C = E.C, EXDB = window.EXDB || {}, A = window.Art;
  var KEY = 'ascend.v2';
  var mem = null;

  /* ---------- small helpers ---------- */
  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function esc(v) { return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fnum(v) { var n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return isFinite(n) ? n : null; }
  function imp() { return S.settings.units === 'imperial'; }
  function wOut(kg, d) { if (kg == null || !isFinite(kg)) return '\u2014'; return imp() ? E.round(kg / C.LB_TO_KG, d == null ? 1 : d) + ' lb' : E.round(kg, d == null ? 1 : d) + ' kg'; }
  function wIn(v) { var n = fnum(v); if (n == null) return null; return imp() ? n * C.LB_TO_KG : n; }
  function wVal(kg) { return kg == null ? '' : (imp() ? E.round(kg / C.LB_TO_KG, 1) : E.round(kg, 1)); }
  function uW() { return imp() ? 'lb' : 'kg'; }
  function longDay(ds) { return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][E.weekdayOf(ds)]; }
  function prettyDate(ds) { var p = ds.split('-'); return longDay(ds) + ', ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1] + ' ' + (+p[2]); }
  function toast(msg, kind) {
    $$('.toast').forEach(function (t) { t.remove(); });
    var t = document.createElement('div'); t.className = 'toast' + (kind ? ' ' + kind : ''); t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }
  function guess() { return ''; }   // design-choice markers are kept in the source comments, hidden in the app to keep it simple
  function cite(s) { return '<span class="cite">' + esc(s) + '</span>'; }

  /* ---------- validation, storage ---------- */
  var ENUMS = { sex: ['male', 'female'], pace: ['steady', 'max'], equipment: ['none', 'dumbbells', 'gym'], experience: ['beginner', 'trained'],
                dietStyle: ['balanced', 'lowcarb', 'lowfat', 'fasting'], foodPref: ['any', 'vegetarian'], workoutTime: ['morning', 'midday', 'evening'], path: ['guardian', 'warrior', 'ranger'],
                cardioType: ['walk', 'incline', 'run', 'bike', 'spin', 'row', 'rope', 'elliptical', 'stairs'] };
  var BOOLS = ['physicalJob', 'pregnant', 'eatingDisorder', 'diabetesMeds', 'gallstones', 'clinicianCleared'];
  function validateProfile(p) {
    var errs = [];
    if (!(p.age >= 13 && p.age <= 100)) errs.push('Age must be between 13 and 100.');
    if (!(p.heightCm >= 120 && p.heightCm <= 230)) errs.push('Height must be between 120 and 230 cm (3 ft 11 in to 7 ft 6 in).');
    if (!(p.weightKg >= 35 && p.weightKg <= 300)) errs.push('Weight must be between 35 and 300 kg (77 to 660 lb).');
    if (!(p.goalLossKg > 0)) errs.push('Enter how much weight you want to lose.');
    if (!(p.dailyMinutes >= 10 && p.dailyMinutes <= 180)) errs.push('Training time must be between 10 and 180 minutes.');
    if (!Array.isArray(p.restDays) || p.restDays.length > 6) errs.push('Leave at least one training day.');
    if (!errs.length) { var gc = E.goalCheck(p); if (!gc.ok) errs.push(gc.note); }
    return errs;
  }
  function cleanProfile(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var p = { name: typeof raw.name === 'string' ? raw.name.slice(0, 24) : '' };
    ['age', 'heightCm', 'weightKg', 'goalLossKg', 'dailyMinutes'].forEach(function (k) { p[k] = fnum(raw[k]); });
    Object.keys(ENUMS).forEach(function (k) { p[k] = ENUMS[k].indexOf(raw[k]) !== -1 ? raw[k] : ENUMS[k][0]; });
    if (raw.cardioType == null) p.cardioType = p.equipment === 'gym' ? 'incline' : 'walk';
    BOOLS.forEach(function (k) { p[k] = raw[k] === true; });
    var mpd = fnum(raw.mealsPerDay);
    p.mealsPerDay = p.dietStyle === 'fasting' ? (mpd === 3 ? 3 : 2) : (mpd === 3 ? 3 : 4);
    var rd = Array.isArray(raw.restDays) ? raw.restDays : [5, 6];
    p.restDays = rd.map(fnum).filter(function (d, i, a) { return d != null && d >= 0 && d <= 6 && d % 1 === 0 && a.indexOf(d) === i; }).sort();
    p.trainingDays = 7 - p.restDays.length;
    var t = fnum(raw.tdeeOverride); if (t && t >= 1000 && t <= 6000) p.tdeeOverride = Math.round(t);
    p.createdAt = typeof raw.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.createdAt) ? raw.createdAt : today();
    return validateProfile(p).length ? null : p;
  }
  function boolMap(o, keyRe) {
    var r = {};
    if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (keyRe.test(k) && o[k] === true) r[k] = true; });
    return r;
  }
  function cleanEntry(e, k) {
    var r = function (v, lo, hi) { var n = fnum(v); return n != null && n >= lo && n <= hi ? n : null; };
    var weights = {};
    if (e.weights && typeof e.weights === 'object') Object.keys(e.weights).forEach(function (id) {
      var n = r(e.weights[id], 0, 500); if (/^[A-Za-z0-9_\-]{1,60}$/.test(id) && n != null) weights[id] = n;
    });
    return { date: k, weightKg: r(e.weightKg, 30, 350), kcal: r(e.kcal, 0, 10000), proteinG: r(e.proteinG, 0, 600), cardioMin: r(e.cardioMin, 0, 600),
             sleepH: r(e.sleepH, 0, 16), done: boolMap(e.done, /^[a-z]{2,12}$/), meals: boolMap(e.meals, /^[0-5]$/), weights: weights,
             penaltyDone: e.penaltyDone === true, restOk: e.restOk === true,
             keys: Array.isArray(e.keys) ? e.keys.filter(function (x) { return typeof x === 'string' && /^[a-z]{2,12}$/.test(x); }).slice(0, 10) : undefined };
  }
  function cleanEntries(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && raw[k] && typeof raw[k] === 'object' && k <= today()) out[k] = cleanEntry(raw[k], k);
    });
    return out;
  }
  function cleanState(d) {
    d = d && typeof d === 'object' ? d : {};
    return { profile: cleanProfile(d.profile), entries: cleanEntries(d.entries), maintenance: d.maintenance === true,
             settings: { units: d.settings && d.settings.units === 'imperial' ? 'imperial' : 'metric',
                         msgHidden: d.settings && typeof d.settings.msgHidden === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.settings.msgHidden) ? d.settings.msgHidden : null } };
  }
  function load() {
    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = mem; }
    var s = null;
    try { s = raw ? JSON.parse(raw) : null; } catch (e) { s = null; }
    var st = cleanState(s);
    if (raw && !st.profile) { try { window.localStorage.setItem(KEY + '.bak', raw); } catch (e) { /* ignore */ } }
    return st;
  }
  function save() {
    var raw = JSON.stringify(S);
    try { window.localStorage.setItem(KEY, raw); } catch (e) { mem = raw; }
  }

  var S = load();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
  var view = S.profile ? 'today' : 'welcome';
  var day = today(), planTab = 'training', mealDay = E.weekdayOf(today()), step = 0, draft = null, lastView = null, editOne = null, forgeTimer = null;

  function ctx() {
    var es = Object.keys(S.entries).sort().map(function (k) { return S.entries[k]; });
    var a = E.analyze(S.profile, es, today());
    var plan = E.buildPlan(S.profile, a.currentKg, { maintenance: !!S.maintenance, today: today() });
    // A new schedule replaces today's list, unless today's workout is already finished.
    var te = S.entries[today()], tp = plan.training.week[E.weekdayOf(today())];
    if (te && te.keys && E.dayPlanFor(tp, te, false) === tp) te.keys = tp.exercises.map(function (x) { return x.key; });
    var st = E.stats(S.entries, plan, today(), firstDay());
    // Exercises change every two weeks, so a past day shows the block it belongs to.
    var weeks = {}; weeks[plan.training.block] = plan.training.week;
    var weekOf = function (d) {
      var b = E.blockIndex(S.profile.createdAt, d);
      return weeks[b] || (weeks[b] = E.training(S.profile, plan.maintenance, b).week);
    };
    return { es: es, a: a, plan: plan, st: st, weekOf: weekOf };
  }
  function entry(d, plan) {
    var e = S.entries[d] || (S.entries[d] = cleanEntry({}, d));
    if (!e.keys) e.keys = plan.training.week[E.weekdayOf(d)].exercises.map(function (x) { return x.key; });
    return e;
  }
  function firstDay() { return E.addDays(S.profile.createdAt, 1); }   // the setup day never counts as a miss
  function lastWeight(id, before) {
    var ks = Object.keys(S.entries).sort().reverse();
    for (var i = 0; i < ks.length; i++) { if (ks[i] < before && S.entries[ks[i]].weights && S.entries[ks[i]].weights[id] != null) return S.entries[ks[i]].weights[id]; }
    return null;
  }

  /* ---------- shell ---------- */
  function render() {
    try { renderInner(); } catch (err) {
      $('#app').innerHTML = '<main class="pad"><section class="win"><h2>[ System ] Error</h2><p>Something in the saved data could not be shown. Download a backup, then reset.</p>' +
        '<button class="btn ghost" id="exp">Export backup</button> <button class="btn danger" id="reset">Reset everything</button><p class="hint">' + esc(err && err.message || err) + '</p></section></main>';
      bindData();
    }
  }
  var FLOW = { welcome: 1, setup: 1, forge: 1, reveal: 1, rules: 1, oath: 1 };
  function renderInner() {
    var locked = S.profile && !E.screen(S.profile).ok;
    if (!S.profile && !FLOW[view]) view = 'welcome';
    if (S.profile && (view === 'welcome' || ((view === 'reveal' || view === 'rules' || view === 'oath' || view === 'forge') && !draft))) view = 'today';
    var showTabs = S.profile && !locked && !FLOW[view];
    var body;
    if (view === 'welcome') body = welcomeView();
    else if (view === 'setup') body = setupView();
    else if (view === 'forge') body = forgeView();
    else if (view === 'reveal') body = revealView();
    else if (view === 'rules') body = rulesView();
    else if (view === 'oath') body = oathView();
    else if (locked) body = lockView();
    else body = ({ today: todayView, status: statusView, plan: planView, settings: settingsView }[view] || todayView)();
    var bare = FLOW[view] && view !== 'welcome';
    $('#app').innerHTML =
      (bare ? '' : '<header class="top"><div class="logo">ASCEND<small>BODY LEVELING SYSTEM</small></div>' +
      (showTabs ? '<button class="iconbtn" data-go="settings" aria-label="Settings">' + ICON.gear + '</button>' : '') + '</header>') +
      '<main class="pad' + (bare ? ' bare' : '') + (FLOW[view] ? ' flow' : '') + (view !== lastView ? ' fresh' : '') + '" id="main">' + body + '</main>' +
      (showTabs ? '<nav class="tabbar">' +
        [['today', 'Today', ICON.sword], ['status', 'Status', ICON.user], ['plan', 'Plan', ICON.scroll]].map(function (t) {
          return '<button data-go="' + t[0] + '" class="' + (view === t[0] ? 'on' : '') + '">' + t[2] + '<span>' + t[1] + '</span></button>';
        }).join('') + '</nav>' : '');
    lastView = view;
    bind();
    if (view === 'status') drawChart();
    if (view === 'forge') runForge();
  }

  var ICON = {
    gear: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    sword: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2 4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    scroll: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 3h11a2 2 0 0 1 2 2v2h-4M8 3a2 2 0 0 0-2 2v14a2 2 0 0 1-2 2h11a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2M10 8h4M10 12h4M10 16h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-10"/></svg>',
    left: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 5-7 7 7 7"/></svg>',
    right: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 5 7 7-7 7"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg>',
    scale: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 9a5 5 0 0 1 8 0l-3 3"/></svg>',
    food: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 3v8a3 3 0 0 0 6 0V3M7 3v18M17 21V3c-2 1-3 4-3 7s1 4 3 4"/></svg>'
  };

  /* ---------- welcome + one-question-per-screen setup ---------- */
  function standalone() { return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); }
  function welcomeView() {
    return '<section class="hero"><div class="hero-art">' + A.hunter(210) + '</div>' +
      '<p class="sys center">[ SYSTEM ]</p><h1 class="center">You have been chosen.</h1>' +
      '<p class="center dim">Answer a few questions. The System will forge your plan from real research: today\u2019s workout with photos, sets and reps, and today\u2019s meals. Clear daily quests to level up. Skip a workout and you pay a penalty.</p>' +
      (!standalone() ? '<div class="alert info small">On iPhone, install first: tap <b>Share</b> \u2192 <b>Add to Home Screen</b>, then open ASCEND from your home screen. Data saved in Safari stays in Safari.</div>' : '') +
      '</section><div class="cta"><button class="btn big" data-go="setup">Begin awakening</button></div>';
  }
  function sigil() { return A.gate(120); }

  function ocard(o, cur, name) {
    return '<button type="button" class="opt' + (String(cur) === String(o[0]) ? ' on' : '') + '" data-opt="' + name + '" data-val="' + esc(o[0]) + '">' +
      (o[3] ? '<span class="ovis">' + o[3] + '</span>' : '') + '<span class="otxt"><b>' + o[1] + '</b>' + (o[2] ? '<small>' + o[2] + '</small>' : '') + '</span><span class="ochk">' + ICON.check + '</span></button>';
  }
  function cards(name, opts, cur, grid) { return '<div class="opts' + (grid ? ' grid' : '') + '">' + opts.map(function (o) { return ocard(o, cur, name); }).join('') + '</div>'; }
  function photo(id) { var db = EXDB[id]; return db ? '<span class="ophoto"><img src="' + db.img[0] + '" alt=""></span>' : A.icon('target', 32); }
  function bigNum(id, val, unit, mode) { return '<div class="bignum"><input id="' + id + '" type="number" inputmode="' + (mode || 'decimal') + '" step="0.1" value="' + esc(val == null ? '' : val) + '"><span>' + unit + '</span></div>'; }
  function optVal(name) { var b = document.querySelector('[data-opt="' + name + '"].on'); return b ? b.dataset.val : null; }

  // Each question: id, art (icon), title, sub, body(p), read(p) -> errors. Answers live in `draft` until the oath.
  var Q = [
    { id: 'name', icon: 'user', title: 'What should the System call you?', sub: 'Your hunter name. You can leave it empty.',
      body: function (p) { return '<input id="q_name" class="bigtext" maxlength="24" autocomplete="nickname" placeholder="Hunter" value="' + esc(p.name || '') + '">'; },
      read: function (p) { p.name = ($('#q_name').value || '').trim().slice(0, 24); return []; } },
    { id: 'path', icon: 'crown', title: 'Choose your path', sub: 'This sets your emblem and title. Your plan always trains strength and cardio.',
      body: function (p) { return cards('path', ['warrior', 'ranger', 'guardian'].map(function (k) { return [k, A.PATHS[k].name, A.PATHS[k].line, A.emblem(k, 56)]; }), p.path); },
      read: function (p) { p.path = optVal('path'); return p.path ? [] : ['Choose a path.']; } },
    { id: 'sex', icon: 'user', title: 'Your body type', sub: 'The calorie formula is different for men and women (\u00a73.1).',
      body: function (p) { return cards('sex', [['male', 'Male', '', A.icon('male', 34)], ['female', 'Female', '', A.icon('female', 34)]], p.sex, true); },
      read: function (p) { p.sex = optVal('sex'); return p.sex ? [] : ['Choose one.']; } },
    { id: 'age', icon: 'calendar', title: 'How old are you?', sub: 'Your burn rate drops a little with age.',
      body: function (p) { return bigNum('q_age', p.age, 'years', 'numeric'); },
      read: function (p) { p.age = fnum($('#q_age').value); return p.age >= 13 && p.age <= 100 ? [] : ['Age must be between 13 and 100.']; } },
    { id: 'height', icon: 'ruler', title: 'How tall are you?', sub: '',
      body: function (p) {
        var units = seg('units', [['metric', 'cm'], ['imperial', 'ft / in']], S.settings.units);
        if (!imp()) return units + bigNum('q_h', p.heightCm ? E.round(p.heightCm, 1) : '', 'cm');
        var hIn = p.heightCm ? Math.round(p.heightCm / C.IN_TO_CM) : null;
        return units + '<div class="row2"><div class="bignum"><input id="q_hft" type="number" inputmode="numeric" value="' + (hIn ? Math.floor(hIn / 12) : '') + '"><span>ft</span></div><div class="bignum"><input id="q_hin" type="number" inputmode="numeric" value="' + (hIn != null ? hIn % 12 : '') + '"><span>in</span></div></div>';
      },
      read: function (p) {
        var tin = (fnum(($('#q_hft') || {}).value) || 0) * 12 + (fnum(($('#q_hin') || {}).value) || 0);
        if (imp()) { if (!(p.heightCm && Math.round(p.heightCm / C.IN_TO_CM) === tin)) p.heightCm = tin * C.IN_TO_CM || null; } else p.heightCm = fnum(($('#q_h') || {}).value);
        return p.heightCm >= 120 && p.heightCm <= 230 ? [] : ['Height must be between 120 and 230 cm (3 ft 11 in to 7 ft 6 in).'];
      } },
    { id: 'weight', icon: 'scale', title: 'What do you weigh today?', sub: 'Weigh in the morning, after the bathroom (\u00a710).',
      body: function (p) { return seg('units', [['metric', 'kg'], ['imperial', 'lb']], S.settings.units) + bigNum('q_w', wVal(p.weightKg), uW()); },
      read: function (p) { p.weightKg = wIn($('#q_w').value); return p.weightKg >= 35 && p.weightKg <= 300 ? [] : ['Weight must be between 35 and 300 kg (77 to 660 lb).']; } },
    { id: 'goal', icon: 'target', title: 'How much do you want to lose?', sub: '',
      body: function (p) {
        var gw = p.weightKg && p.goalLossKg ? p.weightKg - p.goalLossKg : null;
        return bigNum('q_goal', wVal(p.goalLossKg), uW()) + '<p class="dim center" id="q_goalnote">' + (gw ? 'Goal weight: <b>' + esc(wOut(gw)) + '</b>' : 'Your milestones will be 5%, 10% and 15% of your start weight (\u00a74).') + '</p>';
      },
      read: function (p) {
        p.goalLossKg = wIn($('#q_goal').value);
        if (!(p.goalLossKg > 0)) return ['Enter how much you want to lose.'];
        var gc = E.goalCheck(p); return gc.ok ? [] : [gc.maxLossKg > 0.5 ? 'That goal is too low for your height. The most you can safely aim to lose is ' + wOut(gc.maxLossKg) + ' (\u00a78.3).' : 'You are already at or near the low end of a healthy weight, so the System will not set a weight-loss goal (\u00a78.3).'];
      } },
    { id: 'pace', icon: 'bolt', title: 'Choose your pace', sub: 'Both stay inside the safe range (\u00a74).',
      body: function (p) { return cards('pace', [['steady', 'Steady', '500 kcal a day below your burn. About 0.45 kg (1 lb) a week.', A.icon('shield', 34)], ['max', 'Fastest safe', 'Up to 1% of your weight or 0.9 kg (2 lb) a week, whichever is less.', A.icon('bolt', 34)]], p.pace); },
      read: function (p) { p.pace = optVal('pace'); return p.pace ? [] : ['Choose a pace.']; } },
    { id: 'rest', icon: 'moon', title: 'Pick your rest days', sub: 'Tap the days you will NOT train. The System puts push and pull days on the rest.',
      body: function (p) {
        return '<div class="weekpick">' + E.DAY_NAMES.map(function (d, i) { var r = p.restDays.indexOf(i) !== -1; return '<button type="button" data-rest="' + i + '" class="' + (r ? 'rest' : 'train') + '"><span>' + d + '</span>' + A.icon(r ? 'moon' : 'flame', 22) + '<small>' + (r ? 'Rest' : 'Train') + '</small></button>'; }).join('') + '</div>' +
          '<p class="center"><b>' + (7 - p.restDays.length) + '</b> training days a week</p>';
      },
      read: function (p) { return p.restDays.length <= 6 ? [] : ['Leave at least one training day.']; } },
    { id: 'minutes', icon: 'clock', title: 'How much time can you train each day?', sub: 'Lifting takes about two thirds, up to 50 minutes; the rest becomes cardio.',
      body: function (p) {
        return '<div class="stepper big"><button type="button" data-min="-5">\u2212</button><input id="q_min" type="number" inputmode="numeric" value="' + esc(p.dailyMinutes || 45) + '"><span>min</span><button type="button" data-min="5">+</button></div>' +
          '<div class="chips center">' + [20, 30, 45, 60, 90].map(function (m) { return '<button type="button" data-minset="' + m + '" class="' + (p.dailyMinutes === m ? 'on' : '') + '">' + m + ' min</button>'; }).join('') + '</div>';
      },
      read: function (p) { p.dailyMinutes = fnum($('#q_min').value); return p.dailyMinutes >= 10 && p.dailyMinutes <= 180 ? [] : ['Training time must be between 10 and 180 minutes.']; } },
    { id: 'time', icon: 'sun', title: 'When do you usually train?', sub: '',
      body: function (p) { return cards('workoutTime', [['morning', 'Morning', 'Before work or school', A.icon('sunrise', 34)], ['midday', 'Midday', 'Lunch break', A.icon('sun', 34)], ['evening', 'Evening', 'After the day is done', A.icon('moon', 34)]], p.workoutTime); },
      read: function (p) { p.workoutTime = optVal('workoutTime'); return p.workoutTime ? [] : ['Choose one.']; } },
    { id: 'equipment', icon: 'dumbbell', title: 'Where will you train?', sub: 'The System picks exercises you can actually do.',
      body: function (p) { return cards('equipment', [['none', 'Home, no equipment', 'Push-ups, squats, lunges, planks', photo('Pushups')], ['dumbbells', 'Dumbbells', 'Goblet squats, rows, presses', photo('Goblet_Squat')], ['gym', 'Gym', 'Barbell, machines and cables', photo('Barbell_Bench_Press_-_Medium_Grip')]], p.equipment); },
      read: function (p) { p.equipment = optVal('equipment'); if (p.equipment && !draft._cardioSet) p.cardioType = p.equipment === 'gym' ? 'incline' : 'walk'; return p.equipment ? [] : ['Choose one.']; } },
    { id: 'experience', icon: 'crown', title: 'Your lifting experience', sub: '',
      body: function (p) { return cards('experience', [['beginner', 'New or returning', '3 sets of 8\u201312 reps. Learn the moves first.', A.icon('seed', 34)], ['trained', 'I lift regularly', '4 sets of 6\u201312 reps, interval cardio, more protein (\u00a75.2).', A.icon('crown', 34)]], p.experience); },
      read: function (p) { p.experience = optVal('experience'); return p.experience ? [] : ['Choose one.']; } },
    { id: 'cardio', icon: 'flame', title: 'Pick your cardio', sub: 'You need 150\u2013300 minutes a week for real fat loss (\u00a76).',
      body: function (p) { return cards('cardioType', Object.keys(E.CARDIO_TYPES).map(function (k) { return [k, E.CARDIO_TYPES[k][0], '', photo(E.CARDIO_TYPES[k][1])]; }), p.cardioType, true) +
        '<label class="check"><input type="checkbox" id="q_job"' + (p.physicalJob ? ' checked' : '') + '>My job is physical (on my feet, lifting)</label>'; },
      read: function (p) { var cv = optVal('cardioType'); if (cv && cv !== p.cardioType) draft._cardioSet = true; p.cardioType = cv; p.physicalJob = $('#q_job').checked; return p.cardioType ? [] : ['Choose one.']; } },
    { id: 'diet', icon: 'plate', title: 'How do you like to eat?', sub: 'Any style works when calories match (\u00a72). Pick the one you can stick to.',
      body: function (p) { return cards('dietStyle', [['balanced', 'Balanced', 'A bit of everything', A.icon('plate', 34)], ['lowcarb', 'Lower carb', 'More protein and fat, less bread and rice', A.icon('meat', 34)], ['lowfat', 'Lower fat', 'More carbs, less oil and fatty food', A.icon('bread', 34)], ['fasting', 'Intermittent fasting 16:8', 'Eat only between 12:00 and 20:00', A.icon('clock', 34)]], p.dietStyle); },
      read: function (p) { var v = optVal('dietStyle'); if (v && v !== p.dietStyle) p.mealsPerDay = v === 'fasting' ? 2 : 4; p.dietStyle = v; return v ? [] : ['Choose one.']; } },
    { id: 'meals', icon: 'plate', title: 'How many meals a day?', sub: '',
      body: function (p) {
        return p.dietStyle === 'fasting'
          ? cards('mealsPerDay', [['2', '2 meals', '12:00 and 19:30', A.icon('plate', 34)], ['3', '2 meals + a snack', '12:00, 15:30 and 19:30', A.icon('drop', 34)]], String(p.mealsPerDay === 3 ? 3 : 2))
          : cards('mealsPerDay', [['3', '3 meals', 'Breakfast, lunch and dinner', A.icon('plate', 34)], ['4', '3 meals + a snack', 'Plus an afternoon snack', A.icon('drop', 34)]], String(p.mealsPerDay === 3 ? 3 : 4));
      },
      read: function (p) { p.mealsPerDay = +optVal('mealsPerDay'); return p.mealsPerDay ? [] : ['Choose one.']; } },
    { id: 'food', icon: 'leaf', title: 'What do you eat?', sub: '',
      body: function (p) { return cards('foodPref', [['any', 'Everything', 'Meat, fish, eggs, dairy, plants', A.icon('meat', 34)], ['vegetarian', 'Vegetarian', 'No meat or fish', A.icon('leaf', 34)]], p.foodPref, true); },
      read: function (p) { p.foodPref = optVal('foodPref'); return p.foodPref ? [] : ['Choose one.']; } },
    { id: 'safety', icon: 'heart', title: 'Safety check', sub: 'Some people need a doctor\u2019s plan instead (\u00a78.3). Tick anything that applies.',
      body: function (p) { return chk('q_preg', 'I am pregnant or breastfeeding', p.pregnant) + chk('q_ed', 'I have a history of an eating disorder', p.eatingDisorder) +
        chk('q_dm', 'I take diabetes medication', p.diabetesMeds) + chk('q_gs', 'I have gallstones', p.gallstones) + chk('q_clr', 'A clinician has cleared me for a calorie deficit', p.clinicianCleared); },
      read: function (p) { p.pregnant = $('#q_preg').checked; p.eatingDisorder = $('#q_ed').checked; p.diabetesMeds = $('#q_dm').checked; p.gallstones = $('#q_gs').checked; p.clinicianCleared = $('#q_clr').checked; return []; } }
  ];
  function qIndex(id) { for (var i = 0; i < Q.length; i++) if (Q[i].id === id) return i; return 0; }
  function newDraft() {
    return { name: '', path: null, sex: null, age: null, heightCm: null, weightKg: null, goalLossKg: null, pace: 'steady', restDays: [5, 6], dailyMinutes: 45,
      workoutTime: 'evening', equipment: null, experience: null, cardioType: 'walk', dietStyle: 'balanced', mealsPerDay: 4, foodPref: 'any' };
  }

  function setupView() {
    if (!draft) draft = S.profile ? JSON.parse(JSON.stringify(S.profile)) : newDraft();
    var q = Q[step], single = !!editOne;
    var pct = Math.round((step + 1) / Q.length * 100);
    return (single ? '' : '<div class="qprog"><i style="width:' + pct + '%"></i></div><div class="qcount">' + (step + 1) + ' / ' + Q.length + '</div>') +
      '<section class="qscreen"><div class="qicon">' + A.icon(q.icon, 30) + '</div><h1>' + esc(q.title) + '</h1>' + (q.sub ? '<p class="dim">' + esc(q.sub) + '</p>' : '') +
      '<form id="qform" novalidate>' + q.body(draft) + '<div id="ferr"></div></form></section>' +
      '<div class="cta">' + (step > 0 || single || S.profile ? '<button type="button" class="btn ghost" id="qback">' + (single || (step === 0 && S.profile) ? 'Cancel' : 'Back') + '</button>' : '') +
      '<button type="button" class="btn grow" id="qnext">' + (single ? 'Save' : step === Q.length - 1 ? 'Forge my plan' : 'Next') + '</button></div>';
  }

  // Plan reveal, after the last question and before the oath.
  function forgeView() {
    return '<section class="hero center"><div class="hero-art spin">' + A.gate(190) + '</div><p class="sys">[ SYSTEM ]</p><h1>Forging your plan\u2026</h1>' +
      '<ul class="forge" id="forge"><li>Reading your body scan</li><li>Calculating your burn (Mifflin\u2013St Jeor)</li><li>Setting a safe deficit</li><li>Building your weekly training</li><li>Writing your meal list</li></ul></section>';
  }
  function revealView() {
    var p = draft, pl = E.buildPlan(p, p.weightKg, {}), n = pl.nutrition, tr = pl.training;
    var path = A.PATHS[p.path] || A.PATHS.guardian;
    return '<section class="hero center"><div class="emb">' + A.emblem(p.path, 92) + '</div><p class="sys">[ SYSTEM ] Status assigned</p><h1>' + esc(p.name || 'Hunter') + '</h1>' +
      '<p class="dim">' + esc(path.name) + ' \u00b7 Rank E \u00b7 Level 1</p></section>' +
      '<section class="win"><h2>Your plan</h2><div class="grid2">' +
      stat('Eat', n.targetKcal + ' kcal', 'per day') + stat('Protein', n.proteinG + ' g', 'per day') +
      stat('Train', tr.strengthPerWeek + '\u00d7 strength', tr.cardioMinWeek + ' min cardio / week') + stat('Goal', wOut(pl.goalWeightKg), pl.projection.slowWeeks ? 'in about ' + pl.projection.fastWeeks + '\u2013' + pl.projection.slowWeeks + ' weeks' : 'in ' + pl.projection.fastWeeks + '+ weeks') +
      '</div>' + radar(p, pl) + '<p class="hint center">Numbers come from the research: Mifflin\u2013St Jeor burn, a safe deficit, and protein targets.</p></section>' +
      '<div class="cta"><button class="btn big" id="toRules">Continue</button></div>';
  }
  // Plan balance chart: how the plan stacks up against the research targets.
  function radar(p, pl) {
    var n = pl.nutrition, tr = pl.training;
    var axes = [['STR', Math.min(1, tr.strengthPerWeek / 3)], ['AGI', Math.min(1, tr.cardioMinWeek / 300)], ['VIT', 1], ['FUEL', Math.min(1, n.proteinG / (n.proteinRefKg * 1.6))], ['DIS', Math.min(1, (7 - p.restDays.length) / 6)]];
    var cx = 110, cy = 100, R = 72, pts = [], grid = '', labels = '';
    axes.forEach(function (a, i) {
      var ang = -Math.PI / 2 + i * 2 * Math.PI / axes.length, v = Math.max(0.15, a[1]);
      pts.push((cx + Math.cos(ang) * R * v).toFixed(1) + ',' + (cy + Math.sin(ang) * R * v).toFixed(1));
      grid += '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + Math.cos(ang) * R).toFixed(1) + '" y2="' + (cy + Math.sin(ang) * R).toFixed(1) + '" stroke="rgba(90,170,255,.25)"/>';
      labels += '<text x="' + (cx + Math.cos(ang) * (R + 16)).toFixed(1) + '" y="' + (cy + Math.sin(ang) * (R + 16) + 4).toFixed(1) + '" fill="#8ea3c7" font-size="11" font-family="monospace" text-anchor="middle">' + a[0] + '</text>';
    });
    var ring = function (f) { return '<polygon fill="none" stroke="rgba(90,170,255,.18)" points="' + axes.map(function (a, i) { var ang = -Math.PI / 2 + i * 2 * Math.PI / axes.length; return (cx + Math.cos(ang) * R * f).toFixed(1) + ',' + (cy + Math.sin(ang) * R * f).toFixed(1); }).join(' ') + '"/>'; };
    return '<svg class="radar" viewBox="0 0 220 200" aria-label="Plan balance">' + ring(1) + ring(0.66) + ring(0.33) + grid +
      '<polygon points="' + pts.join(' ') + '" fill="rgba(63,169,255,.25)" stroke="#3fa9ff" stroke-width="2"/>' + labels + '</svg>';
  }
  function rulesView() {
    return '<section class="hero center"><div class="hero-art">' + A.icon('skull', 84, '#f43f5e') + '</div><p class="sys" style="color:var(--bad)">[ SYSTEM ] Rules of the gate</p><h1>Hard mode is always on.</h1></section>' +
      '<section class="win penalty"><ul class="rules">' +
      '<li>' + A.icon('flame', 22) + '<span><b>Clear your daily quest.</b> Workout, meals, sleep and a morning weigh-in. Each tick earns XP.</span></li>' +
      '<li>' + A.icon('skull', 22) + '<span><b>Skip a workout and you pay.</b> You lose 30 XP, and a penalty quest of 15 extra cardio minutes is added to your next training day.</span></li>' +
      '<li>' + A.icon('shield', 22) + '<span><b>Penalties never stack.</b> Rest days stay rest days, so one bad day can\u2019t snowball into over-training.</span></li>' +
      '<li>' + A.icon('crown', 22) + '<span><b>Rank up from E to S</b> by clearing quests day after day.</span></li></ul></section>' +
      '<div class="cta"><button class="btn big" id="toOath">I understand</button></div>';
  }
  function oathView() {
    return '<section class="hero center"><div class="hero-art">' + A.hunter(170) + '</div><p class="sys">[ SYSTEM ]</p><h1>Will you accept the quests?</h1>' +
      '<p class="dim">From today the System gives you a daily quest. Clear it, or face the penalty.</p></section>' +
      '<div class="cta col"><button class="btn big" id="oathYes">I accept</button><button class="btn ghost" id="oathNo">Not yet</button></div>';
  }
  function field(label, inner) { return '<div class="field"><label>' + label + '</label>' + inner + '</div>'; }
  function seg(name, opts, cur) { return '<div class="seg" data-seg="' + name + '">' + opts.map(function (o) { return '<button type="button" data-val="' + o[0] + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function chk(id, l, on) { return '<label class="check"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '>' + l + '</label>'; }
  function segVal(name) { var b = document.querySelector('[data-seg="' + name + '"] .on'); return b ? b.dataset.val : null; }

  function lockView() {
    var sc = E.screen(S.profile);
    return '<section class="win"><h2>[ System ] Access restricted</h2>' +
      sc.blocks.map(function (b) { return '<div class="alert danger">' + esc(b.text) + '</div>'; }).join('') +
      '<p>For your safety the System will not set a calorie deficit for you ' + cite('\u00a78.3') + '. A doctor or registered dietitian can build a plan that fits.</p>' +
      '<div class="btnrow"><button class="btn" id="editProfile">Change my answers</button><button class="btn ghost" id="exp">Export backup</button></div></section>';
  }

  // How much of a day's quest is done: {got, total, pct, rest}.
  function dayProgress(d, x) {
    var pl = x.plan, meals = pl.meals.days[E.weekdayOf(d)].meals;
    var e = S.entries[d] || cleanEntry({}, d), done = e.done || {}, dp = E.dayPlanFor(x.weekOf(d)[E.weekdayOf(d)], e, d < today());
    var pen = E.penaltyFor(d, pl.training.week, S.entries, firstDay());
    var q = E.questStatus(e, pl.nutrition, dp, meals);
    var total = dp.exercises.length + meals.length + 2 + (dp.type === 'rest' ? 1 : 0) + (pen ? 1 : 0);
    var got = dp.exercises.filter(function (x2) { return done[x2.key]; }).length + meals.filter(function (m, i) { return e.meals[i]; }).length +
      (q.weigh ? 1 : 0) + (q.sleep ? 1 : 0) + (dp.type === 'rest' && e.restOk ? 1 : 0) + (pen && e.penaltyDone ? 1 : 0);
    return { got: got, total: total, pct: Math.round(got / total * 100), rest: dp.type === 'rest', pen: pen, q: q, e: e, dp: dp, meals: meals,
             clear: q.all && (!pen || e.penaltyDone), missed: dp.type !== 'rest' && d < today() && d >= firstDay() && !E.workoutDone(dp, e) };
  }
  function dayNo() { return Math.max(1, Math.round((Date.parse(today()) - Date.parse(S.profile.createdAt)) / 864e5) + 1); }
  function weekStrip(x) {
    var mon = E.addDays(day, -E.weekdayOf(day)), t = today(), min = E.addDays(t, -60), out = '';
    for (var i = 0; i < 7; i++) {
      var d = E.addDays(mon, i), fut = d > t, old = d < min || d < S.profile.createdAt, pr = fut || old ? null : dayProgress(d, x);
      var cls = 'wsd' + (d === day ? ' sel' : '') + (d === t ? ' now' : '') + (fut ? ' fut' : '') + (pr && pr.clear ? ' clear' : '') + (pr && pr.missed ? ' miss' : '');
      out += '<button class="' + cls + '"' + (fut || old ? ' disabled' : ' data-day="' + d + '"') + '><small>' + E.DAY_NAMES[i].charAt(0) + '</small>' +
        '<span class="wring" style="--p:' + (pr ? pr.pct : 0) + '"><b>' + (+d.slice(8)) + '</b></span></button>';
    }
    return '<div class="weekstrip"><button class="iconbtn" id="prevWeek" aria-label="Previous week"' + (mon <= S.profile.createdAt || mon <= min ? ' disabled' : '') + '>' + ICON.left + '</button><div class="wsdays">' + out + '</div>' +
      '<button class="iconbtn" id="nextWeek" aria-label="Next week"' + (E.addDays(mon, 7) > t ? ' disabled' : '') + '>' + ICON.right + '</button></div>';
  }
  function sysMessage() {
    var t = today();
    if (S.settings.msgHidden === t || day !== t) return '';
    var i = Math.abs(Math.round(Date.parse(t) / 864e5)) % A.MESSAGES.length;
    return '<section class="msgcard"><div class="msgart">' + A.gate(54) + '</div><div class="grow"><div class="sys">[ SYSTEM ] Message</div><p>' + esc(A.MESSAGES[i]) + '</p></div>' +
      '<button class="iconbtn" id="msgHide" aria-label="Hide message">\u00d7</button></section>';
  }

  /* ---------- TODAY ---------- */
  function todayView() {
    var x = ctx(), pl = x.plan, n = pl.nutrition, pr = dayProgress(day, x);
    var dp = pr.dp, meals = pr.meals, e = pr.e, done = e.done || {}, pen = pr.pen, q = pr.q;
    var total = pr.total, got = pr.got, pct = pr.pct, isToday = day === today(), allClear = pr.clear;
    var path = A.PATHS[S.profile.path] || A.PATHS.guardian;
    var html = '<section class="dayhead"><div class="dh-emb">' + A.emblem(S.profile.path, 46) + '</div><div class="grow"><div class="sys">Day ' + dayNo() + ' \u00b7 ' + esc(path.name) + '</div>' +
      '<div class="hname">' + esc(S.profile.name || 'Hunter') + '</div></div>' +
      '<div class="pill flame">' + A.icon('flame', 18) + '<b>' + x.st.streak + '</b></div><div class="pill lv">LV <b>' + x.st.level + '</b></div></section>';
    html += weekStrip(x) + sysMessage();
    html += '<div class="dayline"><span class="sys">' + (isToday ? 'Daily quest' : 'Quest log') + '</span> <b>' + esc(prettyDate(day)) + '</b>' + (isToday ? '' : ' <button class="btn small ghost" data-day="' + today() + '">Back to today</button>') + '</div>';
    html += '<section class="win questhead' + (allClear ? ' clear' : '') + '"><div class="ring" style="--p:' + pct + '"><b>' + pct + '%</b></div><div><div class="sys">' +
      (allClear ? 'Quest complete' : 'Quest in progress') + '</div><div class="qtitle">' + esc(dp.type === 'rest' ? 'Recovery day' : dp.title + (dp.minutes ? ' \u00b7 ' + dp.minutes + ' min' : '')) + '</div>' +
      '<div class="dim small">' + got + ' of ' + total + ' done \u00b7 LV. ' + x.st.level + ' ' + x.st.rank + '-Rank</div></div></section>';

    if (pen) {
      var ct = E.CARDIO_TYPES[S.profile.cardioType] || E.CARDIO_TYPES.walk;
      html += '<section class="win penalty"><h2>\u26a0 Penalty quest</h2><p>You did not finish <b>' + esc(pen.missedTitle) + '</b> on ' + esc(prettyDate(pen.missedDate)) + '. The System adds a penalty to today. Tap the square when it\u2019s done.</p>' +
        card({ key: 'penalty', id: ct[1], name: 'Penalty: ' + ct[0], kind: 'cardio', minutes: pen.minutes }, !!e.penaltyDone, undefined, 'penalty') +
        '<p class="hint">Clear it to win back ' + pen.xp + ' XP. Penalties never stack, so one missed day can\u2019t pile up ' + guess('Game rule') + '</p></section>';
    }

    html += '<section class="win"><h2>' + ICON.sword + ' ' + (dp.type === 'rest' ? 'Recovery' : esc(dp.type === 'strength' ? dp.title : 'Workout')) + '</h2>' + (dp.muscles ? '<p class="muscles">' + esc(dp.muscles) + '</p>' : '');
    if (dp.type === 'rest') {
      html += '<p class="dim">' + esc(dp.note) + '</p>' + tick('restOk', 'Rested or did an easy walk', e.restOk);
    } else {
      html += '<p class="hint">' + esc(dp.note) + ' Tap the square when you finish each one.</p>' +
        (isToday && dp.exercises.some(function (ex) { return ex.fresh; }) && E.blockInfo(S.profile.createdAt, day).start > E.addDays(day, -7) ? '<div class="alert info">New two-week block. Exercises marked NEW replace the old ones. Start light and learn the move first.</div>' : '') + dp.exercises.map(function (ex) {
        return card(ex, !!done[ex.key], ex.weighted ? (e.weights[ex.id] != null ? e.weights[ex.id] : null) : undefined);
      }).join('');
    }
    html += '</section>';

    html += '<section class="win"><h2>' + ICON.food + ' Fuel <span class="tag">' + n.targetKcal + ' kcal \u00b7 ' + n.proteinG + ' g protein</span></h2>' +
      meals.map(function (m, i) {
        var on = !!e.meals[i];
        return '<button class="mealrow' + (on ? ' on' : '') + '" data-meal="' + i + '"><span class="box">' + ICON.check + '</span><span class="mtxt"><b>' + esc(m.time + ' \u00b7 ' + m.label) + '</b> <span class="dim small">' + m.kcal + ' kcal \u00b7 ' + m.protein + ' g protein</span><span class="small mitems">' +
          m.items.map(function (it) { return esc(it.g + ' g ' + it.name); }).join(' \u00b7 ') + '</span></span></button>';
      }).join('') + '<p class="hint">Ate something else? Swap for a similar food and still tick it. Skip the tick if you went way over.</p></section>';

    html += '<section class="win"><h2>' + ICON.scale + ' Body</h2><div class="field"><label>Morning weight (' + uW() + ')</label><div class="inline"><input id="wIn" type="number" inputmode="decimal" step="0.1" placeholder="' + esc(wVal(x.a.currentKg)) + '" value="' + esc(e.weightKg ? wVal(e.weightKg) : '') + '"><button class="btn" id="wSave">' + (e.weightKg ? 'Update' : 'Save') + '</button></div><div class="hint">After the bathroom, before eating ' + cite('\u00a710') + '</div></div>' +
      '<label>' + ICON.moon + ' Sleep last night</label>' + seg('sleep', [['5.5', 'Under 6 h'], ['6.5', '6\u20137 h'], ['7.5', '7 h +']], e.sleepH != null ? String(e.sleepH) : '') + '</section>';
    return html;
  }

  function exTag(ex) { return ex.main ? ' <span class="extag main">Main lift</span>' : ex.fresh ? ' <span class="extag">New</span>' : ''; }
  function card(ex, on, weight, cls) {
    var db = EXDB[ex.id], img = db ? '<div class="photo"><img src="' + db.img[0] + '" alt=""><img src="' + db.img[1] + '" alt="" class="f2"></div>' : '<div class="photo none"></div>';
    var dose = !ex.id ? '' : ex.kind === 'cardio' ? ex.minutes + ' min' + (ex.intensity === 'intervals' ? ' \u00b7 intervals' : ' \u00b7 moderate pace') : ex.sets + ' sets \u00d7 ' + ex.reps + (ex.kind === 'core' ? '' : ' reps');
    var wHtml = '';
    if (weight !== undefined) {
      var last = lastWeight(ex.id, day);
      wHtml = '<div class="wrow"><button type="button" class="wbtn" data-wstep="-1" data-ex="' + esc(ex.id) + '">\u2212</button><input class="winput" type="number" inputmode="decimal" step="0.5" data-wex="' + esc(ex.id) + '" placeholder="' + (last != null ? esc(wVal(last)) : '\u2014') + '" value="' + (weight != null ? esc(wVal(weight)) : '') + '"><span>' + uW() + '</span><button type="button" class="wbtn" data-wstep="1" data-ex="' + esc(ex.id) + '">+</button></div>' +
        '<span class="whint">' + (last != null ? 'Last: ' + esc(wOut(last)) + '. Easy? Add a little.' : 'Use a weight that leaves 1\u20133 reps in the tank.') + '</span></div>';
    }
    var steps = db && db.steps.length ? '<details><summary>How to</summary><ol>' + db.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></details>' : '';
    return '<div class="excard' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '">' + img + '<div class="exbody"><div class="exname">' + esc(ex.name) + exTag(ex) + '</div><div class="dose">' + esc(dose) + '</div>' + steps + '</div>' +
      '<button class="tickbtn" data-ex-key="' + esc(ex.key) + '" aria-label="Mark ' + esc(ex.name) + ' done">' + ICON.check + '</button>' + wHtml + '</div>';
  }
  function tick(key, label, on) { return '<button class="mealrow' + (on ? ' on' : '') + '" data-flag="' + key + '"><span class="box">' + ICON.check + '</span><span class="mtxt"><b>' + esc(label) + '</b></span></button>'; }

  function afterChange(d, before, plan) {
    var e = S.entries[d];
    var dp = E.dayPlanFor(plan.training.week[E.weekdayOf(d)], e, d < today()), meals = plan.meals.days[E.weekdayOf(d)].meals, n = plan.nutrition;
    var cm = dp.logged ? e.cardioMin || 0 : 0; if (!dp.logged) dp.exercises.forEach(function (x) { if (x.kind === 'cardio' && e.done[x.key]) cm += x.minutes; });
    if (e.penaltyDone && !dp.logged) cm += E.PENALTY.minutes;
    e.cardioMin = cm || null;
    save();
    var after = E.stats(S.entries, plan, today(), firstDay());
    var gained = after.xp - before.xp;
    var q = E.questStatus(e, n, dp, meals);
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
    if (after.level > before.level) toast('LEVEL UP \u00b7 LV. ' + after.level + (after.rank !== before.rank ? ' \u00b7 ' + after.rank + '-Rank' : ''), 'lvl');
    else if (q.all && gained > 25) toast('QUEST COMPLETE \u00b7 +' + gained + ' XP', 'lvl');
    else if (gained > 0) toast('+' + gained + ' XP');
  }

  /* ---------- STATUS ---------- */
  function statusView() {
    var x = ctx(), p = S.profile, pl = x.plan, n = pl.nutrition, st = x.st, a = x.a;
    var pctXp = Math.round(st.intoLevel / st.needed * 100);
    var lost = p.weightKg - a.currentKg;
    var reached = a.currentKg <= pl.goalWeightKg && x.es.some(function (e) { return e.weightKg; });
    var html = '<section class="win status"><div class="hunter"><div class="rankbox"><div class="emb">' + A.emblem(p.path, 64) + '</div><div class="rank ' + st.rank + '">' + st.rank + '</div></div><div class="grow">' +
      '<div class="sys">Hunter</div><div class="hname">' + esc(p.name || 'Unnamed hunter') + '</div><div class="mono">LV. ' + st.level + ' \u00b7 ' + st.streak + '-day streak</div>' +
      '<div class="bar"><i style="width:' + pctXp + '%"></i></div><div class="hint">' + st.intoLevel + ' / ' + st.needed + ' XP' + (st.misses ? ' \u00b7 ' + st.misses + ' missed workout' + (st.misses > 1 ? 's' : '') + ' (\u2212' + E.PENALTY.xp + ' XP each)' : '') + '</div></div></div>' +
      '<div class="attrs">' + [['STR', st.STR], ['AGI', st.AGI], ['VIT', st.VIT], ['DIS', st.DIS]].map(function (q) { return '<div class="attr"><b>' + q[1] + '</b><span>' + q[0] + '</span></div>'; }).join('') + '</div>' +
      '<p class="hint">STR: lifts done \u00b7 AGI: cardio minutes \u00b7 VIT: good sleep \u00b7 DIS: days you ate to plan ' + guess('Game layer') + '</p></section>';

    html += calendarView(x);
    var alerts = a.alerts.slice();
    if (pl.underweightNow) alerts.push({ level: 'danger', text: 'Your trend weight is now underweight (BMI ' + pl.bmi + '). The System stopped the deficit and switched you to maintenance. Please check in with a clinician (\u00a78.3).' });
    if (n.noSafeDeficit) alerts.push({ level: 'warn', text: 'Your daily burn (' + n.tdeeKcal + ' kcal) is close to the safe minimum of ' + n.floorKcal + ' kcal, so food alone cannot create a safe deficit. Add training time or walks, or ask a clinician (\u00a78.1).' });
    else if (n.clampedToFloor) alerts.push({ level: 'warn', text: 'Your target hit the safe floor of ' + n.floorKcal + ' kcal, so loss will be slower than planned (\u00a78.1).' });
    E.screen(p).warnings.forEach(function (w) { alerts.push({ level: 'warn', text: w.text + ' You confirmed clinician clearance; keep them in the loop.' }); });
    if (a.recalibration && Math.abs(a.recalibration.observedTdee - n.tdeeKcal) > 100 && !S.maintenance) {
      alerts.push({ level: 'info', html: 'Your real data says you burn about <b>' + a.recalibration.observedTdee + ' kcal/day</b>, not ' + n.tdeeKcal + ' ' + cite('\u00a711.3') + '. <button class="btn small" data-recal="' + a.recalibration.observedTdee + '">Update my plan</button>' });
    }
    if (reached && !S.maintenance) alerts.push({ level: 'ok', html: '<b>Goal reached!</b> Switch to maintenance to keep it off ' + cite('\u00a712') + '. <button class="btn small" data-maint="1">Maintenance mode</button>' });
    if (alerts.length) html += '<section class="win"><h2>[ System ] Alerts</h2>' + alerts.map(function (al) { return '<div class="alert ' + al.level + '">' + (al.html || esc(al.text)) + '</div>'; }).join('') + '</section>';

    html += '<section class="win"><h2>Progress</h2><div class="grid2">' +
      stat('Now', wOut(a.currentKg), 'trend') + stat('Goal', wOut(pl.goalWeightKg), wOut(Math.max(0, a.currentKg - pl.goalWeightKg)) + ' to go') +
      stat('Lost', wOut(Math.max(0, lost)), E.round(Math.max(0, a.pctLost), 1) + '%') +
      stat('ETA', pl.remainingKg <= 0 ? 'Done' : etaText(pl.projection), 'estimate ' + cite('\u00a711')) + '</div>' +
      '<div id="chartBox" class="chartbox"></div>' +
      '<div class="miles">' + pl.milestones.map(function (m) { var hit = lost >= m.lossKg; return '<div class="mile' + (hit ? ' hit' : '') + '"><b>' + Math.round(m.pct * 100) + '%</b><span>' + wOut(m.weightKg) + '</span></div>'; }).join('') + '</div>' +
      '<p class="hint">Milestones: losing 5\u201310% already improves blood sugar, blood pressure and cholesterol ' + cite('\u00a74') + '. BMI now ' + pl.bmi + ' (' + pl.bmiClass + ').</p></section>';
    return html;
  }
  // Last 5 weeks, Monday first. Colour = how much of that day's quest was done.
  function calendarView(x) {
    var t = today(), start = E.addDays(t, -E.weekdayOf(t) - 28), cells = '', clear = 0, miss = 0;
    for (var i = 0; i < 35; i++) {
      var d = E.addDays(start, i), cls = 'cal', title = '';
      if (d > t) cls += ' fut';
      else if (d < S.profile.createdAt) cls += ' pre';
      else {
        var pr = dayProgress(d, x);
        cls += pr.clear ? ' clear' : pr.missed ? ' miss' : pr.pct >= 50 ? ' half' : pr.pct > 0 ? ' some' : pr.rest ? ' rest' : '';
        if (pr.clear) clear++; if (pr.missed) miss++;
      }
      if (d === t) cls += ' now';
      cells += '<button class="' + cls + '"' + (d <= t && d >= S.profile.createdAt && d >= E.addDays(t, -60) ? ' data-calday="' + d + '"' : ' disabled') + '>' + (+d.slice(8)) + '</button>';
    }
    return '<section class="win"><h2>Quest calendar</h2><div class="calgrid">' + E.DAY_NAMES.map(function (n) { return '<span>' + n.charAt(0) + '</span>'; }).join('') + cells + '</div>' +
      '<div class="legend"><span><i class="c-clear"></i>Cleared</span><span><i class="c-half"></i>Partly</span><span><i class="c-miss"></i>Missed workout</span></div>' +
      '<p class="hint">' + clear + ' days cleared, ' + miss + ' missed in the last 5 weeks. Tap a day to open its quest.</p></section>';
  }
  function stat(k, v, s) { return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div><div class="s">' + (s || '') + '</div></div>'; }
  function etaText(pr) { if (!isFinite(pr.fastWeeks)) return '\u2014'; return pr.slowWeeks ? pr.fastWeeks + '\u2013' + pr.slowWeeks + ' wk' : pr.fastWeeks + '+ wk'; }
  function drawChart() {
    var box = $('#chartBox'); if (!box) return;
    var x = ctx(), tr = x.a.trend.slice(-90), goalKg = x.plan.goalWeightKg;
    if (tr.length < 2) { box.innerHTML = '<p class="hint">Weigh in on the Today screen for a few days to see your trend line.</p>'; return; }
    var W = 360, H = 180, L = 36, R = 8, T = 10, B = 20;
    var vals = tr.map(function (t) { return t.weightKg; }).concat(tr.map(function (t) { return t.trendKg; }), [goalKg]);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pv = (hi - lo) * 0.08 || 1; lo -= pv; hi += pv;
    var t0 = Date.parse(tr[0].date), span = Math.max(1, Date.parse(tr[tr.length - 1].date) - t0);
    var X = function (d) { return L + (Date.parse(d) - t0) / span * (W - L - R); }, Y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
    var cv = function (kg) { return imp() ? kg / C.LB_TO_KG : kg; };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Weight trend">';
    for (var i = 0; i <= 3; i++) { var v = lo + (hi - lo) * i / 3, y = Y(v); s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="rgba(90,170,255,.12)"/><text x="' + (L - 4) + '" y="' + (y + 3) + '" fill="#8ea3c7" font-size="9" text-anchor="end">' + E.round(cv(v), 1) + '</text>'; }
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(goalKg) + '" y2="' + Y(goalKg) + '" stroke="#34d399" stroke-dasharray="5 4"/>';
    tr.forEach(function (t) { s += '<circle cx="' + X(t.date).toFixed(1) + '" cy="' + Y(t.weightKg).toFixed(1) + '" r="2" fill="#8ea3c7"/>'; });
    s += '<polyline fill="none" stroke="#3fa9ff" stroke-width="2.5" points="' + tr.map(function (t) { return X(t.date).toFixed(1) + ',' + Y(t.trendKg).toFixed(1); }).join(' ') + '"/>';
    s += '<text x="' + L + '" y="' + (H - 4) + '" fill="#8ea3c7" font-size="9">' + esc(tr[0].date.slice(5)) + '</text><text x="' + (W - R) + '" y="' + (H - 4) + '" fill="#8ea3c7" font-size="9" text-anchor="end">' + esc(tr[tr.length - 1].date.slice(5)) + '</text></svg>';
    box.innerHTML = s + '<div class="legend"><span><i style="background:#3fa9ff"></i>Trend</span><span><i style="background:#8ea3c7"></i>Weigh-ins</span><span><i style="background:#34d399"></i>Goal</span></div>';
  }

  /* ---------- PLAN ---------- */
  function blockCard() {
    var info = E.blockInfo(S.profile.createdAt, today()), names = [];
    E.training(S.profile, false, info.index + 1).week.forEach(function (d) {
      d.exercises.forEach(function (ex) { if (ex.fresh && names.indexOf(ex.name) === -1) names.push(ex.name); });
    });
    return '<div class="blockcard"><div class="sys">Block ' + (info.index + 1) + ' \u00b7 new exercises every 2 weeks</div>' +
      '<p>Next change: <b>' + esc(prettyDate(info.next)) + '</b></p>' + (names.length ? '<p class="small dim">Coming in: ' + esc(names.join(', ')) + '.</p>' : '') +
      '<p class="small dim">Main lifts stay so you can keep adding weight or reps, which is what keeps muscles growing ' + cite('T\u00a78') + '.</p></div>';
  }
  function planView() {
    var x = ctx(), pl = x.plan, n = pl.nutrition, tr = pl.training, ti = E.weekdayOf(today());
    var html = seg('planTab', [['training', 'Training'], ['meals', 'Meals'], ['numbers', 'Numbers']], planTab);
    if (planTab === 'training') {
      html += '<section class="win"><h2>This week <span class="tag">' + tr.cardioMinWeek + ' min cardio \u00b7 ' + tr.strengthPerWeek + '\u00d7 strength</span></h2>' +
        tr.notes.map(function (t) { return '<div class="alert ' + (tr.cardioMinWeek >= tr.cardioTargetWeek ? 'ok' : 'info') + '">' + esc(t) + '</div>'; }).join('') +
        blockCard() +
        tr.week.map(function (d, i) {
          return '<details class="wday ' + d.type + (i === ti ? ' today' : '') + '"' + (i === ti ? ' open' : '') + '><summary><b>' + d.day + '</b><span>' + esc(d.type === 'rest' ? 'Rest' : d.title + ' \u00b7 ' + d.minutes + ' min') + '</span><span class="badge ' + d.type + '">' + d.type + '</span></summary>' +
            (d.type === 'rest' ? '<p class="dim small">' + esc(d.note) + '</p>' : (d.muscles ? '<p class="muscles">' + esc(d.muscles) + '</p>' : '') + '<div class="thumbs">' + d.exercises.map(function (ex) {
              var db = EXDB[ex.id];
              return '<div class="thumb">' + (db ? '<img src="' + db.img[0] + '" alt="">' : '<div class="noimg"></div>') + '<span>' + esc(ex.name) + exTag(ex) + '</span><small>' + esc(ex.kind === 'cardio' ? ex.minutes + ' min' : ex.sets + ' \u00d7 ' + ex.reps) + '</small></div>';
            }).join('') + '</div>') + '</details>';
        }).join('') +
        '<p class="hint">Cardio plus strength beats either alone; strength keeps your muscle while you cut ' + cite('\u00a76') + '. ' +
        (tr.twicePerWeek ? 'Every muscle group is trained twice a week with at least 48 hours in between ' + cite('T\u00a74') + '. ' : '') +
        'Sets a week: push ' + tr.weeklySets.push + ', pull ' + tr.weeklySets.pull + ', legs ' + tr.weeklySets.legs + ' ' + cite('T\u00a75') + '. T\u00a7 marks the push/pull research file.</p></section>';
    } else if (planTab === 'meals') {
      var d = pl.meals.days[mealDay];
      html += '<section class="win"><h2>Meals <span class="tag">' + d.total.kcal + ' kcal \u00b7 ' + d.total.protein + ' g protein</span></h2>' +
        '<div class="chips">' + pl.meals.days.map(function (dd, i) { return '<button data-mday="' + i + '" class="' + (i === mealDay ? 'on' : '') + '">' + dd.day + '</button>'; }).join('') + '</div>' +
        d.meals.map(function (m) {
          return '<div class="meal"><b>' + esc(m.time + ' \u00b7 ' + m.label) + '</b> <span class="dim small">' + m.kcal + ' kcal \u00b7 P ' + m.protein + ' \u00b7 C ' + m.carbs + ' \u00b7 F ' + m.fat + '</span><ul>' +
            m.items.map(function (it) { return '<li>' + esc(it.g + ' g ' + it.name) + '</li>'; }).join('') + '</ul></div>';
        }).join('') +
        '<div class="sys" style="margin-top:12px">Eat more</div><ul class="small">' + pl.meals.eatMore.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
        '<div class="sys" style="color:var(--bad)">Limit</div><ul class="small">' + pl.meals.limit.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
        '<p class="hint">Cooked weights. Values approximate ' + guess('Rounded USDA-style values') + '</p></section>';
    } else {
      html += '<section class="win"><h2>Your numbers</h2><div class="grid2">' +
        stat('Calories', n.targetKcal + ' kcal', n.maintenance ? 'maintenance' : '\u2212' + n.deficitKcal + ' kcal/day') + stat('Protein', n.proteinG + ' g', 'at least ' + n.proteinMinG + ' g') +
        stat('Carbs', n.carbG + ' g', 'fills the rest') + stat('Fat', n.fatG + ' g', 'by eating style') + '</div>' +
        '<p class="small dim">Resting burn ' + n.reeKcal + ' kcal (Mifflin\u2013St Jeor ' + cite('\u00a73.1') + ') \u00d7 ' + n.activityFactor + ' for your schedule (set one level low on purpose ' + cite('\u00a73.2') + ') = ' + n.formulaTdee + ' kcal' +
        (n.recalibrated ? ', updated from your data to ' + n.tdeeKcal + ' kcal ' + cite('\u00a711.3') : '') + '. Minus ' + n.deficitKcal + ' kcal = ' + n.targetKcal + ' kcal, never below ' + n.floorKcal + ' ' + cite('\u00a78.1') +
        '. Expect about ' + wOut(n.weeklyLossKg, 2) + ' a week at first (cap ' + wOut(n.maxWeeklyLossKg, 2) + ' ' + cite('\u00a74') + '). Protein ' + n.proteinPerKg + ' g per kg of ' + E.round(n.proteinRefKg, 1) + ' kg ' + cite('\u00a75.2') +
        '. The plan updates as your weight drops.</p><p class="hint">Carb/fat split ' + guess() + '</p></section>';
    }
    return html;
  }

  /* ---------- SETTINGS ---------- */
  function settingsView() {
    var p = S.profile;
    var rest = p.restDays.map(function (d) { return E.DAY_NAMES[d]; }).join(', ') || 'none';
    var hIn = Math.round(p.heightCm / C.IN_TO_CM);
    var path = A.PATHS[p.path] || A.PATHS.guardian;
    var rows = [
      ['name', 'Hunter name', p.name || '\u2014'], ['path', 'Path', path.name], ['sex', 'Body', p.sex === 'male' ? 'Male' : 'Female'], ['age', 'Age', p.age + ' years'],
      ['height', 'Height', imp() ? Math.floor(hIn / 12) + ' ft ' + hIn % 12 + ' in' : E.round(p.heightCm) + ' cm'], ['weight', 'Start weight', wOut(p.weightKg)],
      ['goal', 'Goal', 'Lose ' + wOut(p.goalLossKg) + ' \u2192 ' + wOut(p.weightKg - p.goalLossKg)], ['pace', 'Pace', p.pace === 'max' ? 'Fastest safe' : 'Steady'],
      ['rest', 'Rest days', rest], ['minutes', 'Training time', p.dailyMinutes + ' min a day'], ['time', 'Train in the', p.workoutTime],
      ['equipment', 'Where', { none: 'Home, no equipment', dumbbells: 'Dumbbells', gym: 'Gym' }[p.equipment]], ['experience', 'Experience', p.experience === 'trained' ? 'Lift regularly' : 'New or returning'],
      ['cardio', 'Cardio', (E.CARDIO_TYPES[p.cardioType] || E.CARDIO_TYPES.walk)[0] + (p.physicalJob ? ', physical job' : '')],
      ['diet', 'Eating style', { balanced: 'Balanced', lowcarb: 'Lower carb', lowfat: 'Lower fat', fasting: 'Intermittent fasting 16:8' }[p.dietStyle]],
      ['meals', 'Meals', p.dietStyle === 'fasting' ? (p.mealsPerDay === 3 ? '2 meals + snack' : '2 meals') : (p.mealsPerDay === 3 ? '3 meals' : '3 meals + snack')],
      ['food', 'Food', p.foodPref === 'vegetarian' ? 'Vegetarian' : 'Everything'], ['safety', 'Safety check', p.clinicianCleared ? 'Cleared by clinician' : 'Answered']];
    return '<section class="win"><h2>Your answers</h2><p class="hint">Tap any answer to change it. The plan updates at once.</p><div class="arows">' +
      rows.map(function (r) { return '<button class="arow" data-edit="' + r[0] + '"><span>' + esc(r[1]) + '</span><b>' + esc(r[2]) + '</b>' + ICON.right + '</button>'; }).join('') + '</div></section>' +
      '<section class="win"><h2>Units</h2>' + seg('unitsS', [['metric', 'kg / cm'], ['imperial', 'lb / ft']], S.settings.units) + '</section>' +
      '<section class="win"><h2>Modes</h2>' +
      (S.maintenance ? '<p>Maintenance mode is on.</p><button class="btn small" data-maint="0">Back to cutting</button>' : '<p class="dim small">Maintenance raises calories to your burn once you reach your goal ' + cite('\u00a712') + '.</p><button class="btn small ghost" data-maint="1">Start maintenance</button>') +
      (p.tdeeOverride ? '<p class="small">Calorie burn updated from your data to ' + esc(p.tdeeOverride) + ' kcal. <button class="btn small ghost" data-recal="0">Use the formula again</button></p>' : '') + '</section>' +
      '<section class="win"><h2>Data</h2><p class="dim small">Everything is stored only on this phone. Export a backup now and then.</p>' +
      '<div class="btnrow"><button class="btn ghost" id="exp">Export</button><label class="btn ghost">Import<input id="imp" type="file" accept="application/json,.json" hidden></label>' +
      '<button class="btn danger" id="reset">Reset</button></div><div id="derr"></div></section>' +
      '<p class="foot">General guidance from public health research, not medical advice. Exercise photos: free-exercise-db (public domain).</p>';
  }
  function kv(k, v) { return '<div><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'; }

  /* ---------- events ---------- */
  function go(v) {
    if (forgeTimer) { clearTimeout(forgeTimer); forgeTimer = null; }
    if (v === 'setup') { editOne = null; if (S.profile) { step = 0; draft = JSON.parse(JSON.stringify(S.profile)); } else if (!draft) { step = 0; draft = loadDraft() || newDraft(); } }
    view = v; window.scrollTo(0, 0); render();
  }
  var DKEY = 'ascend.draft';
  function saveDraft() { if (S.profile || !draft) return; try { window.localStorage.setItem(DKEY, JSON.stringify({ step: step, draft: draft })); } catch (e) { /* ignore */ } }
  function loadDraft() {
    try {
      var o = JSON.parse(window.localStorage.getItem(DKEY) || 'null'); if (!o || !o.draft || typeof o.draft !== 'object') return null;
      var d = Object.assign(newDraft(), o.draft), n = newDraft();
      Object.keys(n).forEach(function (k) { if (k === 'name') d.name = typeof d.name === 'string' ? d.name.slice(0, 24) : '';
        else if (k === 'restDays') d.restDays = Array.isArray(d.restDays) ? d.restDays.filter(function (x) { return x >= 0 && x <= 6 && x % 1 === 0; }).slice(0, 6) : n.restDays;
        else if (ENUMS[k] && ENUMS[k].indexOf(d[k]) === -1) d[k] = n[k];
        else if (['age', 'heightCm', 'weightKg', 'goalLossKg', 'dailyMinutes', 'mealsPerDay'].indexOf(k) !== -1) d[k] = fnum(d[k]); });
      Object.keys(d).forEach(function (k) { if (!(k in n) && BOOLS.indexOf(k) === -1 && k !== '_cardioSet') d[k] = undefined; });
      BOOLS.forEach(function (k) { d[k] = d[k] === true; });
      step = fnum(o.step) >= 0 && fnum(o.step) < Q.length ? fnum(o.step) % 1 === 0 ? fnum(o.step) : 0 : 0;
      return d;
    } catch (e) { return null; }
  }
  function clearDraft() { try { window.localStorage.removeItem(DKEY); } catch (e) { /* ignore */ } }
  function showErr(errs) { var f = $('#ferr'); if (f) f.innerHTML = errs.map(function (t) { return '<div class="alert danger">' + esc(t) + '</div>'; }).join(''); }
  function draftProfile(p, createdAt) {
    var c = Object.assign({}, p);
    c._cardioSet = undefined;
    c.trainingDays = 7 - c.restDays.length;
    c.createdAt = createdAt;
    return c;
  }
  // Save the answers as the profile. Returns the error list (empty on success).
  function commit(p) {
    var old = S.profile || {};
    var wasLocked = S.profile && !E.screen(S.profile).ok;
    var c = draftProfile(p, old.createdAt && !wasLocked ? old.createdAt : today());
    if (!(old.tdeeOverride && Math.abs((old.weightKg || 0) - c.weightKg) < 0.05)) c.tdeeOverride = undefined;
    var clean = cleanProfile(c);
    if (!clean) { var v = validateProfile(c); return v.length ? v : ['Please check your answers.']; }
    S.profile = clean; save(); return [];
  }
  function runForge() {
    var li = $$('#forge li'), i = 0;
    (function nxt() {
      if (view !== 'forge') return;
      if (i < li.length) { li[i].classList.add('on'); i++; forgeTimer = setTimeout(nxt, 420); }
      else forgeTimer = setTimeout(function () { forgeTimer = null; if (view === 'forge') { view = 'reveal'; render(); } }, 500);
    })();
  }
  function bind() {
    $$('[data-go]').forEach(function (b) { b.onclick = function () { if (b.dataset.go === 'today') day = today(); go(b.dataset.go); }; });
    var ep = $('#editProfile'); if (ep) ep.onclick = function () { go('setup'); };
    $$('[data-edit]').forEach(function (b) { b.onclick = function () { draft = JSON.parse(JSON.stringify(S.profile)); draft._cardioSet = true; editOne = b.dataset.edit; step = qIndex(editOne); view = 'setup'; window.scrollTo(0, 0); render(); }; });
    $$('[data-seg] button').forEach(function (b) {
      b.onclick = function () {
        var name = b.parentNode.dataset.seg;
        $$('[data-seg="' + name + '"] button').forEach(function (o) { o.classList.toggle('on', o === b); });
        if (name === 'units') { Q[step].read(draft); S.settings.units = b.dataset.val; save(); render(); }
        else if (name === 'unitsS') { S.settings.units = b.dataset.val; save(); render(); }
        else if (name === 'planTab') { planTab = b.dataset.val; render(); }
        else if (name === 'sleep') { var x = ctx(), before = x.st, e = entry(day, x.plan); var v = +b.dataset.val; e.sleepH = e.sleepH === v ? null : v; afterChange(day, before, x.plan); }
      };
    });
    $$('[data-opt]').forEach(function (b) {
      b.onclick = function () { $$('[data-opt="' + b.dataset.opt + '"]').forEach(function (o) { o.classList.toggle('on', o === b); }); var fe = $('#ferr'); if (fe) fe.innerHTML = ''; };
    });
    $$('[data-rest]').forEach(function (b) {
      b.onclick = function () {
        var d = +b.dataset.rest, r = draft.restDays, i = r.indexOf(d);
        if (i === -1) { if (r.length >= 6) { toast('Keep at least one training day'); return; } r.push(d); r.sort(); } else r.splice(i, 1);
        render();
      };
    });
    $$('[data-min]').forEach(function (b) {
      b.onclick = function () {
        var el = $('#q_min'); el.value = Math.max(10, Math.min(180, (fnum(el.value) || 0) + +b.dataset.min));
        $$('[data-minset]').forEach(function (o) { o.classList.toggle('on', +o.dataset.minset === +el.value); });
      };
    });
    $$('[data-minset]').forEach(function (b) { b.onclick = function () { $('#q_min').value = b.dataset.minset; $$('[data-minset]').forEach(function (o) { o.classList.toggle('on', o === b); }); }; });
    var qg = $('#q_goal');
    if (qg) qg.oninput = function () { var l = wIn(qg.value), n = $('#q_goalnote'); if (n && l > 0 && draft.weightKg) n.innerHTML = 'Goal weight: <b>' + esc(wOut(draft.weightKg - l)) + '</b>'; };
    var qf = $('#qform'); if (qf) qf.onsubmit = function (ev) { ev.preventDefault(); $('#qnext').click(); };
    var qn = $('#qnext');
    if (qn) qn.onclick = function () {
      var errs = Q[step].read(draft);
      if (errs.length) { showErr(errs); return; }
      if (Q[step].id === 'cardio') draft._cardioSet = true;
      if (editOne) {
        var ce = commit(draft);
        if (ce.length) {
          if (editOne !== 'goal' && !E.goalCheck(draft).ok && (editOne === 'weight' || editOne === 'height')) {
            editOne = 'goal'; step = qIndex('goal'); render(); showErr(['With that change your goal is no longer safe. Pick a smaller goal (up to ' + wOut(E.goalCheck(draft).maxLossKg) + ').']); return;
          }
          showErr(ce); return;
        }
        editOne = null; draft = null; view = 'settings'; window.scrollTo(0, 0); render(); toast('[ SYSTEM ] Plan updated.', 'lvl'); return;
      }
      if (step < Q.length - 1) { step++; saveDraft(); window.scrollTo(0, 0); render(); return; }
      if (S.profile) {   // full re-run of the questions (from the safety screen)
        var cr = commit(draft); if (cr.length) { showErr(cr); return; }
        if (E.screen(S.profile).ok) { draft = JSON.parse(JSON.stringify(S.profile)); draft._cardioSet = true; go('forge'); return; }
        draft = null; day = today(); view = 'today'; render(); return;
      }
      var pv = draftProfile(draft, today()), cl = cleanProfile(pv);
      if (!cl) { var ve = validateProfile(pv); showErr(ve.length ? ve : ['Please check your answers.']); return; }
      if (!E.screen(cl).ok) { S.profile = cl; save(); draft = null; view = 'today'; render(); return; }   // goes to the safety screen
      cl._cardioSet = true; draft = cl; go('forge');
    };
    var qb = $('#qback');
    if (qb) qb.onclick = function () {
      if (editOne) { editOne = null; draft = null; view = 'settings'; render(); return; }
      if (step === 0 && S.profile) { draft = null; view = 'today'; render(); return; }
      Q[step].read(draft); step--; saveDraft(); window.scrollTo(0, 0); render();
    };
    var tr = $('#toRules'); if (tr) tr.onclick = function () { go('rules'); };
    var to = $('#toOath'); if (to) to.onclick = function () { go('oath'); };
    var oy = $('#oathYes');
    if (oy) oy.onclick = function () {
      var ce = commit(draft);
      if (ce.length) { step = 0; view = 'setup'; render(); showErr(ce); return; }
      draft = null; clearDraft(); day = today(); go('today'); toast('[ SYSTEM ] Your first quest has arrived.', 'lvl');
    };
    var on = $('#oathNo'); if (on) on.onclick = function () { view = 'welcome'; window.scrollTo(0, 0); render(); };
    $$('[data-day]').forEach(function (b) { b.onclick = function () { day = b.dataset.day; render(); }; });
    var pw = $('#prevWeek'); if (pw) pw.onclick = function () { var d2 = E.addDays(day, -7), mn = E.addDays(today(), -60); if (S.profile.createdAt > mn) mn = S.profile.createdAt; day = d2 < mn ? mn : d2; render(); };
    var nw = $('#nextWeek'); if (nw) nw.onclick = function () { var d2 = E.addDays(day, 7); day = d2 > today() ? today() : d2; render(); };
    $$('[data-calday]').forEach(function (b) { b.onclick = function () { day = b.dataset.calday; go('today'); }; });
    var mh = $('#msgHide'); if (mh) mh.onclick = function () { S.settings.msgHidden = today(); save(); render(); };
    $$('[data-ex-key]').forEach(function (b) {
      b.onclick = function () {
        var x = ctx(), before = x.st, e = entry(day, x.plan), k = b.dataset.exKey;
        if (k === 'penalty') e.penaltyDone = !e.penaltyDone;
        else if (e.done[k]) delete e.done[k]; else e.done[k] = true;
        $$('.winput').forEach(function (inp) { var v = wIn(inp.value); if (v != null && v > 0 && v <= 500) e.weights[inp.dataset.wex] = E.round(v, 2); });
        afterChange(day, before, x.plan);
      };
    });
    $$('.winput').forEach(function (inp) {
      inp.onchange = function () { var x = ctx(), v = wIn(inp.value), e = entry(day, x.plan); if (v != null && v > 0 && v <= 500) e.weights[inp.dataset.wex] = E.round(v, 2); else delete e.weights[inp.dataset.wex]; save(); };
    });
    $$('[data-wstep]').forEach(function (b) {
      b.onclick = function () {
        var inp = document.querySelector('.winput[data-wex="' + b.dataset.ex + '"]');
        var stepv = imp() ? 5 : 2.5, cur = fnum(inp.value);
        if (cur == null || cur <= 0) { cur = fnum(inp.placeholder); if (cur == null) cur = 0; if (+b.dataset.wstep < 0 && cur <= 0) return; inp.value = cur || stepv * 8; }
        else inp.value = Math.max(stepv, E.round(cur + stepv * +b.dataset.wstep, 1));
        inp.onchange();
      };
    });
    $$('[data-meal]').forEach(function (b) {
      b.onclick = function () { var x = ctx(), before = x.st, e = entry(day, x.plan), i = b.dataset.meal; if (e.meals[i]) delete e.meals[i]; else e.meals[i] = true; afterChange(day, before, x.plan); };
    });
    $$('[data-flag]').forEach(function (b) {
      b.onclick = function () { var x = ctx(), before = x.st, e = entry(day, x.plan); e[b.dataset.flag] = !e[b.dataset.flag]; afterChange(day, before, x.plan); };
    });
    var ws = $('#wSave'); if (ws) ws.onclick = function () {
      var v = wIn($('#wIn').value);
      if (v == null || !(v >= 30 && v <= 350)) { toast('Check that weight and the unit'); return; }
      var x = ctx(), before = x.st, e = entry(day, x.plan); e.weightKg = E.round(v, 2); afterChange(day, before, x.plan);
    };
    $$('[data-mday]').forEach(function (b) { b.onclick = function () { mealDay = +b.dataset.mday; render(); }; });
    $$('[data-recal]').forEach(function (b) {
      b.onclick = function () { var v = +b.dataset.recal; if (v > 0) S.profile.tdeeOverride = v; else delete S.profile.tdeeOverride; save(); toast(v > 0 ? 'Plan updated from your data' : 'Using the formula again'); render(); };
    });
    $$('[data-maint]').forEach(function (b) {
      b.onclick = function () { S.maintenance = b.dataset.maint === '1'; save(); toast(S.maintenance ? 'Maintenance mode' : 'Cutting mode'); render(); };
    });
    bindData();
  }
  function bindData() {
    var ex = $('#exp'); if (ex) ex.onclick = function () {
      var data = JSON.stringify(S, null, 2), name = 'ascend-backup-' + today() + '.json';
      try {
        var file = new File([data], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: 'ASCEND backup' }).catch(function () {}); return; }
      } catch (e) { /* fall back to a download */ }
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    };
    var im = $('#imp'); if (im) im.onchange = function () {
      var f = im.files && im.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var d = cleanState(JSON.parse(rd.result));
          if (!d.profile) throw new Error('bad');
          var de = $('#derr');
          de.innerHTML = '<div class="alert warn">Replace everything on this phone with the backup (' + Object.keys(d.entries).length + ' days)? <div class="btnrow" style="margin-top:8px"><button class="btn small" id="impYes">Replace</button><button class="btn small ghost" id="impNo">Cancel</button></div></div>';
          $('#impYes').onclick = function () { S = d; save(); day = today(); view = 'today'; toast('Backup restored'); render(); };
          $('#impNo').onclick = function () { de.innerHTML = ''; im.value = ''; };
        } catch (e) { var de = $('#derr'); if (de) de.innerHTML = '<div class="alert danger">That file is not a valid ASCEND backup. Nothing was changed.</div>'; }
      };
      rd.readAsText(f);
    };
    var rs = $('#reset'); if (rs) rs.onclick = function () {
      if (rs.dataset.sure) { S = { profile: null, entries: {}, maintenance: false, settings: S.settings }; save(); view = 'welcome'; render(); }
      else { rs.dataset.sure = '1'; rs.textContent = 'Tap again to erase'; }
    };
  }

  render();
  var openedOn = today();
  function onResume() {
    if (document.visibilityState === 'hidden') return;
    var t = today();
    if (t !== openedOn) { if (day === openedOn) { day = t; mealDay = E.weekdayOf(t); } openedOn = t; render(); }
  }
  document.addEventListener('visibilitychange', onResume);
  window.addEventListener('pageshow', onResume);
  setInterval(onResume, 60000);
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', function () { toast('Updated \u00b7 reloading'); setTimeout(function () { location.reload(); }, 800); });
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function (e) { if (window.console) console.warn('Offline mode unavailable', e); });
  }
})();
