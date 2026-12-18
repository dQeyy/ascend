/* ASCEND v2 UI: phone-first. Depends on window.Engine and window.EXDB. Data stays on the device (localStorage). */
(function () {
  'use strict';
  var E = window.Engine, C = E.C, EXDB = window.EXDB || {};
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
                dietStyle: ['balanced', 'lowcarb', 'lowfat', 'fasting'], foodPref: ['any', 'vegetarian'], workoutTime: ['morning', 'midday', 'evening'],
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
             settings: { units: d.settings && d.settings.units === 'imperial' ? 'imperial' : 'metric' } };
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
  var day = today(), planTab = 'training', mealDay = E.weekdayOf(today()), step = 0, draft = null, lastView = null;

  function ctx() {
    var es = Object.keys(S.entries).sort().map(function (k) { return S.entries[k]; });
    var a = E.analyze(S.profile, es, today());
    var plan = E.buildPlan(S.profile, a.currentKg, { maintenance: !!S.maintenance });
    var st = E.stats(S.entries, plan, today(), firstDay());
    return { es: es, a: a, plan: plan, st: st };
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
  function renderInner() {
    var locked = S.profile && !E.screen(S.profile).ok;
    var showTabs = S.profile && !locked && view !== 'welcome' && view !== 'setup';
    var body;
    if (!S.profile && view !== 'setup') body = welcomeView();
    else if (view === 'setup') body = setupView();
    else if (locked) body = lockView();
    else body = ({ today: todayView, status: statusView, plan: planView, settings: settingsView }[view] || todayView)();
    $('#app').innerHTML =
      '<header class="top"><div class="logo">ASCEND<small>BODY LEVELING SYSTEM</small></div>' +
      (showTabs ? '<button class="iconbtn" data-go="settings" aria-label="Settings">' + ICON.gear + '</button>' : '') + '</header>' +
      '<main class="pad' + (view !== lastView ? ' fresh' : '') + '" id="main">' + body + '</main>' +
      (showTabs ? '<nav class="tabbar">' +
        [['today', 'Today', ICON.sword], ['status', 'Status', ICON.user], ['plan', 'Plan', ICON.scroll]].map(function (t) {
          return '<button data-go="' + t[0] + '" class="' + (view === t[0] ? 'on' : '') + '">' + t[2] + '<span>' + t[1] + '</span></button>';
        }).join('') + '</nav>' : '');
    lastView = view;
    bind();
    if (view === 'status') drawChart();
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

  function standalone() { return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); }
  /* ---------- welcome / setup wizard ---------- */
  function welcomeView() {
    return '<section class="hero"><div class="hero-sigil">' + sigil() + '</div>' +
      '<p class="sys center">[ SYSTEM ]</p><h1 class="center">You have been chosen.</h1>' +
      '<p class="center dim">Answer a few questions. The System will give you a daily quest: today\u2019s workout with photos, sets and reps, and today\u2019s meals. Tick them off as you go and level up. Skip a workout and you pay a penalty next time.</p>' +
      (!standalone() ? '<div class="alert info small">On iPhone, install first: tap <b>Share</b> \u2192 <b>Add to Home Screen</b>, then open ASCEND from your home screen. Data saved in Safari stays in Safari.</div>' : '') +
      '<button class="btn big" data-go="setup">Accept</button></section>';
  }
  function sigil() {
    return '<svg viewBox="0 0 120 120" width="120" height="120"><defs><filter id="gl"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>' +
      '<g fill="none" stroke="#3fa9ff" stroke-width="2" filter="url(#gl)"><circle cx="60" cy="60" r="52" opacity=".5"/><circle cx="60" cy="60" r="44" stroke-dasharray="4 6"/>' +
      '<path d="M60 18 92 84H28z" opacity=".9"/><path d="M60 40 76 76H44z" stroke="#8b5cf6"/><path d="M60 92v10M18 60H8M112 60h-10"/></g></svg>';
  }

  var STEPS = ['Body scan', 'Training', 'Fuel', 'Safety'];
  function setupView() {
    var p = draft || { sex: 'male', dailyMinutes: 45, restDays: [5, 6], equipment: 'none', experience: 'beginner', cardioType: 'walk',
      workoutTime: 'evening', dietStyle: 'balanced', mealsPerDay: 4, foodPref: 'any', pace: 'steady' };
    draft = p;
    var u = imp(), html = '<section class="win"><div class="steps">' + STEPS.map(function (s, i) { return '<span class="' + (i === step ? 'on' : i < step ? 'done' : '') + '">' + (i + 1) + '</span>'; }).join('') + '</div>' +
      '<h2>[ ' + (step + 1) + '/4 ] ' + STEPS[step] + '</h2><form id="wiz" novalidate>';
    if (step === 0) {
      html += seg('units', [['metric', 'kg / cm'], ['imperial', 'lb / ft']], S.settings.units) +
        field('Hunter name (optional)', '<input id="f_name" maxlength="24" autocomplete="nickname" value="' + esc(p.name || '') + '">') +
        field('Sex', seg('sex', [['male', 'Male'], ['female', 'Female']], p.sex)) +
        field('Age', '<input id="f_age" type="number" inputmode="numeric" value="' + esc(p.age || '') + '">') +
        heightField(p, u) +
        field('Current weight (' + uW() + ')', '<input id="f_w" type="number" inputmode="decimal" step="0.1" value="' + esc(wVal(p.weightKg)) + '">') +
        field('How much do you want to lose? (' + uW() + ')', '<input id="f_goal" type="number" inputmode="decimal" step="0.1" value="' + esc(wVal(p.goalLossKg)) + '">');
    } else if (step === 1) {
      html += field('Rest days (tap to choose)', '<div class="chips" id="f_rest">' + E.DAY_NAMES.map(function (d, i) { return '<button type="button" data-rest="' + i + '" class="' + (p.restDays.indexOf(i) !== -1 ? 'on' : '') + '">' + d + '</button>'; }).join('') + '</div><div class="hint">' + (7 - p.restDays.length) + ' training days a week</div>') +
        field('Time for training each day', '<div class="stepper"><button type="button" data-min="-5">\u2212</button><input id="f_min" type="number" inputmode="numeric" value="' + esc(p.dailyMinutes) + '"><span>min</span><button type="button" data-min="5">+</button></div>') +
        field('When do you usually train?', seg('workoutTime', [['morning', 'Morning'], ['midday', 'Midday'], ['evening', 'Evening']], p.workoutTime)) +
        field('Where do you train?', seg('equipment', [['none', 'Home, no gear'], ['dumbbells', 'Dumbbells'], ['gym', 'Gym']], p.equipment)) +
        field('Lifting experience', seg('experience', [['beginner', 'New / returning'], ['trained', 'Lift regularly']], p.experience)) +
        field('Favourite cardio', '<select id="f_cardio">' + Object.keys(E.CARDIO_TYPES).map(function (k) { return '<option value="' + k + '"' + (p.cardioType === k ? ' selected' : '') + '>' + E.CARDIO_TYPES[k][0] + '</option>'; }).join('') + '</select>') +
        '<label class="check"><input type="checkbox" id="f_job"' + (p.physicalJob ? ' checked' : '') + '>My job is physical (on my feet, lifting)</label>';
    } else if (step === 2) {
      html += field('Pace', seg('pace', [['steady', 'Steady'], ['max', 'Fastest safe']], p.pace) + '<div class="hint">Steady: about 0.45 kg a week. Fastest safe: up to 1% of your weight or 0.9 kg a week ' + cite('\u00a74') + '</div>') +
        field('Eating style', '<select id="f_diet">' + [['balanced', 'Balanced'], ['lowcarb', 'Lower carb'], ['lowfat', 'Lower fat'], ['fasting', 'Intermittent fasting 16:8']].map(function (o) { return '<option value="' + o[0] + '"' + (p.dietStyle === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select><div class="hint">Any style works at the same calories ' + cite('\u00a72') + '</div>') +
        (p.dietStyle === 'fasting'
          ? field('Meals per day', seg('mealsPerDay', [['2', '2 meals'], ['3', '2 meals + snack']], String(p.mealsPerDay === 3 ? 3 : 2)) + '<div class="hint">All eating happens between 12:00 and 20:00, then you fast for 16 hours.</div>')
          : field('Meals per day', seg('mealsPerDay', [['3', '3 meals'], ['4', '3 meals + snack']], String(p.mealsPerDay === 3 ? 3 : 4)))) +
        field('Food', seg('foodPref', [['any', 'Everything'], ['vegetarian', 'Vegetarian']], p.foodPref));
    } else {
      html += '<p class="dim">Some people need a doctor\u2019s plan instead ' + cite('\u00a78.3') + '. Tick anything that applies.</p>' +
        chk('f_preg', 'I am pregnant or breastfeeding', p.pregnant) + chk('f_ed', 'I have a history of an eating disorder', p.eatingDisorder) +
        chk('f_dm', 'I take diabetes medication', p.diabetesMeds) + chk('f_gs', 'I have gallstones', p.gallstones) +
        chk('f_clr', 'A clinician has cleared me for a calorie deficit', p.clinicianCleared);
    }
    html += '<div id="ferr"></div><div class="wizbtns">' + (step > 0 ? '<button type="button" class="btn ghost" id="back">Back</button>' : (S.profile ? '<button type="button" class="btn ghost" data-go="settings">Cancel</button>' : '<span></span>')) +
      '<button class="btn" type="submit">' + (step === 3 ? (S.profile ? 'Save' : 'Awaken') : 'Next') + '</button></div></form></section>';
    return html;
  }
  function field(label, inner) { return '<div class="field"><label>' + label + '</label>' + inner + '</div>'; }
  function seg(name, opts, cur) { return '<div class="seg" data-seg="' + name + '">' + opts.map(function (o) { return '<button type="button" data-val="' + o[0] + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function chk(id, l, on) { return '<label class="check"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '>' + l + '</label>'; }
  function heightField(p, u) {
    if (!u) return field('Height (cm)', '<input id="f_h" type="number" inputmode="decimal" value="' + esc(p.heightCm ? E.round(p.heightCm, 1) : '') + '">');
    var hIn = p.heightCm ? Math.round(p.heightCm / C.IN_TO_CM) : null;
    return field('Height', '<div class="row2"><div class="unit"><input id="f_hft" type="number" inputmode="numeric" value="' + (hIn ? Math.floor(hIn / 12) : '') + '"><span>ft</span></div><div class="unit"><input id="f_hin" type="number" inputmode="numeric" value="' + (hIn != null ? hIn % 12 : '') + '"><span>in</span></div></div>');
  }
  function segVal(name) { var b = document.querySelector('[data-seg="' + name + '"] .on'); return b ? b.dataset.val : null; }
  function readStep() {
    var p = draft, g = function (id) { var el = document.getElementById(id); return el ? el.value : null; }, c = function (id) { var el = document.getElementById(id); return !!(el && el.checked); };
    var errs = [];
    if (step === 0) {
      p.name = (g('f_name') || '').trim().slice(0, 24); p.sex = segVal('sex'); p.age = fnum(g('f_age'));
      p.heightCm = imp() ? (((fnum(g('f_hft')) || 0) * 12 + (fnum(g('f_hin')) || 0)) * C.IN_TO_CM || null) : fnum(g('f_h'));
      p.weightKg = wIn(g('f_w')); p.goalLossKg = wIn(g('f_goal'));
      if (!(p.age >= 13 && p.age <= 100)) errs.push('Age must be between 13 and 100.');
      if (!(p.heightCm >= 120 && p.heightCm <= 230)) errs.push('Height must be between 120 and 230 cm (3 ft 11 in to 7 ft 6 in).');
      if (!(p.weightKg >= 35 && p.weightKg <= 300)) errs.push('Weight must be between 35 and 300 kg (77 to 660 lb).');
      if (!(p.goalLossKg > 0)) errs.push('Enter how much you want to lose.');
      if (!errs.length) { var gc = E.goalCheck(p); if (!gc.ok) errs.push(gc.note + (imp() ? ' (' + wOut(gc.maxLossKg) + ')' : '')); }
    } else if (step === 1) {
      p.dailyMinutes = fnum(g('f_min')); p.workoutTime = segVal('workoutTime'); p.equipment = segVal('equipment'); p.experience = segVal('experience');
      p.cardioType = g('f_cardio'); p.physicalJob = c('f_job');
      if (!(p.dailyMinutes >= 10 && p.dailyMinutes <= 180)) errs.push('Training time must be between 10 and 180 minutes.');
      if (p.restDays.length > 6) errs.push('Leave at least one training day.');
    } else if (step === 2) {
      p.pace = segVal('pace'); p.dietStyle = g('f_diet'); p.mealsPerDay = +segVal('mealsPerDay'); p.foodPref = segVal('foodPref');
    } else {
      p.pregnant = c('f_preg'); p.eatingDisorder = c('f_ed'); p.diabetesMeds = c('f_dm'); p.gallstones = c('f_gs'); p.clinicianCleared = c('f_clr');
    }
    return errs;
  }

  function lockView() {
    var sc = E.screen(S.profile);
    return '<section class="win"><h2>[ System ] Access restricted</h2>' +
      sc.blocks.map(function (b) { return '<div class="alert danger">' + esc(b.text) + '</div>'; }).join('') +
      '<p>For your safety the System will not set a calorie deficit for you ' + cite('\u00a78.3') + '. A doctor or registered dietitian can build a plan that fits.</p>' +
      '<div class="btnrow"><button class="btn" id="editProfile">Change my answers</button><button class="btn ghost" id="exp">Export backup</button></div></section>';
  }

  /* ---------- TODAY ---------- */
  function todayView() {
    var x = ctx(), pl = x.plan, n = pl.nutrition, dp = pl.training.week[E.weekdayOf(day)], meals = pl.meals.days[E.weekdayOf(day)].meals;
    var e = S.entries[day] || cleanEntry({}, day), done = e.done || {};
    var pen = E.penaltyFor(day, pl.training.week, S.entries, firstDay());
    var q = E.questStatus(e, n, dp, meals);
    var total = dp.exercises.length + meals.length + 2 + (dp.type === 'rest' ? 1 : 0) + (pen ? 1 : 0);
    var got = dp.exercises.filter(function (x2) { return done[x2.key]; }).length + meals.filter(function (m, i) { return e.meals[i]; }).length +
      (q.weigh ? 1 : 0) + (q.sleep ? 1 : 0) + (dp.type === 'rest' && e.restOk ? 1 : 0) + (pen && e.penaltyDone ? 1 : 0);
    var pct = Math.round(got / total * 100), isToday = day === today();
    var allClear = q.all && (!pen || e.penaltyDone);
    var html = '<div class="daynav"><button class="iconbtn" id="prevDay" aria-label="Previous day">' + ICON.left + '</button><div><div class="sys">' + (isToday ? 'Daily quest' : 'Quest log') + '</div><b>' + esc(prettyDate(day)) + '</b></div>' +
      '<button class="iconbtn" id="nextDay" aria-label="Next day"' + (isToday ? ' disabled' : '') + '>' + ICON.right + '</button></div>';
    html += '<section class="win questhead' + (allClear ? ' clear' : '') + '"><div class="ring" style="--p:' + pct + '"><b>' + pct + '%</b></div><div><div class="sys">' +
      (allClear ? 'Quest complete' : 'Quest in progress') + '</div><div class="qtitle">' + esc(dp.type === 'rest' ? 'Recovery day' : dp.title + ' \u00b7 ' + dp.minutes + ' min') + '</div>' +
      '<div class="dim small">' + got + ' of ' + total + ' done \u00b7 LV. ' + x.st.level + ' ' + x.st.rank + '-Rank</div></div></section>';

    if (pen) {
      var ct = E.CARDIO_TYPES[S.profile.cardioType] || E.CARDIO_TYPES.walk;
      html += '<section class="win penalty"><h2>\u26a0 Penalty quest</h2><p>You did not finish <b>' + esc(pen.missedTitle) + '</b> on ' + esc(prettyDate(pen.missedDate)) + '. The System adds a penalty to today. Tap the square when it\u2019s done.</p>' +
        card({ key: 'penalty', id: ct[1], name: 'Penalty: ' + ct[0], kind: 'cardio', minutes: pen.minutes }, !!e.penaltyDone, undefined, 'penalty') +
        '<p class="hint">Clear it to win back ' + pen.xp + ' XP. Penalties never stack, so one missed day can\u2019t pile up ' + guess('Game rule') + '</p></section>';
    }

    html += '<section class="win"><h2>' + ICON.sword + ' ' + (dp.type === 'rest' ? 'Recovery' : 'Workout') + '</h2>';
    if (dp.type === 'rest') {
      html += '<p class="dim">' + esc(dp.note) + '</p>' + tick('restOk', 'Rested or did an easy walk', e.restOk);
    } else {
      html += '<p class="hint">' + esc(dp.note) + ' Tap the square when you finish each one.</p>' + dp.exercises.map(function (ex) {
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

  function card(ex, on, weight, cls) {
    var db = EXDB[ex.id], img = db ? '<div class="photo"><img src="' + db.img[0] + '" alt=""><img src="' + db.img[1] + '" alt="" class="f2"></div>' : '<div class="photo none"></div>';
    var dose = ex.kind === 'cardio' ? ex.minutes + ' min' + (ex.intensity === 'intervals' ? ' \u00b7 intervals' : ' \u00b7 moderate pace') : ex.sets + ' sets \u00d7 ' + ex.reps + (ex.kind === 'core' ? '' : ' reps');
    var wHtml = '';
    if (weight !== undefined) {
      var last = lastWeight(ex.id, day);
      wHtml = '<div class="wrow"><button type="button" class="wbtn" data-wstep="-1" data-ex="' + esc(ex.id) + '">\u2212</button><input class="winput" type="number" inputmode="decimal" step="0.5" data-wex="' + esc(ex.id) + '" placeholder="' + (last != null ? esc(wVal(last)) : '\u2014') + '" value="' + (weight != null ? esc(wVal(weight)) : '') + '"><span>' + uW() + '</span><button type="button" class="wbtn" data-wstep="1" data-ex="' + esc(ex.id) + '">+</button></div>' +
        '<span class="whint">' + (last != null ? 'Last: ' + esc(wOut(last)) + '. Easy? Add a little.' : 'Use a weight that leaves 1\u20133 reps in the tank.') + '</span></div>';
    }
    var steps = db && db.steps.length ? '<details><summary>How to</summary><ol>' + db.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></details>' : '';
    return '<div class="excard' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '">' + img + '<div class="exbody"><div class="exname">' + esc(ex.name) + '</div><div class="dose">' + esc(dose) + '</div>' + steps + '</div>' +
      '<button class="tickbtn" data-ex-key="' + esc(ex.key) + '" aria-label="Mark ' + esc(ex.name) + ' done">' + ICON.check + '</button>' + wHtml + '</div>';
  }
  function tick(key, label, on) { return '<button class="mealrow' + (on ? ' on' : '') + '" data-flag="' + key + '"><span class="box">' + ICON.check + '</span><span class="mtxt"><b>' + esc(label) + '</b></span></button>'; }

  function afterChange(d, before, plan) {
    var e = S.entries[d];
    var dp = plan.training.week[E.weekdayOf(d)], meals = plan.meals.days[E.weekdayOf(d)].meals, n = plan.nutrition;
    var cm = 0; dp.exercises.forEach(function (x) { if (x.kind === 'cardio' && e.done[x.key]) cm += x.minutes; });
    if (e.penaltyDone) cm += E.PENALTY.minutes;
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
    var html = '<section class="win status"><div class="hunter"><div class="rank ' + st.rank + '">' + st.rank + '</div><div class="grow">' +
      '<div class="sys">Hunter</div><div class="hname">' + esc(p.name || 'Unnamed hunter') + '</div><div class="mono">LV. ' + st.level + ' \u00b7 ' + st.streak + '-day streak</div>' +
      '<div class="bar"><i style="width:' + pctXp + '%"></i></div><div class="hint">' + st.intoLevel + ' / ' + st.needed + ' XP' + (st.misses ? ' \u00b7 ' + st.misses + ' missed workout' + (st.misses > 1 ? 's' : '') + ' (\u2212' + E.PENALTY.xp + ' XP each)' : '') + '</div></div></div>' +
      '<div class="attrs">' + [['STR', st.STR], ['AGI', st.AGI], ['VIT', st.VIT], ['DIS', st.DIS]].map(function (q) { return '<div class="attr"><b>' + q[1] + '</b><span>' + q[0] + '</span></div>'; }).join('') + '</div>' +
      '<p class="hint">STR: lifts done \u00b7 AGI: cardio minutes \u00b7 VIT: good sleep \u00b7 DIS: days you ate to plan ' + guess('Game layer') + '</p></section>';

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
  function planView() {
    var x = ctx(), pl = x.plan, n = pl.nutrition, tr = pl.training, ti = E.weekdayOf(today());
    var html = seg('planTab', [['training', 'Training'], ['meals', 'Meals'], ['numbers', 'Numbers']], planTab);
    if (planTab === 'training') {
      html += '<section class="win"><h2>This week <span class="tag">' + tr.cardioMinWeek + ' min cardio \u00b7 ' + tr.strengthPerWeek + '\u00d7 strength</span></h2>' +
        tr.notes.map(function (t) { return '<div class="alert ' + (tr.cardioMinWeek >= tr.cardioTargetWeek ? 'ok' : 'info') + '">' + esc(t) + '</div>'; }).join('') +
        tr.week.map(function (d, i) {
          return '<details class="wday ' + d.type + (i === ti ? ' today' : '') + '"' + (i === ti ? ' open' : '') + '><summary><b>' + d.day + '</b><span>' + esc(d.type === 'rest' ? 'Rest' : d.title + ' \u00b7 ' + d.minutes + ' min') + '</span><span class="badge ' + d.type + '">' + d.type + '</span></summary>' +
            (d.type === 'rest' ? '<p class="dim small">' + esc(d.note) + '</p>' : '<div class="thumbs">' + d.exercises.map(function (ex) {
              var db = EXDB[ex.id];
              return '<div class="thumb">' + (db ? '<img src="' + db.img[0] + '" alt="">' : '<div class="noimg"></div>') + '<span>' + esc(ex.name) + '</span><small>' + esc(ex.kind === 'cardio' ? ex.minutes + ' min' : ex.sets + ' \u00d7 ' + ex.reps) + '</small></div>';
            }).join('') + '</div>') + '</details>';
        }).join('') +
        '<p class="hint">Cardio plus strength beats either alone; strength keeps your muscle while you cut ' + cite('\u00a76') + '. Exercise picks and layout ' + guess() + '</p></section>';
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
    return '<section class="win"><h2>Profile</h2><div class="kv">' +
      kv('Body', (p.sex === 'male' ? 'Male' : 'Female') + ', ' + p.age + ' y, ' + (imp() ? Math.floor(hIn / 12) + ' ft ' + hIn % 12 + ' in' : E.round(p.heightCm) + ' cm')) +
      kv('Start \u2192 goal', wOut(p.weightKg) + ' \u2192 ' + wOut(p.weightKg - p.goalLossKg)) +
      kv('Training', p.dailyMinutes + ' min, ' + p.trainingDays + ' days/week, ' + { none: 'home', dumbbells: 'dumbbells', gym: 'gym' }[p.equipment]) +
      kv('Rest days', rest) + kv('Eating', { balanced: 'Balanced', lowcarb: 'Lower carb', lowfat: 'Lower fat', fasting: 'Intermittent fasting' }[p.dietStyle] + ', ' + (p.dietStyle === 'fasting' ? (p.mealsPerDay === 3 ? 3 : 2) : p.mealsPerDay) + ' meals') +
      '</div><button class="btn" id="editProfile">Edit answers</button></section>' +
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
    if (v === 'setup') { step = 0; draft = S.profile ? JSON.parse(JSON.stringify(S.profile)) : null; }
    view = v; window.scrollTo(0, 0); render();
  }
  function bind() {
    $$('[data-go]').forEach(function (b) { b.onclick = function () { if (b.dataset.go === 'today') day = today(); go(b.dataset.go); }; });
    var ep = $('#editProfile'); if (ep) ep.onclick = function () { go('setup'); };
    $$('[data-seg] button').forEach(function (b) {
      b.onclick = function () {
        var name = b.parentNode.dataset.seg;
        $$('[data-seg="' + name + '"] button').forEach(function (o) { o.classList.toggle('on', o === b); });
        if (name === 'units') { readStep(); S.settings.units = b.dataset.val; save(); render(); }
        else if (name === 'unitsS') { S.settings.units = b.dataset.val; save(); render(); }
        else if (name === 'planTab') { planTab = b.dataset.val; render(); }
        else if (name === 'sleep') { var x = ctx(), before = x.st, e = entry(day, x.plan); var v = +b.dataset.val; e.sleepH = e.sleepH === v ? null : v; afterChange(day, before, x.plan); }
      };
    });
    $$('[data-rest]').forEach(function (b) {
      b.onclick = function () {
        readStep();
        var d = +b.dataset.rest, r = draft.restDays, i = r.indexOf(d);
        if (i === -1) { if (r.length >= 6) { toast('Keep at least one training day'); return; } r.push(d); r.sort(); } else r.splice(i, 1);
        render();
      };
    });
    $$('[data-min]').forEach(function (b) { b.onclick = function () { var el = $('#f_min'); el.value = Math.max(10, Math.min(180, (fnum(el.value) || 0) + +b.dataset.min)); }; });
    var fd = $('#f_diet');
    if (fd) fd.onchange = function () {
      readStep();
      draft.mealsPerDay = draft.dietStyle === 'fasting' ? 2 : 4;
      render();
    };
    var wz = $('#wiz');
    if (wz) {
      wz.onsubmit = function (ev) {
        ev.preventDefault();
        var errs = readStep();
        if (errs.length) { $('#ferr').innerHTML = errs.map(function (t) { return '<div class="alert danger">' + esc(t) + '</div>'; }).join(''); return; }
        if (step < 3) { step++; window.scrollTo(0, 0); render(); return; }
        var first = !S.profile, old = S.profile || {};
        var p = Object.assign({}, draft);
        p.trainingDays = 7 - p.restDays.length;
        if (!(old.tdeeOverride && Math.abs((old.weightKg || 0) - p.weightKg) < 0.05)) delete p.tdeeOverride;
        p.createdAt = old.createdAt || today();
        var clean = cleanProfile(p);
        if (!clean) { $('#ferr').innerHTML = '<div class="alert danger">' + esc(validateProfile(p).join(' ') || 'Please check your answers.') + '</div>'; return; }
        S.profile = clean; save(); draft = null; day = today(); view = 'today'; render();
        if (E.screen(S.profile).ok) toast(first ? '[ SYSTEM ] Your first quest has arrived.' : '[ SYSTEM ] Plan updated.', 'lvl');
      };
      var bk = $('#back'); if (bk) bk.onclick = function () { readStep(); step--; render(); };
    }
    var pd = $('#prevDay'); if (pd) pd.onclick = function () { var d2 = E.addDays(day, -1); if (d2 >= E.addDays(today(), -60)) { day = d2; render(); } };
    var nd = $('#nextDay'); if (nd) nd.onclick = function () { if (day < today()) { day = E.addDays(day, 1); render(); } };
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
