/* ASCEND original artwork: hand-written SVG drawn for this app (no third-party art). */
(function (root) {
  'use strict';
  var G = '#3fa9ff', P = '#8b5cf6', R = '#f43f5e', Y = '#f5c542';
  var glow = function (id, c) { return '<defs><filter id="' + id + '" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
    '<radialGradient id="' + id + 'r"><stop offset="0" stop-color="' + c + '" stop-opacity=".55"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></radialGradient></defs>'; };

  // Hooded hunter silhouette standing before a gate.
  function hunter(size, color) {
    var c = color || G, s = size || 200;
    return '<svg viewBox="0 0 200 220" width="' + s + '" height="' + (s * 1.1) + '" aria-hidden="true">' + glow('hg', c) +
      '<ellipse cx="100" cy="95" rx="90" ry="95" fill="url(#hgr)"/>' +
      '<g fill="none" stroke="' + c + '" stroke-width="1.5" opacity=".55" filter="url(#hg)"><ellipse cx="100" cy="92" rx="62" ry="80"/><ellipse cx="100" cy="92" rx="52" ry="70" stroke-dasharray="3 7"/></g>' +
      '<g filter="url(#hg)">' +
      '<path d="M100 38c-17 0-28 14-28 31 0 9 3 16 7 21l-17 11c-9 6-14 16-16 27l-8 55c-1 7 4 13 11 13h102c7 0 12-6 11-13l-8-55c-2-11-7-21-16-27l-17-11c4-5 7-12 7-21 0-17-11-31-28-31z" fill="#050912" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M78 72c4-14 12-22 22-22s18 8 22 22c-6-5-14-8-22-8s-16 3-22 8z" fill="#0b1630"/>' +
      '<path d="M88 80l8 3M112 80l-8 3" stroke="' + c + '" stroke-width="3.5" stroke-linecap="round"/>' +
      '<path d="M100 100v84M70 130l-6 52M130 130l6 52" stroke="' + c + '" stroke-width="1" opacity=".5"/>' +
      '<path d="M140 120l26-46" stroke="' + P + '" stroke-width="3" stroke-linecap="round"/><path d="M162 70l8-4-2 9" fill="none" stroke="' + P + '" stroke-width="2"/>' +
      '</g><ellipse cx="100" cy="205" rx="70" ry="6" fill="' + c + '" opacity=".25"/></svg>';
  }

  // Glowing gate (portal) used on loading / plan screens.
  function gate(size, color) {
    var c = color || P, s = size || 180;
    return '<svg viewBox="0 0 200 200" width="' + s + '" height="' + s + '" aria-hidden="true">' + glow('gg', c) +
      '<circle cx="100" cy="100" r="95" fill="url(#ggr)"/>' +
      '<g filter="url(#gg)" fill="none"><ellipse cx="100" cy="104" rx="46" ry="74" stroke="' + c + '" stroke-width="3"/>' +
      '<ellipse cx="100" cy="104" rx="34" ry="60" stroke="' + G + '" stroke-width="1.5" stroke-dasharray="6 6"><animateTransform attributeName="transform" type="rotate" from="0 100 104" to="360 100 104" dur="12s" repeatCount="indefinite"/></ellipse>' +
      '<ellipse cx="100" cy="104" rx="20" ry="40" stroke="' + c + '" stroke-width="1" opacity=".7"/>' +
      '<path d="M100 14v12M100 182v12M20 104h12M168 104h12M44 44l8 8M156 44l-8 8M44 164l8-8M156 164l-8-8" stroke="' + G + '" stroke-width="2" stroke-linecap="round"/></g></svg>';
  }

  // Emblems for the three hunter paths.
  var PATHS = {
    warrior: { name: 'Warrior', color: R, line: 'Strength first. Heavy lifts, iron will.' },
    ranger: { name: 'Ranger', color: '#34d399', line: 'Endurance first. Cardio, speed and stamina.' },
    guardian: { name: 'Guardian', color: G, line: 'Balance. Strength, cardio and discipline together.' }
  };
  function emblem(path, size) {
    var p = PATHS[path] || PATHS.guardian, c = p.color, s = size || 64, inner;
    if (path === 'warrior') inner = '<path d="M50 20l6 40h-12z" fill="' + c + '"/><path d="M36 60h28M50 60v18M44 80h12" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/>';
    else if (path === 'ranger') inner = '<path d="M34 24c22 8 22 44 0 52" fill="none" stroke="' + c + '" stroke-width="4"/><path d="M34 24v52M30 50h40M62 44l8 6-8 6" fill="none" stroke="' + c + '" stroke-width="3.5" stroke-linecap="round"/>';
    else inner = '<path d="M50 20l24 9v19c0 15-10 26-24 32-14-6-24-17-24-32V29z" fill="none" stroke="' + c + '" stroke-width="4"/><path d="M40 50l7 7 13-14" fill="none" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/>';
    return '<svg viewBox="0 0 100 100" width="' + s + '" height="' + s + '" aria-hidden="true">' + glow('e' + path, c) +
      '<circle cx="50" cy="50" r="46" fill="url(#e' + path + 'r)"/><g filter="url(#e' + path + ')"><path d="M50 4l40 23v46L50 96 10 73V27z" fill="#050912" stroke="' + c + '" stroke-width="2"/>' + inner + '</g></svg>';
  }

  // Line icons (24x24) for option cards.
  var I = {
    male: '<circle cx="10" cy="14" r="6"/><path d="M14.5 9.5 20 4M15 4h5v5"/>',
    female: '<circle cx="12" cy="9" r="6"/><path d="M12 15v7M9 19h6"/>',
    home: '<path d="M3 11 12 4l9 7M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    dumbbell: '<path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12"/>',
    barbell: '<path d="M2 12h20M5 7v10M8 5v14M16 5v14M19 7v10"/>',
    sunrise: '<path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 6v3M5 11l2 1M19 11l-2 1"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    moon: '<path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/>',
    shield: '<path d="M12 2 4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6z"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    leaf: '<path d="M5 19c0-9 6-15 15-15 0 9-6 15-15 15zM5 19l8-8"/>',
    meat: '<path d="M15 4a6 6 0 0 1 4 10l-6 6a4 4 0 0 1-6-1l-2-2a4 4 0 0 1 0-5l6-6a6 6 0 0 1 4-2z"/><circle cx="14" cy="9" r="2"/>',
    plate: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bread: '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 2 7.5V20H6v-6.5A4 4 0 0 1 4 10z"/>',
    drop: '<path d="M12 3s7 7 7 12a7 7 0 0 1-14 0c0-5 7-12 7-12z"/>',
    seed: '<path d="M12 21V11M12 11c0-4-3-7-7-7 0 4 3 7 7 7zM12 13c0-4 3-7 7-7 0 4-3 7-7 7z"/>',
    crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
    flame: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z"/>',
    heart: '<path d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>',
    skull: '<path d="M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10 20v-2M14 20v-2"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    ruler: '<path d="M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2"/>',
    scale: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 9a5 5 0 0 1 8 0l-3 3"/>'
  };
  function icon(name, size, color) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 28) + '" height="' + (size || 28) + '" fill="none" stroke="' + (color || 'currentColor') + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (I[name] || I.target) + '</svg>';
  }

  // Original System messages shown once a day on the home screen.
  var MESSAGES = [
    'A new day. A new quest. The System is watching.',
    'Strength is not given. It is earned one rep at a time.',
    'The gate is open. Only those who move forward level up.',
    'Yesterday\u2019s limit is today\u2019s warm-up.',
    'Discipline is the stat that raises every other stat.',
    'No one is coming to train for you, hunter.',
    'Small quests cleared daily become a rank-up.',
    'Rest is part of the plan. Skipping is not.',
    'Your rival is the person you were last month.',
    'The weight you lose is the weakness you leave behind.',
    'Every completed quest is proof. Collect more proof.',
    'Fuel the body like equipment. Precise. Deliberate.',
    'Sleep is where the System applies your upgrades.',
    'Clear today. Tomorrow\u2019s gate will be harder.'
  ];

  var api = { hunter: hunter, gate: gate, emblem: emblem, icon: icon, PATHS: PATHS, MESSAGES: MESSAGES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Art = api;
})(this);
