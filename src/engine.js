/* ASCEND engine: all plan math. Every constant cites a section of
 * research/fast-weight-loss-research.md ("§n") or research/push-pull-workout-research.md ("T§n"). Items marked GUESS are design
 * choices not in the research doc. Pure functions, no DOM. */
(function (root) {
  'use strict';

  var C = {
    MIFFLIN: { w: 10, h: 6.25, a: -5, male: 5, female: -161 },          // §3.1
    ACTIVITY_FACTORS: { sedentary: 1.2, light: 1.375, moderate: 1.55,
                        very: 1.725, extreme: 1.9 },                     // §3.2
    ACTIVITY_ORDER: ['sedentary', 'light', 'moderate', 'very', 'extreme'],
    DEFAULT_DEFICIT_KCAL: 500,                                           // §3.3
    MIN_KCAL: { female: 1200, male: 1500 },                              // §8.1
    MAX_WEEKLY_LOSS_PCT: 0.01,                                           // §4
    MAX_WEEKLY_LOSS_KG: 0.9,                                             // §4
    MILESTONES_PCT: [0.05, 0.10, 0.15],                                  // §4
    PROTEIN_G_PER_KG: { min: 1.2, goal: 1.6, trained: 2.2 },             // §5.2
    PROTEIN_PER_MEAL_MIN: 25,                                            // §5.2
    CARDIO_MIN_WEEK: { min: 150, lossTarget: 250, maintain: 300 },       // §6
    STRENGTH_SESSIONS_MIN: 2,                                            // §6
    SLEEP_MIN_HOURS: 7,                                                  // §7
    BMI: { under: 18.5, over: 25, obese: 30 },                           // §10
    WAIST_RISK_CM: { female: 88, male: 102 },                            // §10
    WHTR_RISK: 0.5,                                                      // §10
    HALL_KCAL_PER_LB: 10,                                                // §11.2
    HALL_TAU_YEARS: 1.44,                                                // §11.2
    KCAL_PER_KG_SHORT_TERM: 7700,                                        // §11.3
    EMA_ALPHA: 0.1,                                                      // §11.2
    LB_TO_KG: 0.45359237,
    IN_TO_CM: 2.54,
    RATE_ALERT_KG: 1,                                                    // §8.2
    MIN_AGE: 18                                                          // §8.3
  };

  function round(x, d) { var m = Math.pow(10, d || 0); return Math.round(x * m) / m; }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function round5(x) { return Math.max(0, Math.round(x / 5) * 5); }

  /* ---------- body metrics ---------- */
  function bmi(weightKg, heightCm) { var m = heightCm / 100; return weightKg / (m * m); }
  function bmiClass(b) {                                                 // §10
    if (b < C.BMI.under) return 'Underweight';
    if (b < C.BMI.over) return 'Healthy';
    if (b < C.BMI.obese) return 'Overweight';
    return 'Obese';
  }
  function ree(p, weightKg) {                                            // §3.1
    var w = weightKg != null ? weightKg : p.weightKg;
    return C.MIFFLIN.w * w + C.MIFFLIN.h * p.heightCm + C.MIFFLIN.a * p.age +
      (p.sex === 'male' ? C.MIFFLIN.male : C.MIFFLIN.female);
  }

  /* Activity level comes from the training plan the app generates.
   * §3.2 table, then one level lower by default because people over-rate
   * activity (§3.2 design suggestion). A physical job adds one level (GUESS). */
  function activityLevel(p) {
    var d = trainingDayCount(p), idx;
    if (d <= 0) idx = 0; else if (d <= 3) idx = 1; else if (d <= 5) idx = 2; else idx = 3;
    if (p.dailyMinutes < 20 && idx > 0) idx -= 1;   // very short sessions count less (GUESS)
    idx = Math.max(0, idx - 1);                      // conservative default, §3.2
    if (p.physicalJob) idx = Math.min(4, idx + 1);
    return C.ACTIVITY_ORDER[idx];
  }

  /* ---------- safety screen, §8.3 ---------- */
  function screen(p) {
    var blocks = [], warnings = [];
    if (p.age < C.MIN_AGE) blocks.push({ code: 'minor', text: 'You are under 18. Weight-loss plans for teens need a doctor or pediatrician.' });
    var b = bmi(p.weightKg, p.heightCm);
    if (b < C.BMI.under) blocks.push({ code: 'underweight', text: 'Your BMI is ' + round(b, 1) + ', which is underweight. A calorie deficit is not safe here; please talk to a clinician.' });
    if (p.pregnant) blocks.push({ code: 'pregnant', text: 'Pregnant or breastfeeding: dieting needs a clinician\'s guidance.' });
    if (p.eatingDisorder) blocks.push({ code: 'ed', text: 'History of an eating disorder: calorie targets can be harmful without a care team.' });
    var med = [];
    if (p.diabetesMeds) med.push({ code: 'diabetes', text: 'Diabetes medication: a calorie deficit can change the dose you need.' });
    if (p.gallstones) med.push({ code: 'gallstones', text: 'Gallstones: rapid loss raises gallstone risk (§8.2).' });
    // GUESS: these two can be unlocked when the user confirms clinician clearance.
    if (p.clinicianCleared) warnings = warnings.concat(med); else blocks = blocks.concat(med);
    return { ok: blocks.length === 0, blocks: blocks, warnings: warnings };
  }

  /* ---------- goal checks ---------- */
  function goalCheck(p) {
    var goalW = p.weightKg - p.goalLossKg;
    var goalBmi = bmi(goalW, p.heightCm);
    var minHealthyW = C.BMI.under * Math.pow(p.heightCm / 100, 2);
    var res = { goalWeightKg: goalW, goalBmi: goalBmi, ok: true, note: null,
                maxLossKg: Math.max(0, p.weightKg - minHealthyW) };
    if (!(p.goalLossKg > 0)) { res.ok = false; res.note = 'Enter how much weight you want to lose.'; }
    else if (goalBmi < C.BMI.under) {
      res.ok = false;
      res.note = 'That goal ends at BMI ' + round(goalBmi, 1) + ' (underweight). The most you can lose and stay at a healthy BMI is about ' + round(res.maxLossKg, 1) + ' kg.';
    }
    return res;
  }

  /* ---------- nutrition, §3.3 §4 §5 §8.1 ---------- */
  function maxWeeklyLossKg(weightKg) {
    return Math.min(C.MAX_WEEKLY_LOSS_PCT * weightKg, C.MAX_WEEKLY_LOSS_KG);
  }

  function nutrition(p, currentKg, opts) {
    opts = opts || {};
    var w = currentKg;
    var R = ree(p, w);
    var level = activityLevel(p);
    var formulaTdee = R * C.ACTIVITY_FACTORS[level];
    var tdee = p.tdeeOverride ? p.tdeeOverride : formulaTdee;          // §11.3
    var maintenance = !!opts.maintenance;
    var capKg = maxWeeklyLossKg(w);
    var capDeficit = capKg * C.KCAL_PER_KG_SHORT_TERM / 7;
    var wanted = p.pace === 'max' ? capDeficit : C.DEFAULT_DEFICIT_KCAL;
    var deficit = maintenance ? 0 : Math.min(wanted, capDeficit);
    var floor = C.MIN_KCAL[p.sex === 'male' ? 'male' : 'female'];
    var target = tdee - deficit;
    var clamped = false;
    if (!maintenance && target < floor) { target = floor; clamped = true; }
    var noSafeDeficit = !maintenance && tdee - floor < 100;   // floor leaves (almost) no deficit, §8.1
    deficit = Math.max(0, tdee - target);
    var weeklyKg = deficit * 7 / C.KCAL_PER_KG_SHORT_TERM;

    // Protein §5.2: base on goal weight when BMI >= 30 (§5.2 design note).
    var b = bmi(w, p.heightCm);
    var goalW = p.weightKg - p.goalLossKg;
    var refW = b >= C.BMI.obese ? Math.min(w, Math.max(Math.min(goalW, C.BMI.over * Math.pow(p.heightCm / 100, 2)), C.BMI.under * Math.pow(p.heightCm / 100, 2))) : w;
    var perKg = p.experience === 'trained' ? C.PROTEIN_G_PER_KG.trained : C.PROTEIN_G_PER_KG.goal;
    // GUESS: cap protein at 40% of calories so carbs and fat keep room.
    var proteinCap = target * 0.40 / 4;
    var proteinG = Math.round(Math.min(perKg * refW, proteinCap));
    var proteinMin = Math.round(Math.min(C.PROTEIN_G_PER_KG.min * refW, proteinG));

    // Fat / carb split by diet style. §2 says any style works at equal calories.
    // GUESS: fat share 30% balanced / 45% low-carb / 20% low-fat; carbs fill the rest.
    var fatPct = { balanced: 0.30, lowcarb: 0.45, lowfat: 0.20, fasting: 0.30 }[p.dietStyle] || 0.30;
    var fatG = target * fatPct / 9;
    var carbG = (target - proteinG * 4 - fatG * 9) / 4;
    if (carbG < 50 && p.dietStyle !== 'lowcarb') {  // keep >= 50 g carbs unless low-carb (GUESS)
      carbG = 50; fatG = Math.max(0, (target - proteinG * 4 - carbG * 4) / 9);
    }
    if (carbG < 0) { carbG = 0; fatG = Math.max(0, (target - proteinG * 4) / 9); }
    // 16:8 fasting: 2 or 3 meals inside the 12:00-20:00 window (§5.1); otherwise 3 meals or 3 + snack.
    var meals = p.dietStyle === 'fasting' ? (p.mealsPerDay === 3 ? 3 : 2) : (p.mealsPerDay === 3 ? 3 : 4);
    return {
      reeKcal: Math.round(R), activityLevel: level, activityFactor: C.ACTIVITY_FACTORS[level],
      formulaTdee: Math.round(formulaTdee), tdeeKcal: Math.round(tdee), recalibrated: !!p.tdeeOverride,
      targetKcal: Math.round(target), deficitKcal: Math.round(deficit), floorKcal: floor, clampedToFloor: clamped, noSafeDeficit: noSafeDeficit,
      weeklyLossKg: round(weeklyKg, 2), maxWeeklyLossKg: round(capKg, 2), maintenance: maintenance,
      proteinG: proteinG, proteinMinG: proteinMin, proteinPerKg: perKg, proteinRefKg: round(refW, 1),
      fatG: Math.round(fatG), carbG: Math.round(carbG), meals: meals,
      proteinPerMealG: Math.max(C.PROTEIN_PER_MEAL_MIN, Math.round(proteinG / meals))
    };
  }

  /* ---------- projection, §11 ---------- */
  function projection(startKg, lossKg, nut) {
    // Fast bound: the app re-targets as you get lighter, so loss stays near the planned rate.
    var linearWeeks = nut.weeklyLossKg > 0 ? lossKg / nut.weeklyLossKg : Infinity;
    // Slow bound: Hall model with intake frozen at today's target (§11.2).
    var eventualKg = nut.deficitKcal / C.HALL_KCAL_PER_LB * C.LB_TO_KG;
    var hallWeeks = Infinity;
    if (eventualKg > 0 && lossKg < eventualKg * 0.95) {
      hallWeeks = -C.HALL_TAU_YEARS * Math.log(1 - lossKg / eventualKg) * 52.18;
    }
    return { fastWeeks: Math.ceil(linearWeeks), slowWeeks: isFinite(hallWeeks) ? Math.ceil(hallWeeks) : null,
             hallEventualKg: round(eventualKg, 1) };
  }

  function milestones(startKg) {
    return C.MILESTONES_PCT.map(function (pct) {
      return { pct: pct, lossKg: round(startKg * pct, 1), weightKg: round(startKg * (1 - pct), 1) };
    });
  }

  /* ---------- training ----------
   * "T§n" cites research/push-pull-workout-research.md (the training companion);
   * plain "§n" cites fast-weight-loss-research.md. */
  var T = {
    MIN_GAP_DAYS: 2,                                                     // T§4: >= 48 h before the same muscles again
    MAX_STRENGTH_DAYS: { beginner: 3, trained: 4 },                      // T§3
    REST_SEC: 90,                                                        // T§5
    SETS: { beginner: 3, trained: 4 },                                   // T§5
    REPS: { beginner: '8\u201312', trained: '6\u201312' },               // T§5
    MIN_PER_EXERCISE: { beginner: 8, trained: 10 },                      // T§6 (GUESS: sets + 90 s rests + setup)
    BLOCK_WEEKS: 2,                                                      // T§8: new exercises every two weeks
    LIFT_SHARE: 0.65, LIFT_CAP_MIN: 50, WARMUP_MIN: 5                    // T§6 (GUESS)
  };

  // [label, free-exercise-db id]. Photos + steps come from window.EXDB (public domain).
  // The first push, pull and hinge are main lifts and stay; everything else rotates every two weeks (T§8).
  var EX = {
    none: {
      squat: [['Bodyweight squat', 'Bodyweight_Squat'], ['Split squat', 'Split_Squats'], ['Step-up with knee raise', 'Step-up_with_Knee_Raise']],
      hinge: [['Glute bridge', 'Butt_Lift_Bridge'], ['Single-leg glute bridge', 'Single_Leg_Glute_Bridge'], ['Glute kickback', 'Glute_Kickback']],
      push: [['Push-up (on knees if needed)', 'Pushups'], ['Incline push-up', 'Incline_Push-Up'], ['Close-hand push-up (on knees if needed)', 'Push-Ups_-_Close_Triceps_Position']],
      pull: [['Inverted row under a sturdy table', 'Inverted_Row'], ['Inverted row with a towel or straps', 'Inverted_Row_with_Straps']],
      lunge: [['Walking lunge', 'Bodyweight_Walking_Lunge'], ['Reverse lunge', 'Crossover_Reverse_Lunge']],
      core: [['Plank', 'Plank'], ['Dead bug', 'Dead_Bug'], ['Side plank', 'Side_Bridge'], ['Reverse crunch', 'Reverse_Crunch'], ['Crunch', 'Crunches']]
    },
    dumbbells: {
      squat: [['Goblet squat', 'Goblet_Squat'], ['Dumbbell squat', 'Dumbbell_Squat'], ['Dumbbell step-up', 'Dumbbell_Step_Ups']],
      hinge: [['Dumbbell Romanian deadlift', 'Stiff-Legged_Dumbbell_Deadlift'], ['Single-leg glute bridge', 'Single_Leg_Glute_Bridge'], ['Glute bridge', 'Butt_Lift_Bridge']],
      push: [['Dumbbell floor press', 'Dumbbell_Floor_Press'], ['Dumbbell shoulder press', 'Dumbbell_Shoulder_Press'], ['Push-up (on knees if needed)', 'Pushups'],
             ['Incline dumbbell press', 'Incline_Dumbbell_Press'], ['Arnold press', 'Arnold_Dumbbell_Press'], ['Incline push-up', 'Incline_Push-Up']],
      pull: [['One-arm dumbbell row', 'One-Arm_Dumbbell_Row'], ['Incline dumbbell row', 'Dumbbell_Incline_Row'], ['Inverted row under a sturdy table', 'Inverted_Row'], ['Bent-over dumbbell row', 'Bent_Over_Two-Dumbbell_Row']],
      lunge: [['Dumbbell split squat', 'Split_Squat_with_Dumbbells'], ['Dumbbell reverse lunge', 'Dumbbell_Rear_Lunge'], ['Dumbbell lunge', 'Dumbbell_Lunges']],
      core: [['Plank', 'Plank'], ['Farmer\u2019s carry', 'Farmers_Walk'], ['Side plank', 'Side_Bridge'], ['Dead bug', 'Dead_Bug'], ['Reverse crunch', 'Reverse_Crunch']]
    },
    gym: {
      squat: [['Barbell squat', 'Barbell_Squat'], ['Leg press', 'Leg_Press'], ['Goblet squat', 'Goblet_Squat'], ['Hack squat machine', 'Hack_Squat'], ['Dumbbell step-up', 'Dumbbell_Step_Ups']],
      hinge: [['Romanian deadlift', 'Romanian_Deadlift'], ['Hip thrust', 'Barbell_Hip_Thrust'], ['Lying leg curl', 'Lying_Leg_Curls'], ['Cable pull-through', 'Pull_Through']],
      push: [['Bench press', 'Barbell_Bench_Press_-_Medium_Grip'], ['Overhead press', 'Standing_Military_Press'], ['Dumbbell floor press', 'Dumbbell_Floor_Press'],
             ['Incline dumbbell press', 'Incline_Dumbbell_Press'], ['Dumbbell shoulder press', 'Dumbbell_Shoulder_Press'], ['Push-up (on knees if needed)', 'Pushups']],
      pull: [['Lat pulldown', 'Wide-Grip_Lat_Pulldown'], ['Seated cable row', 'Seated_Cable_Rows'], ['One-arm dumbbell row', 'One-Arm_Dumbbell_Row'],
             ['Close-grip pulldown', 'Close-Grip_Front_Lat_Pulldown'], ['Incline dumbbell row', 'Dumbbell_Incline_Row'], ['Inverted row on a bar', 'Inverted_Row']],
      lunge: [['Walking lunge', 'Barbell_Walking_Lunge'], ['Dumbbell split squat', 'Split_Squat_with_Dumbbells'], ['Dumbbell reverse lunge', 'Dumbbell_Rear_Lunge']],
      core: [['Cable crunch', 'Cable_Crunch'], ['Hanging leg raise', 'Hanging_Leg_Raise'], ['Plank', 'Plank'], ['Farmer\u2019s carry', 'Farmers_Walk'], ['Side plank', 'Side_Bridge']]
    }
  };
  var BODYWEIGHT = { Pushups: 1, 'Incline_Push-Up': 1, Inverted_Row: 1, Inverted_Row_with_Straps: 1, Single_Leg_Glute_Bridge: 1, Plank: 1, Dead_Bug: 1, Hanging_Leg_Raise: 1,
    'Push-Ups_-_Close_Triceps_Position': 1, Butt_Lift_Bridge: 1, Glute_Kickback: 1, Side_Bridge: 1, Reverse_Crunch: 1, Crunches: 1 };
  var CORE_BY_REPS = { Cable_Crunch: 1, Hanging_Leg_Raise: 1, Dead_Bug: 1, Reverse_Crunch: 1, Crunches: 1 };   // counted in reps, not held for time

  /* Day templates, T§3. `slots` are in priority order: a short session keeps the first ones.
   * [movement group, index into that group's list]. `hits` = muscle groups that need recovery. */
  var DAYS = {
    push:  { title: 'Push day', muscles: 'Chest, shoulders, triceps, plus one squat', hits: ['push', 'legs'],
             slots: [['push', 0], ['push', 1], ['squat', 0], ['core', 0], ['push', 2]] },
    pull:  { title: 'Pull day', muscles: 'Back, biceps, grip and core', hits: ['pull'],
             slots: [['pull', 0], ['pull', 1], ['core', 1], ['pull', 2], ['core', 0]] },
    legs:  { title: 'Leg day', muscles: 'Glutes, hamstrings, quads', hits: ['legs'],
             slots: [['hinge', 0], ['squat', 1], ['lunge', 0], ['core', 0], ['hinge', 1]] },
    upper: { title: 'Upper body day', muscles: 'Chest, back, shoulders, arms', hits: ['push', 'pull'],
             slots: [['push', 0], ['pull', 0], ['push', 1], ['pull', 1], ['core', 1]] },
    lower: { title: 'Lower body day', muscles: 'Quads, glutes, hamstrings, core', hits: ['legs'],
             slots: [['squat', 0], ['hinge', 0], ['lunge', 0], ['core', 0], ['hinge', 1]] },
    full:  { title: 'Full body day', muscles: 'Legs, chest and back', hits: ['push', 'pull', 'legs'],
             slots: [['hinge', 0], ['push', 0], ['pull', 1], ['lunge', 0], ['core', 0]] },
    fulla: { title: 'Full body A', muscles: 'Legs, chest and back', hits: ['push', 'pull', 'legs'],
             slots: [['squat', 0], ['push', 0], ['pull', 0], ['hinge', 0], ['core', 0]] },
    fullb: { title: 'Full body B', muscles: 'Legs, shoulders and back', hits: ['push', 'pull', 'legs'],
             slots: [['hinge', 1], ['push', 1], ['pull', 1], ['lunge', 1], ['core', 1]] }
  };
  // Splits by number of strength days. The first that fits the user's rest days with 48 h gaps wins.
  var SPLITS = {
    1: [['fulla']],
    2: [['fulla', 'fullb'], ['upper', 'lower']],
    3: [['push', 'pull', 'full'], ['push', 'pull', 'legs']],
    4: [['push', 'pull', 'legs', 'upper']]
  };
  var CARDIO_TYPES = {
    walk: ['Brisk walk', 'Trail_Running_Walking'], incline: ['Incline treadmill walk', 'Walking_Treadmill'],
    run: ['Easy jog', 'Jogging_Treadmill'], bike: ['Cycling', 'Bicycling'], spin: ['Stationary bike', 'Bicycling_Stationary'],
    row: ['Rowing machine', 'Rowing_Stationary'], rope: ['Jump rope', 'Rope_Jumping'],
    elliptical: ['Elliptical', 'Elliptical_Trainer'], stairs: ['Stair climber', 'Stairmaster']
  };
  var DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var DAY_LAYOUT = {
    1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5],
    6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6]
  };

  function activeDays(p) {
    if (Array.isArray(p.restDays)) {
      var a = [];
      for (var d = 0; d < 7; d++) if (p.restDays.indexOf(d) === -1) a.push(d);
      if (a.length) return a;
    }
    return DAY_LAYOUT[clamp(Math.round(p.trainingDays || 3), 1, 7)];
  }
  function trainingDayCount(p) { return activeDays(p).length; }

  // Smallest gap in days (the week repeats) between two sessions that train the same muscle group.
  function smallestGap(plan) {
    var min = 7;
    plan.forEach(function (a) {
      plan.forEach(function (b) {
        if (a === b || !DAYS[a.kind].hits.some(function (h) { return DAYS[b.kind].hits.indexOf(h) !== -1; })) return;
        min = Math.min(min, (b.day - a.day + 7) % 7);
      });
    });
    return min;
  }

  /* Put the split on the user's training days: earliest days first (Mon push, Tue pull),
   * but never the same muscles within 48 h (T§4). Rotating the order (pull first, ...) rescues
   * weeks such as Mon/Wed/Fri/Sun. */
  function scheduleStrength(active, count) {
    var combos = [];
    (function rec(start, chosen) {
      if (chosen.length === count) { combos.push(chosen.slice()); return; }
      for (var i = start; i < active.length; i++) { chosen.push(active[i]); rec(i + 1, chosen); chosen.pop(); }
    })(0, []);
    var options = SPLITS[count];
    for (var o = 0; o < options.length; o++) for (var r = 0; r < count; r++) for (var c = 0; c < combos.length; c++) {
      var plan = combos[c].map(function (d, i) { return { day: d, kind: options[o][(i + r) % count] }; });
      if (smallestGap(plan) >= T.MIN_GAP_DAYS) return { plan: plan, fallback: o > 0 };
    }
    return null;   // not reachable: the last option of every split fits any week (tested)
  }

  /* Two-week blocks, T§8. Blocks start on the Monday of the week the account was made, so new
   * exercises always arrive on a Monday. The order is fixed, never random: the same date always
   * gives the same workout, and a movement comes back with its last weight. */
  var MAIN_LIFT = { push: 1, pull: 1, hinge: 1 };
  // With only two movements in a group there is nothing to rotate around a main lift, so both alternate.
  function hasMainLift(eq, group) { return !!MAIN_LIFT[group] && EX[eq][group].length > 2; }
  function blockIndex(createdAt, date) {
    if (!createdAt || !date) return 0;
    var days = dayDiff(addDays(createdAt, -weekdayOf(createdAt)), date);
    return Math.max(0, Math.floor(days / (7 * T.BLOCK_WEEKS)));
  }
  function blockInfo(createdAt, date) {
    var b = blockIndex(createdAt, date), len = 7 * T.BLOCK_WEEKS, start = addDays(createdAt, -weekdayOf(createdAt) + b * len);
    return { index: b, start: start, next: addDays(start, len) };
  }
  // The movement in slot i of a group during a block, or undefined when the group is too small.
  function pickMovement(eq, group, i, block) {
    var list = EX[eq][group];
    if (i >= list.length) return undefined;
    if (hasMainLift(eq, group)) {
      if (i === 0) return list[0];
      list = list.slice(1); i--;
    }
    // A step of 2 swaps both rotating slots of a day at once, and with an odd pool it still reaches every movement.
    var stepBy = list.length > 2 && list.length % 2 ? 2 : 1;
    return list[(i + block * stepBy) % list.length];
  }

  function cardioPick(p, eq) {
    if (CARDIO_TYPES[p.cardioType]) return CARDIO_TYPES[p.cardioType];
    return eq === 'gym' ? CARDIO_TYPES.incline : CARDIO_TYPES.walk;
  }

  // Exercises for one strength day that fit in `mins`, plus the minutes they take. T§5, T§6
  function liftBlock(kind, eq, trained, mins, block) {
    var level = trained ? 'trained' : 'beginner', circuit = mins < 20;
    var slots = DAYS[kind].slots.filter(function (s) { return pickMovement(eq, s[0], s[1], block); });
    var perEx = T.MIN_PER_EXERCISE[level];
    var budget = Math.min(mins * T.LIFT_SHARE, T.LIFT_CAP_MIN);
    var n = circuit ? 3 : clamp(Math.floor((budget - T.WARMUP_MIN) / perEx), 3, slots.length);
    var sets = circuit ? (mins < 15 ? 2 : 3) : mins < 30 ? 2 : mins < 35 ? 3 : T.SETS[level];
    var exs = slots.slice(0, n).map(function (s) {
      var pick = pickMovement(eq, s[0], s[1], block), isCore = s[0] === 'core', reps;
      if (!isCore) reps = circuit ? '10\u201312' : T.REPS[level];
      else if (CORE_BY_REPS[pick[1]]) reps = '10\u201315 reps';
      else reps = circuit ? '30 s' : trained ? '30\u201360 s' : '20\u201340 s';
      return { key: s[0] + ['', 'b', 'c'][s[1]], id: pick[1], name: pick[0], kind: isCore ? 'core' : 'lift', group: s[0], main: hasMainLift(eq, s[0]) && s[1] === 0,
        sets: sets, reps: reps, weighted: eq !== 'none' && !BODYWEIGHT[pick[1]] };
    });
    return { exercises: exs, minutes: Math.min(mins, T.WARMUP_MIN + n * perEx), circuit: circuit };
  }

  // block = two-week block number, see blockIndex.
  function training(p, maintenance, block) {
    block = block || 0;
    var active = activeDays(p);
    var mins = clamp(Math.round(p.dailyMinutes), 10, 180);
    var eq = EX[p.equipment] ? p.equipment : 'none';
    var trained = p.experience === 'trained';
    var strengthCount = Math.min(active.length, T.MAX_STRENGTH_DAYS[trained ? 'trained' : 'beginner']);   // §6: >= 2 / week
    var sched = scheduleStrength(active, strengthCount), kindOn = {};
    sched.plan.forEach(function (s) { kindOn[s.day] = s.kind; });
    var cardio = cardioPick(p, eq);
    var week = [], cardioTotal = 0, cardioNo = 0, weeklySets = { push: 0, pull: 0, legs: 0 };
    for (var d = 0; d < 7; d++) {
      if (active.indexOf(d) === -1) {
        week.push({ day: DAY_NAMES[d], idx: d, type: 'rest', title: 'Recovery day', exercises: [],
          note: 'Rest, or an easy 20\u201330 min walk if you feel good. Sleep 7+ h (\u00a77).', cardioMin: 0, minutes: 0 });
        continue;
      }
      if (kindOn[d]) {
        var def = DAYS[kindOn[d]], lift = liftBlock(kindOn[d], eq, trained, mins, block), exs = lift.exercises;
        if (block > 0) {
          var before = liftBlock(kindOn[d], eq, trained, mins, block - 1).exercises.map(function (x) { return x.id; });
          exs.forEach(function (x) { x.fresh = before.indexOf(x.id) === -1; });
        }
        exs.forEach(function (x) { if (x.kind === 'lift') weeklySets[x.group === 'push' || x.group === 'pull' ? x.group : 'legs'] += x.sets; });
        var cm = mins - lift.minutes >= 10 ? mins - lift.minutes : 0;
        // Cardio goes after the lifts: strength first keeps strength gains (T§6).
        if (cm) exs.push({ key: 'finisher', id: cardio[1], name: cardio[0] + ' finisher', kind: 'cardio', minutes: cm, intensity: 'moderate' });
        cardioTotal += cm;
        week.push({ day: DAY_NAMES[d], idx: d, type: 'strength', focus: kindOn[d], title: def.title, muscles: def.muscles,
          note: lift.circuit ? 'Circuit: do one set of each, then repeat. Little rest.' : 'Warm up 5 min. Rest about ' + T.REST_SEC + ' s between sets. Stop each set with 1\u20133 reps left in the tank.',
          exercises: exs, cardioMin: cm, minutes: mins });
      } else {
        var intervals = trained && cardioNo % 2 === 1 && mins >= 20;
        cardioNo++;
        cardioTotal += mins;
        week.push({ day: DAY_NAMES[d], idx: d, type: 'cardio', title: intervals ? 'Cardio intervals' : 'Cardio',
          note: intervals ? 'Warm up 5 min, then 1 min hard / 2 min easy, cool down 5 min.' : 'Moderate pace: you can talk, but not sing.',
          exercises: [{ key: 'cardio', id: cardio[1], name: cardio[0], kind: 'cardio', minutes: mins, intensity: intervals ? 'intervals' : 'moderate' }],
          cardioMin: mins, minutes: mins });
      }
    }
    var target = maintenance ? C.CARDIO_MIN_WEEK.maintain : C.CARDIO_MIN_WEEK.lossTarget;
    var notes = [];
    if (cardioTotal < C.CARDIO_MIN_WEEK.min) notes.push('Your schedule gives ' + cardioTotal + ' min of cardio a week. Below 150 min the effect on weight is small (\u00a76). Add walks on rest days to reach ' + target + ' min.');
    else if (cardioTotal < target) notes.push('Your schedule gives ' + cardioTotal + ' min of cardio a week. Walks on rest days get you to the ' + target + ' min target (\u00a76).');
    else notes.push('Your schedule gives ' + cardioTotal + ' min of cardio a week, which meets the ' + target + ' min target (\u00a76).');
    if (strengthCount < C.STRENGTH_SESSIONS_MIN) notes.push('Only ' + strengthCount + ' strength session a week. Two or more help keep muscle while you lose fat (\u00a76).');
    else if (sched.fallback) notes.push('Your training days are back to back, so some muscles are trained only once a week. Put a rest day between them to train everything twice (T\u00a74).');
    return { week: week, block: block, cardioMinWeek: cardioTotal, strengthPerWeek: strengthCount, cardioTargetWeek: target, weeklySets: weeklySets,
             twicePerWeek: strengthCount >= 2 && !sched.fallback, notes: notes };
  }

  /* ---------- meal plan, §5 ---------- */
  // per 100 g: kcal, protein, carbs, fat. Approximate USDA FoodData Central values (GUESS-level precision).
  var FOODS = {
    chicken:  { n: 'Chicken breast, cooked', k: 165, p: 31, c: 0, f: 3.6 },
    beef:     { n: 'Lean beef (95% lean), cooked', k: 175, p: 26, c: 0, f: 7 },
    salmon:   { n: 'Salmon, cooked', k: 206, p: 22, c: 0, f: 12 },
    tuna:     { n: 'Tuna in water, drained', k: 116, p: 26, c: 0, f: 1 },
    eggs:     { n: 'Eggs (1 large ≈ 50 g)', k: 143, p: 12.6, c: 0.7, f: 9.5 },
    whites:   { n: 'Egg whites', k: 52, p: 11, c: 0.7, f: 0.2 },
    yogurt:   { n: 'Greek yogurt, 0% plain', k: 59, p: 10.3, c: 3.6, f: 0.4 },
    cottage:  { n: 'Cottage cheese, 1%', k: 72, p: 12.4, c: 2.7, f: 1 },
    tofu:     { n: 'Firm tofu', k: 144, p: 17.3, c: 2.8, f: 8.7 },
    tempeh:   { n: 'Tempeh', k: 192, p: 20, c: 7.6, f: 10.8 },
    lentils:  { n: 'Lentils, cooked', k: 116, p: 9, c: 20, f: 0.4 },
    whey:     { n: 'Whey protein powder', k: 400, p: 80, c: 8, f: 6 },
    oats:     { n: 'Rolled oats (dry)', k: 389, p: 16.9, c: 66, f: 6.9 },
    rice:     { n: 'Brown rice, cooked', k: 123, p: 2.7, c: 25.6, f: 1 },
    potato:   { n: 'Potatoes, boiled', k: 87, p: 1.9, c: 20, f: 0.1 },
    sweetpot: { n: 'Sweet potato, baked', k: 90, p: 2, c: 20.7, f: 0.2 },
    bread:    { n: 'Whole-grain bread', k: 247, p: 13, c: 41, f: 3.4 },
    pasta:    { n: 'Whole-wheat pasta, cooked', k: 149, p: 6, c: 30, f: 1.7 },
    quinoa:   { n: 'Quinoa, cooked', k: 120, p: 4.4, c: 21.3, f: 1.9 },
    berries:  { n: 'Berries', k: 57, p: 0.7, c: 14.5, f: 0.3 },
    banana:   { n: 'Banana', k: 89, p: 1.1, c: 22.8, f: 0.3 },
    apple:    { n: 'Apple', k: 52, p: 0.3, c: 13.8, f: 0.2 },
    broccoli: { n: 'Broccoli', k: 35, p: 2.4, c: 7.2, f: 0.4 },
    spinach:  { n: 'Spinach or salad greens', k: 23, p: 2.9, c: 3.6, f: 0.4 },
    peppers:  { n: 'Peppers, onions, tomatoes', k: 30, p: 1, c: 6, f: 0.3 },
    oil:      { n: 'Olive oil (1 tbsp ≈ 14 g)', k: 884, p: 0, c: 0, f: 100 },
    avocado:  { n: 'Avocado', k: 160, p: 2, c: 8.5, f: 14.7 },
    almonds:  { n: 'Almonds', k: 579, p: 21, c: 21.6, f: 49.9 },
    pb:       { n: 'Peanut butter', k: 588, p: 25, c: 20, f: 50 }
  };
  // Meal templates: [protein, carb, veg|null, fat]; rotated by day.
  var MEALS = {
    breakfast: { omni: [['eggs', 'bread', 'spinach', 'avocado'], ['yogurt', 'oats', null, 'almonds'], ['whites', 'oats', null, 'pb'], ['cottage', 'berries', null, 'almonds']],
                 veg:  [['eggs', 'bread', 'spinach', 'avocado'], ['yogurt', 'oats', null, 'almonds'], ['tofu', 'bread', 'peppers', 'oil'], ['cottage', 'berries', null, 'almonds']] },
    lunch:     { omni: [['chicken', 'rice', 'broccoli', 'oil'], ['tuna', 'potato', 'spinach', 'oil'], ['chicken', 'quinoa', 'peppers', 'avocado'], ['beef', 'rice', 'peppers', 'oil']],
                 veg:  [['lentils', 'rice', 'spinach', 'oil'], ['tofu', 'quinoa', 'broccoli', 'oil'], ['tempeh', 'rice', 'peppers', 'avocado'], ['tofu', 'potato', 'spinach', 'oil']] },
    snack:     { omni: [['yogurt', 'berries', null, null], ['cottage', 'apple', null, null], ['whey', 'banana', null, null]],
                 veg:  [['yogurt', 'berries', null, null], ['cottage', 'apple', null, null], ['whey', 'banana', null, null]] },
    dinner:    { omni: [['salmon', 'sweetpot', 'broccoli', null], ['beef', 'pasta', 'peppers', 'oil'], ['chicken', 'potato', 'spinach', 'oil'], ['salmon', 'quinoa', 'spinach', null]],
                 veg:  [['tofu', 'sweetpot', 'broccoli', 'oil'], ['tempeh', 'pasta', 'peppers', 'oil'], ['tofu', 'potato', 'spinach', 'oil'], ['tempeh', 'quinoa', 'broccoli', 'oil']] }
  };

  var FRUIT = { berries: 1, banana: 1, apple: 1 };
  // GUESS: realistic max portion per meal, in grams.
  var MAX_G = { chicken: 250, beef: 250, salmon: 250, tuna: 200, eggs: 200, whites: 300, yogurt: 400, cottage: 350,
                tofu: 300, tempeh: 250, lentils: 300, whey: 40 };
  function sumItems(items) {
    var t = { k: 0, p: 0, c: 0, f: 0 };
    items.forEach(function (it) { var F = FOODS[it.id]; t.k += F.k * it.g / 100; t.p += F.p * it.g / 100; t.c += F.c * it.g / 100; t.f += F.f * it.g / 100; });
    return t;
  }

  function buildMeal(tpl, kcal, protein, fat, opts) {
    var items = [];
    var P = FOODS[tpl[0]];
    // Protein food: enough grams to hit this meal's protein (lentils are carb-heavy: cap them).
    var pg = Math.min(protein / P.p * 100, MAX_G[tpl[0]] || 250);
    pg = Math.min(pg, kcal * 0.7 / P.k * 100);            // protein food takes <= 70% of the meal (GUESS)
    items.push({ id: tpl[0], g: round5(pg) });
    if (tpl[2]) items.push({ id: tpl[2], g: 150 });
    var t = sumItems(items);
    if (tpl[3]) {
      var fg = Math.max(0, fat - t.f) / FOODS[tpl[3]].f * 100;
      fg = Math.min(fg, (kcal - t.k) * 0.5 / FOODS[tpl[3]].k * 100); // fat takes <= half of what is left
      if (fg >= 5) items.push({ id: tpl[3], g: round5(fg) });
      t = sumItems(items);
    }
    if (tpl[1]) {
      var cg = (kcal - t.k) / FOODS[tpl[1]].k * 100;
      cg = Math.min(cg, FRUIT[tpl[1]] ? 250 : 450);          // keep portions realistic (GUESS)
      if (cg >= 10) items.push({ id: tpl[1], g: round5(cg) });
      t = sumItems(items);
      if (kcal - t.k > 60) {                                  // still short: add a filler food
        var fid = (!tpl[3] || opts.lowcarb) ? 'almonds' : 'bread';
        var add = round5((kcal - t.k) / FOODS[fid].k * 100);
        var ex = items.filter(function (it) { return it.id === fid; })[0];
        if (ex) ex.g += add; else items.push({ id: fid, g: add });
      }
    }
    var tot = sumItems(items);
    if (tot.k > kcal * 1.05) {                              // scale the whole meal down to its share
      var f = kcal / tot.k;
      items.forEach(function (it) { it.g = round5(it.g * f); });
      items = items.filter(function (it) { return it.g > 0; });
      tot = sumItems(items);
    }
    return { items: items.map(function (it) { return { name: FOODS[it.id].n, g: it.g, kcal: Math.round(FOODS[it.id].k * it.g / 100) }; }),
             kcal: Math.round(tot.k), protein: Math.round(tot.p), carbs: Math.round(tot.c), fat: Math.round(tot.f) };
  }

  function mealPlan(p, nut) {
    var veg = p.foodPref === 'vegetarian' ? 'veg' : 'omni';
    var fasting = p.dietStyle === 'fasting', slots;
    if (fasting && nut.meals === 2) slots = [{ key: 'lunch', label: 'Meal 1 (breaks the fast)', time: '12:00', share: 0.45 }, { key: 'dinner', label: 'Meal 2', time: '19:30', share: 0.55 }];
    else if (fasting) slots = [{ key: 'lunch', label: 'Meal 1 (breaks the fast)', time: '12:00', share: 0.4 }, { key: 'snack', label: 'Meal 2', time: '15:30', share: 0.15 }, { key: 'dinner', label: 'Meal 3', time: '19:30', share: 0.45 }];
    else if (nut.meals === 3) slots = [{ key: 'breakfast', label: 'Breakfast', time: '08:00', share: 0.3 }, { key: 'lunch', label: 'Lunch', time: '12:30', share: 0.35 }, { key: 'dinner', label: 'Dinner', time: '19:00', share: 0.35 }];
    else slots = [{ key: 'breakfast', label: 'Breakfast', time: '08:00', share: 0.25 }, { key: 'lunch', label: 'Lunch', time: '12:30', share: 0.3 },
         { key: 'snack', label: 'Snack', time: '16:00', share: 0.15 }, { key: 'dinner', label: 'Dinner', time: '19:30', share: 0.3 }];
    var days = [];
    for (var d = 0; d < 7; d++) {
      var meals = slots.map(function (s) {
        var list = MEALS[s.key][veg];
        var tpl = list[d % list.length];
        var protein = nut.proteinG * s.share;
        var m = buildMeal(tpl, nut.targetKcal * s.share, Math.max(protein, s.key === 'snack' ? 15 : C.PROTEIN_PER_MEAL_MIN), nut.fatG * s.share, { lowcarb: p.dietStyle === 'lowcarb' });
        m.label = s.label; m.time = s.time;
        return m;
      });
      var tot = meals.reduce(function (a, m) { a.kcal += m.kcal; a.protein += m.protein; a.carbs += m.carbs; a.fat += m.fat; return a; }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
      days.push({ day: DAY_NAMES[d], meals: meals, total: tot });
    }
    return {
      days: days,
      eatMore: ['Lean protein at every meal (§5.2)', 'Vegetables and fruit: big volume, few calories (§5.3)', 'Beans, lentils, whole grains, potatoes', 'Water, black coffee, tea'],
      limit: ['Ultra-processed snacks, sweets and fast food (~500 kcal/day overeating in the NIH trial, §5.3)', 'Sugary drinks and juice', 'Alcohol', 'Fried food and large amounts of added oil']
    };
  }

  /* ---------- tracking analytics, §10 §11 ---------- */
  function dayDiff(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

  function trend(entries) {
    var ws = entries.filter(function (e) { return e.weightKg > 0; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var out = [], ema = null;
    var prev = null;
    ws.forEach(function (e) {
      if (ema === null) ema = e.weightKg;
      else {
        var gap = Math.max(1, dayDiff(prev, e.date));
        var a = 1 - Math.pow(1 - C.EMA_ALPHA, gap);        // alpha per day, so sparse weigh-ins still track
        ema = ema + a * (e.weightKg - ema);
      }
      prev = e.date;
      out.push({ date: e.date, weightKg: e.weightKg, trendKg: ema });
    });
    return out;
  }

  function trendAt(tr, date, maxAgeDays) { // last trend value on or before date (optionally not older than maxAgeDays)
    var v = null, d = null;
    for (var i = 0; i < tr.length; i++) { if (tr[i].date <= date) { v = tr[i].trendKg; d = tr[i].date; } else break; }
    if (v !== null && maxAgeDays != null && dayDiff(d, date) > maxAgeDays) return null;
    return v;
  }

  function addDays(date, n) { var t = new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000); return t.toISOString().slice(0, 10); }

  function analyze(profile, entries, today) {
    var tr = trend(entries);
    var res = { trend: tr, alerts: [], currentKg: profile.weightKg, weeklyChangeKg: null, pctLost: 0, sleepAvg: null, recalibration: null };
    if (!tr.length) return res;
    var last = tr[tr.length - 1];
    res.currentKg = last.trendKg;
    res.pctLost = (profile.weightKg - last.trendKg) / profile.weightKg * 100;
    var startDate = tr[0].date;
    // Only compare against a weigh-in from near a week ago; old points after a long gap would mislead.
    var wkAgo = trendAt(tr, addDays(last.date, -7), 4);
    if (dayDiff(last.date, today) > 10) wkAgo = null;
    if (wkAgo !== null && dayDiff(startDate, last.date) >= 7) res.weeklyChangeKg = last.trendKg - wkAgo;
    // Rate alert §8.2: >1% BW or >1 kg per week, two weeks in a row, after the first 2 weeks.
    var w2 = trendAt(tr, addDays(last.date, -14), 4);
    if (wkAgo !== null && w2 !== null && dayDiff(startDate, last.date) >= 28) {
      var l1 = wkAgo - last.trendKg, l2 = w2 - wkAgo;
      var lim = function (w) { return Math.min(C.MAX_WEEKLY_LOSS_PCT * w, C.RATE_ALERT_KG); };
      if (l1 > lim(wkAgo) && l2 > lim(w2)) res.alerts.push({ level: 'danger', text: 'You have lost more than ' + round(lim(wkAgo), 1) + ' kg a week for 2 weeks. Fast loss raises gallstone risk (§8.2). Eat a bit more or check with a clinician.' });
    }
    // Sleep §7
    var recent = entries.filter(function (e) { return e.sleepH > 0 && dayDiff(e.date, today) >= 0 && dayDiff(e.date, today) < 7; });
    if (recent.length) {
      res.sleepAvg = recent.reduce(function (a, e) { return a + e.sleepH; }, 0) / recent.length;
      if (recent.length >= 3 && res.sleepAvg < C.SLEEP_MIN_HOURS) res.alerts.push({ level: 'warn', text: 'Your 7-day sleep average is ' + round(res.sleepAvg, 1) + ' h. Under 7 h shifts loss from fat toward muscle (§7).' });
    }
    // Adaptive TDEE §11.3: last 14–28 days with >= 10 calorie logs.
    var winStart = addDays(today, -21);
    var win = entries.filter(function (e) { return e.date >= winStart && e.date <= today; });
    var kc = win.filter(function (e) { return e.kcal > 0; });
    // Use weigh-ins inside the window only, so an old weigh-in before a gap can't skew it.
    var inWin = tr.filter(function (x) { return x.date >= winStart && x.date <= today; });
    if (kc.length >= 10 && inWin.length >= 7) {
      var a0 = inWin[0], a1 = inWin[inWin.length - 1];
      var days = dayDiff(a0.date, a1.date);
      // Re-run the EMA inside the window so its start isn't dragged by pre-window history.
      var wtr = trend(inWin.map(function (x) { return { date: x.date, weightKg: x.weightKg }; }));
      var startT = wtr[0].trendKg, endT = wtr[wtr.length - 1].trendKg;
      if (days >= 14) {
        var avg = kc.reduce(function (a, e) { return a + e.kcal; }, 0) / kc.length;
        var obs = avg + (startT - endT) / days * C.KCAL_PER_KG_SHORT_TERM;
        // GUESS: keep within ±25% of the formula, since logging errors are common.
        var formula = ree(profile, res.currentKg) * C.ACTIVITY_FACTORS[activityLevel(profile)];
        obs = clamp(obs, formula * 0.75, formula * 1.25);
        res.recalibration = { observedTdee: Math.round(obs), avgIntake: Math.round(avg), days: days };
      }
    }
    return res;
  }

  /* ---------- RPG layer (all GUESS: game design, not health science) ---------- */
  var RANKS = [{ r: 'E', lv: 1 }, { r: 'D', lv: 5 }, { r: 'C', lv: 10 }, { r: 'B', lv: 20 }, { r: 'A', lv: 35 }, { r: 'S', lv: 50 }];
  var PENALTY = { minutes: 15, xp: 30 };   // GUESS: modest and never stacks, so a miss can't snowball into overtraining

  function weekdayOf(date) { return (new Date(Date.parse(date + 'T12:00:00Z')).getUTCDay() + 6) % 7; }

  function workoutDone(dayPlan, e) {
    var done = (e && e.done) || {};
    // An entry remembers the exercise list it was created with, so later plan edits don't rewrite history.
    if (e && Array.isArray(e.keys)) return e.keys.every(function (k) { return done[k]; });
    if (!dayPlan || dayPlan.type === 'rest') return true;
    return dayPlan.exercises.every(function (x) { return done[x.key]; });
  }

  var KEY_NAMES = { push: 'Push', pull: 'Pull', squat: 'Squat', hinge: 'Hip hinge', lunge: 'Lunge', core: 'Core', finisher: 'Cardio finisher', cardio: 'Cardio' };
  /* The plan a day is judged against. A past day, or a workout already finished today, keeps the
   * exercise list it was logged with, so a new schedule never changes old XP or finished quests. */
  function dayPlanFor(dayPlan, e, isPast) {
    if (!e || !Array.isArray(e.keys)) return dayPlan;
    if (e.keys.join() === dayPlan.exercises.map(function (x) { return x.key; }).join()) return dayPlan;
    var done = e.done || {};
    var finished = e.keys.length ? e.keys.every(function (k) { return done[k]; }) : !!e.restOk;
    if (!isPast && !finished) return dayPlan;
    if (!e.keys.length) return { day: dayPlan.day, idx: dayPlan.idx, type: 'rest', title: 'Recovery day', exercises: [], note: 'This was a rest day.', cardioMin: 0, minutes: 0, logged: true };
    var onlyCardio = e.keys.length === 1 && e.keys[0] === 'cardio';
    return { day: dayPlan.day, idx: dayPlan.idx, type: onlyCardio ? 'cardio' : 'strength', title: onlyCardio ? 'Cardio' : 'Strength', note: 'Logged with an earlier version of your plan.', logged: true, cardioMin: 0, minutes: 0,
      exercises: e.keys.map(function (k) {
        var m = /^(push|pull|squat|hinge|lunge|core)([bc])?$/.exec(k);
        return { key: k, id: null, name: (m ? KEY_NAMES[m[1]] + (m[2] ? { b: ' 2', c: ' 3' }[m[2]] : '') : KEY_NAMES[k]) || 'Exercise',
          kind: k === 'cardio' || k === 'finisher' ? 'cardio' : m && m[1] === 'core' ? 'core' : 'lift' };
      }) };
  }

  // The training day before `date` (within 7 days), or null.
  function prevTrainingDay(date, week) {
    for (var i = 1; i <= 7; i++) { var d = addDays(date, -i); if (week[weekdayOf(d)].type !== 'rest') return d; }
    return null;
  }

  // Penalty quest on a training day when the previous training day's workout was not finished.
  // startDate = first day that can count as a miss (the day after setup).
  function penaltyFor(date, week, entries, startDate) {
    var today = week[weekdayOf(date)];
    if (today.type === 'rest') return null;
    var prev = prevTrainingDay(date, week);
    if (!prev || !startDate || prev < startDate) return null;
    if (workoutDone(week[weekdayOf(prev)], entries[prev])) return null;
    return { missedDate: prev, missedTitle: week[weekdayOf(prev)].title, minutes: PENALTY.minutes, xp: PENALTY.xp };
  }

  function questStatus(e, nut, dayPlan, meals) {
    e = e || {};
    var mealsDone = meals ? meals.every(function (m, i) { return e.meals && e.meals[i]; }) : false;
    var q = {
      weigh: e.weightKg > 0,
      workout: workoutDone(dayPlan, e) && (dayPlan ? dayPlan.type !== 'rest' || !!e.restOk : true),
      meals: mealsDone,
      sleep: e.sleepH >= C.SLEEP_MIN_HOURS
    };
    q.all = q.weigh && q.workout && q.meals && q.sleep;
    return q;
  }

  function xpForEntry(e, dayPlan, meals, penaltyApplies) {
    if (!e) return 0;
    var xp = 0, done = e.done || {};
    if (e.weightKg > 0) xp += 10;
    if (dayPlan) dayPlan.exercises.forEach(function (x) { if (done[x.key]) xp += x.kind === 'cardio' ? 10 : 5; });
    if (dayPlan && dayPlan.type === 'rest' && e.restOk) xp += 10;
    if (e.meals) Object.keys(e.meals).forEach(function (k) { if (e.meals[k]) xp += 5; });
    if (e.sleepH >= C.SLEEP_MIN_HOURS) xp += 10;
    if (e.penaltyDone && penaltyApplies) xp += PENALTY.xp;
    if (dayPlan && meals && questStatus(e, null, dayPlan, meals).all) xp += 25;
    return xp;
  }

  function levelFromXp(xp) {
    var lv = 1, need = 100, left = Math.max(0, xp);
    while (left >= need) { left -= need; lv++; need = 100 + 25 * (lv - 1); }
    var rank = RANKS.filter(function (x) { return lv >= x.lv; }).pop().r;
    return { level: lv, intoLevel: left, needed: need, rank: rank };
  }

  function streak(entries, today) {
    var set = {}; entries.forEach(function (e) { set[e.date] = 1; });
    var s = 0, d = today;
    if (!set[d]) d = addDays(d, -1);
    while (set[d]) { s++; d = addDays(d, -1); }
    return s;
  }

  // entriesMap: { 'YYYY-MM-DD': entry }. Misses count for past training days since startDate.
  // entriesMap: { 'YYYY-MM-DD': entry }. startDate = first day that can count as a miss.
  // XP is added day by day and never drops below 0, so a long break can't create hidden debt.
  function stats(entriesMap, plan, today, startDate) {
    var week = plan.training.week, xp = 0, str = 0, agi = 0, vit = 0, dis = 0, misses = 0;
    var dates = {};
    var setupDay = startDate ? addDays(startDate, -1) : null;   // entries from before the account existed never count
    Object.keys(entriesMap).forEach(function (k) { if (k <= today && (!setupDay || k >= setupDay)) dates[k] = 1; });
    if (startDate) for (var d = startDate; d < today; d = addDays(d, 1)) dates[d] = 1;
    Object.keys(dates).sort().forEach(function (date) {
      var e = entriesMap[date], dp = dayPlanFor(week[weekdayOf(date)], e, date < today);
      var meals = plan.meals.days[weekdayOf(date)].meals;
      if (e) {
        xp += xpForEntry(e, dp, meals, !!penaltyFor(date, week, entriesMap, startDate));
        var done = e.done || {};
        dp.exercises.forEach(function (x) { if (done[x.key] && x.kind !== 'cardio') str++; });
        agi += e.cardioMin || 0;
        if (e.sleepH >= C.SLEEP_MIN_HOURS) vit++;
        if (questStatus(e, null, dp, meals).meals) dis++;
      }
      var training = e && Array.isArray(e.keys) ? e.keys.length > 0 : dp.type !== 'rest';
      if (startDate && date >= startDate && date < today && training && !workoutDone(dp, e)) { misses++; xp -= PENALTY.xp; }
      xp = Math.max(0, xp);
    });
    var lv = levelFromXp(xp);
    return { xp: xp, level: lv.level, intoLevel: lv.intoLevel, needed: lv.needed, rank: lv.rank,
             streak: streak(Object.keys(entriesMap).map(function (k) { return entriesMap[k]; }), today), misses: misses,
             STR: 10 + Math.floor(str / 3), AGI: 10 + Math.floor(agi / 30), VIT: 10 + vit, DIS: 10 + dis };
  }

  /* ---------- top-level ---------- */
  function buildPlan(p, currentKg, opts) {
    var cur = currentKg || p.weightKg;
    var goalW = p.weightKg - p.goalLossKg;
    var maintenance = !!(opts && opts.maintenance);
    var underweightNow = bmi(cur, p.heightCm) < C.BMI.under;          // §8.3: never cut below BMI 18.5
    if (underweightNow) maintenance = true;
    var nut = nutrition(p, cur, { maintenance: maintenance });
    var remaining = Math.max(0, cur - goalW);
    return {
      underweightNow: underweightNow,
      bmi: round(bmi(cur, p.heightCm), 1), bmiClass: bmiClass(bmi(cur, p.heightCm)),
      goalWeightKg: round(goalW, 1), remainingKg: round(remaining, 1),
      nutrition: nut, projection: projection(cur, remaining, nut), milestones: milestones(p.weightKg),
      training: training(p, maintenance, blockIndex(p.createdAt, opts && opts.today)), maintenance: maintenance, meals: mealPlan(p, nut)
    };
  }

  var api = { C: C, bmi: bmi, bmiClass: bmiClass, ree: ree, activityLevel: activityLevel, screen: screen, goalCheck: goalCheck,
    nutrition: nutrition, projection: projection, milestones: milestones, training: training, mealPlan: mealPlan,
    trend: trend, analyze: analyze, questStatus: questStatus, xpForEntry: xpForEntry, levelFromXp: levelFromXp,
    stats: stats, streak: streak, buildPlan: buildPlan, workoutDone: workoutDone, dayPlanFor: dayPlanFor, penaltyFor: penaltyFor, weekdayOf: weekdayOf,
    activeDays: activeDays, T: T, EX: EX, DAYS: DAYS, smallestGap: smallestGap, blockIndex: blockIndex, blockInfo: blockInfo, pickMovement: pickMovement, CARDIO_TYPES: CARDIO_TYPES, PENALTY: PENALTY, DAY_NAMES: DAY_NAMES, addDays: addDays, round: round, FOODS: FOODS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
