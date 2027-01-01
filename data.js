/* ==========================================================================
   TQC - Khmer Utilities, Pure-JS SHA-256, SVG Icons, Default Settings & Demo Data
   ========================================================================== */

(function (global) {
  'use strict';

  /* ---------- Pure-JS SHA-256 (works reliably on file:// & HTTP without crypto.subtle) ---------- */
  function sha256(ascii) {
    const utf8 = unescape(encodeURIComponent(ascii));
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    const lengthProperty = 'length';
    let i, j;
    let result = '';
    const words = [];
    const asciiBitLength = utf8[lengthProperty] * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;

    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    let str = utf8 + '\x80';
    while ((str[lengthProperty] % 64) - 56) str += '\x00';
    for (i = 0; i < str[lengthProperty]; i++) {
      j = str.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
    words[words[lengthProperty]] = asciiBitLength;

    for (j = 0; j < words[lengthProperty]; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (i = 0; i < 8; i++) {
        hash[i] = (hash[i] + oldHash[i]) | 0;
      }
    }

    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;

    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
  }

  /* ---------- Khmer Constants & Formatting ---------- */
  const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];
  const KHMER_MONTHS = [
    'មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា',
    'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'
  ];
  const KHMER_DAYS = ['អាទិត្យ', 'ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
  const KHMER_OPTION_LABELS = ['ក', 'ខ', 'គ', 'ឃ', 'ង', 'ច'];
  const LATIN_OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

  const GRADE_LEVELS = [
    'ថ្នាក់ទី៧',
    'ថ្នាក់ទី៨',
    'ថ្នាក់ទី៩',
    'ថ្នាក់ទី១០',
    'ថ្នាក់ទី១១',
    'ថ្នាក់ទី១២'
  ];

  const EXAM_SESSIONS = [
    'ប្រឡងប្រចាំខែ',
    'ប្រឡងតេស្តពាក់កណ្តាលឆមាស',
    'ប្រឡងឆមាសលើកទី១',
    'ប្រឡងឆមាសលើកទី២',
    'ប្រឡងឆមាសទី១',
    'ប្រឡងឆមាសទី២',
    'ប្រឡងចុងឆ្នាំសិក្សា',
    'ប្រឡងសាកល្បង',
    'ប្រឡងឡើងថ្នាក់',
    'ប្រឡងស្តង់ដារជំនាញ'
  ];

  const QUESTION_TYPES = {
    mcq: { label: 'ពហុជ្រើសរើស (MCQ)', short: 'MCQ', badge: 'badge-primary' },
    tf: { label: 'ត្រូវ / ខុស', short: 'ត្រូវ/ខុស', badge: 'badge-purple' },
    fill: { label: 'បំពេញចន្លោះ', short: 'បំពេញ', badge: 'badge-warning' },
    short: { label: 'សំណួរសរសេរខ្លី', short: 'សរសេរខ្លី', badge: 'badge-success' },
    essay: { label: 'សំណួរវិភាគ / លំហាត់', short: 'វិភាគ/លំហាត់', badge: 'badge-danger' },
    matching: { label: 'ផ្គូផ្គង (Matching)', short: 'ផ្គូផ្គង', badge: 'badge-muted' }
  };

  const DIFFICULTIES = {
    easy: { label: 'ងាយ', badge: 'badge-success' },
    medium: { label: 'មធ្យម', badge: 'badge-warning' },
    hard: { label: 'ពិបាក', badge: 'badge-danger' }
  };

  const PAPER_STATUSES = {
    draft: { label: 'ព្រាង', badge: 'badge-muted' },
    review: { label: 'រង់ចាំអនុម័ត', badge: 'badge-warning' },
    ready: { label: 'បានអនុម័ត', badge: 'badge-success' },
    archived: { label: 'បានប្រើប្រាស់', badge: 'badge-primary' }
  };

  const MARGIN_PRESETS = {
    admin_standard: {
      label: 'ស្តង់ដារដ្ឋបាលកម្ពុជា',
      desc: 'លើ 20 • ក្រោម 20 • ឆ្វេង 25 • ស្តាំ 20 mm',
      top: 20, right: 20, bottom: 20, left: 25
    },
    ministry_binding: {
      label: 'ស្តង់ដារក្រសួង (កិបសៀវភៅ)',
      desc: 'លើ 20 • ក្រោម 20 • ឆ្វេង 30 • ស្តាំ 15 mm',
      top: 20, right: 15, bottom: 20, left: 30
    },
    compact: {
      label: 'សន្សំសំចៃក្រដាស',
      desc: 'លើ 15 • ក្រោម 15 • ឆ្វេង 15 • ស្តាំ 15 mm',
      top: 15, right: 15, bottom: 15, left: 15
    },
    equal_20: {
      label: 'ស្មើទាំង ៤ ជ្រុង (2 cm)',
      desc: 'លើ 20 • ក្រោម 20 • ឆ្វេង 20 • ស្តាំ 20 mm',
      top: 20, right: 20, bottom: 20, left: 20
    }
  };

  function toKhmerNum(value, useKhmer = true) {
    const str = String(value ?? '');
    if (!useKhmer) return str;
    return str.replace(/\d/g, (d) => KHMER_DIGITS[Number(d)]);
  }

  function formatKhmerDate(isoDate, includeWeekday = true, useKhmer = true) {
    if (!isoDate) return '';
    const parts = isoDate.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
    const [y, m, d] = parts;
    const dt = new Date(y, m - 1, d);
    const dayName = KHMER_DAYS[dt.getDay()];
    const monthName = KHMER_MONTHS[m - 1] || '';
    const prefix = includeWeekday ? `ថ្ងៃ${dayName} ទី` : 'ថ្ងៃទី';
    const out = `${prefix}${d} ខែ${monthName} ឆ្នាំ${y}`;
    return toKhmerNum(out, useKhmer);
  }

  function getMonthFromIso(isoDate) {
    if (!isoDate) return KHMER_MONTHS[new Date().getMonth()];
    const parts = isoDate.split('-').map(Number);
    if (parts.length !== 3 || isNaN(parts[1])) return '';
    return KHMER_MONTHS[parts[1] - 1] || '';
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ---------- Crisp Inline SVG Icon Library ---------- */
  const ICONS = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    fileText: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>',
    printer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
    database: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    login: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>',
    arrowUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
    arrowDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    award: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    fileWord: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13l1.5 5L12 14l2.5 4L16 13"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>'
  };

  function icon(name) {
    return ICONS[name] || '';
  }

  /* Decorative Khmer administrative divider SVG */
  const KBACH_DIVIDER_SVG = `
    <svg viewBox="0 0 180 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <line x1="6" y1="8" x2="68" y2="8" stroke="#000" stroke-width="1.2"/>
      <path d="M74 8 L81 3 L88 8 L81 13 Z" stroke="#000" stroke-width="1.2" fill="#fff"/>
      <circle cx="90" cy="8" r="3" fill="#000"/>
      <path d="M92 8 L99 3 L106 8 L99 13 Z" stroke="#000" stroke-width="1.2" fill="#fff"/>
      <line x1="112" y1="8" x2="174" y2="8" stroke="#000" stroke-width="1.2"/>
    </svg>
  `;

  /* Default Admin Password Hash — SHA-256 of "**oemsokit097" (never stored as plaintext in DB/UI) */
  const VERIFIED_ADMIN_HASH = sha256('**oemsokit097');

  /* ---------- Seed Database ---------- */
  function createSeedData() {
    const subjects = [
      { id: 'subj_math', code: 'MATH', name: 'គណិតវិទ្យា', nameEn: 'Mathematics', color: '#2563eb', defaultDuration: 60, level: 'ថ្នាក់ទី១២' },
      { id: 'subj_khmer', code: 'KHM', name: 'ភាសាខ្មែរ', nameEn: 'Khmer Literature', color: '#d97706', defaultDuration: 60, level: 'ថ្នាក់ទី១១' },
      { id: 'subj_phys', code: 'PHYS', name: 'រូបវិទ្យា', nameEn: 'Physics', color: '#7c3aed', defaultDuration: 60, level: 'ថ្នាក់ទី១២' },
      { id: 'subj_eng', code: 'ENG', name: 'ភាសាអង់គ្លេស', nameEn: 'English', color: '#059669', defaultDuration: 45, level: 'ថ្នាក់ទី១០' },
      { id: 'subj_it', code: 'IT', name: 'បច្ចេកវិទ្យាព័ត៌មាន', nameEn: 'Information Technology', color: '#0284c7', defaultDuration: 60, level: 'ថ្នាក់ទី១០' },
      { id: 'subj_elec', code: 'ELEC', name: 'អគ្គិសនីទូទៅ', nameEn: 'General Electricity', color: '#dc2626', defaultDuration: 90, level: 'ថ្នាក់ទី១១' }
    ];

    const questionBank = [
      // Mathematics
      {
        id: 'q_m1', subjectId: 'subj_math', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'ពិជគណិត', text: 'តើតម្លៃនៃ 3x + 5 = 20 ស្មើនឹងប៉ុន្មាន?',
        options: ['x = 3', 'x = 5', 'x = 7', 'x = 15'], answer: 1,
        explanation: '3x = 20 - 5 = 15 ⇒ x = 5'
      },
      {
        id: 'q_m2', subjectId: 'subj_math', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'ធរណីមាត្រ', text: 'ផលបូកមុំខាងក្នុងនៃត្រីកោណមួយស្មើនឹងប៉ុន្មានដឺក្រេ?',
        options: ['90°', '120°', '180°', '360°'], answer: 2,
        explanation: 'ផលបូកមុំទាំងបីនៃត្រីកោណតែងតែស្មើ 180°។'
      },
      {
        id: 'q_m3', subjectId: 'subj_math', type: 'mcq', difficulty: 'medium', points: 5,
        topic: 'ភាគរយ', text: 'សិស្សម្នាក់ទទួលបានពិន្ទុ 36 លើ 45។ តើគាត់ទទួលបានប៉ុន្មានភាគរយ?',
        options: ['75%', '80%', '82%', '85%'], answer: 1,
        explanation: '(36 / 45) × 100 = 80%'
      },
      {
        id: 'q_m4', subjectId: 'subj_math', type: 'tf', difficulty: 'easy', points: 5,
        topic: 'ចំនួនបឋម', text: 'ចំនួន 2 គឺជាចំនួនបឋមគូតែមួយគត់។', answer: true,
        explanation: 'ត្រូវ ព្រោះ 2 ចែកដាច់តែនឹង 1 និង 2។'
      },
      {
        id: 'q_m5', subjectId: 'subj_math', type: 'short', difficulty: 'medium', points: 10,
        topic: 'សមីការដឺក្រេទី២', text: 'ចូរដោះស្រាយសមីការ x² - 5x + 6 = 0 រកតម្លៃ x។',
        lines: 3, answer: 'x = 2 ឬ x = 3 (ដោយសារ (x - 2)(x - 3) = 0)'
      },
      {
        id: 'q_m6', subjectId: 'subj_math', type: 'essay', difficulty: 'hard', points: 20,
        topic: 'ធរណីមាត្រ និងវិភាគ', text: 'បន្ទប់រៀនមួយមានរាងចតុកោណកែង បណ្តោយ 12m និងទទឹង 8m។ គេចង់ក្រាលការ៉ូការ៉េទំហំ 0.4m × 0.4m ឱ្យពេញបន្ទប់។ ចូរគណនា៖\nក. ផ្ទៃក្រឡាបន្ទប់\nខ. ចំនួនការ៉ូដែលត្រូវការយ៉ាងតិច',
        lines: 5, answer: 'ក. S = 12 × 8 = 96 m²\nខ. ផ្ទៃការ៉ូ 1 សន្លឹក = 0.4 × 0.4 = 0.16 m²\nចំនួនការ៉ូ = 96 / 0.16 = 600 សន្លឹក'
      },

      // Khmer Literature
      {
        id: 'q_k1', subjectId: 'subj_khmer', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'វេយ្យាករណ៍', text: 'តើពាក្យណាមួយជា «នាមសាធារណៈ»?',
        options: ['ភ្នំពេញ', 'សៀវភៅ', 'សុខា', 'ទន្លេមេគង្គ'], answer: 1,
        explanation: '«សៀវភៅ» ជានាមសាធារណៈ ចំណែកឯពាក្យដទៃជានាមវិសាមញ្ញ។'
      },
      {
        id: 'q_k2', subjectId: 'subj_khmer', type: 'mcq', difficulty: 'medium', points: 5,
        topic: 'សរសេររដ្ឋបាល', text: 'នៅក្នុងលិខិតរដ្ឋបាលកម្ពុជា បាវចនា «ជាតិ សាសនា ព្រះមហាក្សត្រ» ត្រូវដាក់នៅក្រោមអ្វី?',
        options: ['ចំណងជើងលិខិត', 'ព្រះរាជាណាចក្រកម្ពុជា', 'ឈ្មោះក្រសួង', 'ហត្ថលេខា'], answer: 1,
        explanation: 'ដាក់នៅក្រោម «ព្រះរាជាណាចក្រកម្ពុជា» ចំកណ្តាលទំព័រខាងលើ។'
      },
      {
        id: 'q_k3', subjectId: 'subj_khmer', type: 'fill', difficulty: 'easy', points: 5,
        topic: 'សុភាសិត', text: 'សុភាសិតខ្មែរ៖ «ចេះមកពីរៀន មានមកពី....................»។',
        answer: 'រក'
      },
      {
        id: 'q_k4', subjectId: 'subj_khmer', type: 'short', difficulty: 'medium', points: 15,
        topic: 'អក្សរសាស្ត្រ', text: 'ចូរបកស្រាយអត្ថន័យនៃសុភាសិត «ស៊ូទ្រាំក្តីលំបាក ទើបបានជួបក្តីសុខ» ដោយសង្ខេប។',
        lines: 4, answer: 'បង្ហាញពីការតស៊ូ អំណត់ព្យាយាមក្នុងការសិក្សា និងការងារ ដើម្បីទទួលបានជោគជ័យនាពេលអនាគត។'
      },

      // Physics
      {
        id: 'q_p1', subjectId: 'subj_phys', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'មេកានិច', text: 'តើខ្នាតស្តង់ដារ (SI) នៃកម្លាំងគឺជាអ្វី?',
        options: ['ស៊ូល (J)', 'ញូតុន (N)', 'វ៉ាត់ (W)', 'ប៉ាស្កាល់ (Pa)'], answer: 1,
        explanation: 'ខ្នាត SI នៃកម្លាំងគឺ ញូតុន (Newton, N)។'
      },
      {
        id: 'q_p2', subjectId: 'subj_phys', type: 'mcq', difficulty: 'medium', points: 5,
        topic: 'អគ្គិសនី', text: 'តាមច្បាប់អូម (Ohm’s Law) បើ V = 12V និង R = 4Ω តើចរន្ត I ស្មើប៉ុន្មាន?',
        options: ['2A', '3A', '8A', '48A'], answer: 1,
        explanation: 'I = V / R = 12 / 4 = 3A'
      },
      {
        id: 'q_p3', subjectId: 'subj_phys', type: 'tf', difficulty: 'easy', points: 5,
        topic: 'ពន្លឺ', text: 'ល្បឿនពន្លឺក្នុងសុញ្ញាកាសប្រហែល 3 × 10⁸ m/s។', answer: true,
        explanation: 'ត្រូវ ពន្លឺផ្លាស់ទីប្រហែល 300,000 km ក្នុងមួយវិនាទី។'
      },
      {
        id: 'q_p4', subjectId: 'subj_phys', type: 'essay', difficulty: 'hard', points: 20,
        topic: 'ចលនាត្រង់', text: 'រថយន្តមួយបើកបរក្នុងល្បឿនថេរ 72 km/h។ ចូរគណនា៖\nក. ល្បឿនរថយន្តគិតជា m/s\nខ. ចម្ងាយផ្លូវដែលរថយន្តបើកបានក្នុងរយៈពេល 20 វិនាទី',
        lines: 4, answer: 'ក. v = 72 / 3.6 = 20 m/s\nខ. s = v × t = 20 × 20 = 400 m'
      },

      // English
      {
        id: 'q_e1', subjectId: 'subj_eng', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'Grammar', text: 'Choose the correct sentence:',
        options: ['She go to school every day.', 'She goes to school every day.', 'She going to school every day.', 'She gone to school every day.'],
        answer: 1, explanation: 'Third person singular in Present Simple takes -es: goes.'
      },
      {
        id: 'q_e2', subjectId: 'subj_eng', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'Vocabulary', text: 'What is the synonym of "important"?',
        options: ['Small', 'Essential', 'Weak', 'Empty'], answer: 1,
        explanation: '"Essential" means very important.'
      },
      {
        id: 'q_e3', subjectId: 'subj_eng', type: 'fill', difficulty: 'medium', points: 5,
        topic: 'Prepositions', text: 'Our monthly exam starts _________ Monday morning at 8:00 AM.',
        answer: 'on'
      },
      {
        id: 'q_e4', subjectId: 'subj_eng', type: 'matching', difficulty: 'medium', points: 10,
        topic: 'Matching Vocabulary', text: 'ចូរផ្គូផ្គងពាក្យអង់គ្លេស (ជួរ A) ជាមួយអត្ថន័យខ្មែរ (ជួរ B) ឱ្យបានត្រឹមត្រូវ៖',
        pairs: [
          { left: '1. Schedule', right: 'ក. វិញ្ញាសាប្រឡង' },
          { left: '2. Exam paper', right: 'ខ. កាលវិភាគ' },
          { left: '3. Subject', right: 'គ. ពិន្ទុ' },
          { left: '4. Score', right: 'ឃ. មុខវិជ្ជា' }
        ],
        answer: '1-ខ, 2-ក, 3-ឃ, 4-គ'
      },

      // Information Technology (IT)
      {
        id: 'q_i1', subjectId: 'subj_it', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'Computer Hardware', text: 'តើអ្វីជាខួរក្បាល (Brain) សំខាន់បំផុតនៃកុំព្យូទ័រ?',
        options: ['RAM', 'CPU', 'Hard Disk', 'Monitor'], answer: 1,
        explanation: 'CPU (Central Processing Unit) ជាផ្នែកដំណើរការគណនា និងបញ្ជាចម្បង។'
      },
      {
        id: 'q_i2', subjectId: 'subj_it', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'Office Skills', text: 'ផ្លូវកាត់ (Shortcut) ដើម្បីរក្សាទុកឯកសារ (Save) នៅលើ Windows គឺ៖',
        options: ['Ctrl + C', 'Ctrl + P', 'Ctrl + S', 'Ctrl + Z'], answer: 2,
        explanation: 'Ctrl + S = Save, Ctrl + P = Print'
      },
      {
        id: 'q_i3', subjectId: 'subj_it', type: 'mcq', difficulty: 'medium', points: 5,
        topic: 'Microsoft Excel', text: 'រូបមន្ត Excel ណាមួយប្រើសម្រាប់គណនាតម្លៃមធ្យមភាគនៃពិន្ទុពី B2 ដល់ B10?',
        options: ['=SUM(B2:B10)', '=AVERAGE(B2:B10)', '=COUNT(B2:B10)', '=MAX(B2:B10)'], answer: 1,
        explanation: 'AVERAGE() ប្រើសម្រាប់គណនាមធ្យមភាគ។'
      },
      {
        id: 'q_i4', subjectId: 'subj_it', type: 'tf', difficulty: 'easy', points: 5,
        topic: 'File Format', text: 'ឯកសារប្រភេទ PDF ជួយរក្សាទម្រង់ទំព័រ A4 និងពុម្ពអក្សរឱ្យនៅដដែលពេលផ្ញើទៅម៉ាស៊ីនផ្សេង។', answer: true,
        explanation: 'ត្រូវ PDF ត្រូវបានរចនាឡើងដើម្បីរក្សាទម្រង់បោះពុម្ពឱ្យបានត្រឹមត្រូវ។'
      },
      {
        id: 'q_i5', subjectId: 'subj_it', type: 'short', difficulty: 'medium', points: 10,
        topic: 'Networking', text: 'ចូរបញ្ជាក់ភាពខុសគ្នារវាង LAN និង WAN ដោយសង្ខេប។',
        lines: 3, answer: 'LAN ជាបណ្តាញក្នុងតំបន់តូច (ដូចជាក្នុងសាលា ឬការិយាល័យ)។ WAN ជាបណ្តាញធំគ្របដណ្តប់តំបន់ឆ្ងាយ (ដូចជាអ៊ីនធឺណិត)។'
      },

      // General Electricity (VET)
      {
        id: 'q_el1', subjectId: 'subj_elec', type: 'mcq', difficulty: 'easy', points: 5,
        topic: 'សុវត្ថិភាពអគ្គិសនី', text: 'តើឧបករណ៍ណាមួយប្រើសម្រាប់ការពារសៀគ្វីកាត់ផ្តាច់ដោយស្វ័យប្រវត្តិពេលលើសចរន្ត ឬឆ្លងភ្លើង?',
        options: ['កុងតាក់ធម្មតា', 'ឌីហ្សង់ទ័រ (Circuit Breaker)', 'អំពូលភ្លើង', 'ព្រីភ្លើង'], answer: 1,
        explanation: 'Circuit Breaker ការពារពីការឆ្លងចរន្ត និងលើសបន្ទុក។'
      },
      {
        id: 'q_el2', subjectId: 'subj_elec', type: 'mcq', difficulty: 'medium', points: 5,
        topic: 'ខ្សែភ្លើងស្តង់ដារ', text: 'នៅក្នុងស្តង់ដារខ្សែអគ្គិសនី តើពណ៌ខ្សែ «លឿងលាយបៃតង» (Yellow/Green) ប្រើសម្រាប់អ្វី?',
        options: ['ខ្សែភ្លើង (Line/Live)', 'ខ្សែណឺត (Neutral)', 'ខ្សែដី (Earth/Ground)', 'ខ្សែបញ្ជា'], answer: 2,
        explanation: 'ខ្សែលឿង-បៃតង ជាខ្សែដីសុវត្ថិភាព។'
      },
      {
        id: 'q_el3', subjectId: 'subj_elec', type: 'short', difficulty: 'medium', points: 15,
        topic: 'គណនាថាមពល', text: 'អំពូល LED ទំហំ 20W បើកប្រើប្រាស់ 5 ម៉ោងក្នុងមួយថ្ងៃ។ ចូរគណនាថាមពលអគ្គិសនីដែលប្រើប្រាស់ក្នុងរយៈពេល 30 ថ្ងៃ គិតជា kWh។',
        lines: 4, answer: 'P = 20W = 0.02 kW\nE = 0.02 × 5 × 30 = 3 kWh'
      }
    ];

    const papers = [
      {
        id: 'paper_it_dec',
        code: 'TQC-IT-2026-12',
        title: 'វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា បច្ចេកវិទ្យាព័ត៌មាន',
        subjectId: 'subj_it',
        session: 'ប្រឡងប្រចាំខែ',
        month: 'ធ្នូ',
        academicYear: '2026-2027',
        examDate: '2026-12-28',
        lunarDate: 'ថ្ងៃចន្ទ ៤រោច ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០',
        duration: 60,
        gradeLevel: 'ថ្នាក់ទី១០',
        shift: 'ព្រឹក',
        version: 'កំណែ A',
        status: 'ready',
        instructions: 'បេក្ខជនត្រូវសរសេរចម្លើយឱ្យបានច្បាស់លាស់។ ហាមប្រើទូរសព្ទដៃ ឬឯកសារជំនួយក្នុងពេលប្រឡង។',
        showCandidateBox: true,
        showSignatures: true,
        showLogo: true,
        useKhmerNumbers: true,
        sections: [
          {
            id: 'sec_it_1',
            title: 'ផ្នែកទី១៖ សំណួរពហុជ្រើសរើស និងត្រូវ/ខុស',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_i1'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_i2'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_i3'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_i4')))
            ]
          },
          {
            id: 'sec_it_2',
            title: 'ផ្នែកទី២៖ សំណួរសរសេរ',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_i5')))
            ]
          }
        ],
        createdBy: 'admin',
        approvedBy: 'admin',
        approvedAt: '2026-12-28T08:30:00Z',
        createdAt: '2026-12-20T09:00:00Z',
        updatedAt: '2026-12-28T08:30:00Z'
      },
      {
        id: 'paper_math_dec',
        code: 'TQC-MATH-2026-12',
        title: 'វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា គណិតវិទ្យា',
        subjectId: 'subj_math',
        session: 'ប្រឡងប្រចាំខែ',
        month: 'ធ្នូ',
        academicYear: '2026-2027',
        examDate: '2026-12-29',
        lunarDate: 'ថ្ងៃអង្គារ ៥រោច ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០',
        duration: 60,
        gradeLevel: 'ថ្នាក់ទី១២',
        shift: 'ព្រឹក',
        version: 'កំណែ A',
        status: 'ready',
        instructions: 'បង្ហាញជំហានគណនាឱ្យបានត្រឹមត្រូវសម្រាប់លំហាត់សរសេរ។ អាចប្រើម៉ាស៊ីនគិតលេខធម្មតាបាន។',
        showCandidateBox: true,
        showSignatures: true,
        showLogo: true,
        useKhmerNumbers: true,
        sections: [
          {
            id: 'sec_m_1',
            title: 'ផ្នែកទី១៖ សំណួរជ្រើសរើស និងត្រូវ/ខុស',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_m1'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_m2'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_m3'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_m4')))
            ]
          },
          {
            id: 'sec_m_2',
            title: 'ផ្នែកទី២៖ លំហាត់ និងបញ្ហា',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_m5'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_m6')))
            ]
          }
        ],
        createdBy: 'admin',
        approvedBy: 'admin',
        approvedAt: '2026-12-27T14:20:00Z',
        createdAt: '2026-12-21T10:00:00Z',
        updatedAt: '2026-12-27T14:20:00Z'
      },
      {
        id: 'paper_eng_dec',
        code: 'TQC-ENG-2026-12',
        title: 'វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា ភាសាអង់គ្លេស',
        subjectId: 'subj_eng',
        session: 'ប្រឡងតេស្តពាក់កណ្តាលឆមាស',
        month: 'ធ្នូ',
        academicYear: '2026-2027',
        examDate: '2026-12-30',
        lunarDate: '',
        duration: 45,
        gradeLevel: 'ថ្នាក់ទី១០',
        shift: 'រសៀល',
        version: 'កំណែ A',
        status: 'review',
        instructions: 'Read each question carefully before answering. Use blue or black pen only.',
        showCandidateBox: true,
        showSignatures: true,
        showLogo: true,
        useKhmerNumbers: false,
        sections: [
          {
            id: 'sec_e_1',
            title: 'Part I: Grammar, Vocabulary & Matching',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_e1'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_e2'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_e3'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_e4')))
            ]
          }
        ],
        createdBy: 'admin',
        createdAt: '2026-12-22T08:00:00Z',
        updatedAt: '2026-12-26T16:10:00Z'
      },
      {
        id: 'paper_elec_dec',
        code: 'TQC-ELEC-2026-12',
        title: 'វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា អគ្គិសនីទូទៅ',
        subjectId: 'subj_elec',
        session: 'ប្រឡងចុងឆ្នាំសិក្សា',
        month: 'ធ្នូ',
        academicYear: '2026-2027',
        examDate: '2026-12-31',
        lunarDate: '',
        duration: 90,
        gradeLevel: 'ថ្នាក់ទី១១',
        shift: 'ព្រឹក',
        version: 'កំណែ A',
        status: 'draft',
        instructions: 'គោរពវិធានសុវត្ថិភាព និងបញ្ជាក់ខ្នាតឱ្យបានច្បាស់លាស់ក្នុងចម្លើយនីមួយៗ។',
        showCandidateBox: true,
        showSignatures: true,
        showLogo: true,
        useKhmerNumbers: true,
        sections: [
          {
            id: 'sec_el_1',
            title: 'ផ្នែកទី១៖ ចំណេះដឹងទូទៅ និងសុវត្ថិភាព',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_el1'))),
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_el2')))
            ]
          },
          {
            id: 'sec_el_2',
            title: 'ផ្នែកទី២៖ លំហាត់គណនា',
            questions: [
              JSON.parse(JSON.stringify(questionBank.find((q) => q.id === 'q_el3')))
            ]
          }
        ],
        createdBy: 'admin',
        createdAt: '2026-12-23T11:00:00Z',
        updatedAt: '2026-12-25T15:00:00Z'
      }
    ];

    const settings = {
      orgLine1: 'ក្រសួងអប់រំ យុវជន និងកីឡា',
      orgLine2: 'វិទ្យាល័យ ប៊ុនរ៉ានី ហ៊ុនសែន ចន្ទ្រា',
      orgRef: 'លេខ៖............../ ២៦ វិ.ចទ្រ',
      headerStyle: 'moeys_exam', // 'moeys_exam' | 'moeys_boxed' | 'admin_official'
      examCenter: '',
      showDayInSession: true,
      headerStyleMigrated: true,
      showMotto: true,
      logoDataUrl: '',
      marginPreset: 'admin_standard',
      margins: { top: 20, right: 20, bottom: 20, left: 25 },
      orientation: 'portrait',
      paperFont: '"Battambang", "Khmer OS Battambang", "Kantumruy Pro", serif',
      paperFontSize: 11,
      useKhmerNumbers: true,
      sigLeft: 'អ្នករៀបចំវិញ្ញាសា',
      sigCenter: 'ប្រធានក្រុមបច្ចេកទេស',
      sigRight: 'បានឃើញ និងឯកភាព\nប្រធានមណ្ឌល',
      theme: 'light'
    };

    const users = [
      {
        username: 'admin',
        displayName: 'អ្នកគ្រប់គ្រង (Admin)',
        role: 'admin',
        passwordHash: VERIFIED_ADMIN_HASH
      }
    ];

    const logs = [
      {
        id: 'log_init',
        time: new Date().toISOString(),
        user: 'system',
        action: 'បានចាប់ផ្តើមប្រព័ន្ធ TQC ជាមួយទិន្នន័យគំរូ'
      }
    ];

    return { subjects, questionBank, papers, settings, users, logs };
  }

  /* ---------- Export Helpers ---------- */
  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  }

  function exportCsv(rows, filename) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
    downloadBlob(csv, filename, 'text/csv;charset=utf-8;');
  }

  function exportWordDoc(innerHtml, title, margins) {
    const m = margins || { top: 20, right: 20, bottom: 20, left: 25 };
    const docHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          @page WordSection1 {
            size: 210mm 297mm;
            margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
          }
          div.WordSection1 { page: WordSection1; }
          body { font-family: "Khmer OS Battambang", "Battambang", "Kantumruy Pro", serif; font-size: 11pt; line-height: 1.65; color: #000; }
          table { border-collapse: collapse; width: 100%; }
          .exam-motto-top { text-align: center; margin-bottom: 10px; }
          .exam-motto-line1, .exam-motto-line2, .exam-org-line1, .exam-org-line2, .exam-main-title { font-family: "Khmer OS Muol Light", "Moul", serif; }
          .exam-title-block { text-align: center; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 6px 0; margin: 10px 0; }
          .candidate-box td, .exam-matching-table td, .exam-matching-table th, .as-table td, .as-table th { border: 1px solid #333; padding: 5px 8px; }
          .exam-matching-table td { text-align: left; vertical-align: middle; }
          .exam-matching-table th { background: #f3f4f6; text-align: center; vertical-align: middle; }
          .exam-matching-table td:last-child { text-align: center; vertical-align: middle; }
          .exam-section-header { border-bottom: 1px solid #555; font-weight: bold; margin: 12px 0 8px; }
          .exam-question { margin-bottom: 10px; }
          .exam-line { border-bottom: 1px dotted #666; height: 22px; }
          .exam-answer-box { background: #ecfdf5; border-left: 3px solid #059669; padding: 5px 8px; margin-top: 4px; }
          .exam-end-mark { text-align: center; font-weight: bold; margin: 16px 0; }
          .exam-signatures { width: 100%; margin-top: 18px; }
          .exam-org-logo { max-width: 56px; max-height: 56px; }
          .mbx-frame { border: 2px solid #000; padding: 6px 10px; margin-bottom: 6px; }
          .mbx-ministry, .mbx-moul-label { font-family: "Khmer OS Muol Light", "Moul", serif; }
          .mbx-secret-box { border: 1px solid #000; padding: 3px 7px; }
          .mbx-score-oval { border: 1px solid #000; border-radius: 50%; text-align: center; padding: 6px 10px; }
          .mbx-cut-line { border-bottom: 1px solid #000; margin: 6px 0; }
          .mbx-footnote { text-align: center; font-size: 9pt; margin-top: 5px; }
        </style>
      </head>
      <body><div class="WordSection1">${innerHtml}</div></body>
      </html>`;
    downloadBlob(docHtml, `${title.replace(/[\\/:*?"<>|]/g, '_')}.doc`, 'application/msword;charset=utf-8;');
  }

  global.TQCData = {
    sha256,
    KHMER_DIGITS,
    KHMER_MONTHS,
    KHMER_DAYS,
    KHMER_OPTION_LABELS,
    LATIN_OPTION_LABELS,
    GRADE_LEVELS,
    EXAM_SESSIONS,
    QUESTION_TYPES,
    DIFFICULTIES,
    PAPER_STATUSES,
    MARGIN_PRESETS,
    KBACH_DIVIDER_SVG,
    VERIFIED_ADMIN_HASH,
    toKhmerNum,
    formatKhmerDate,
    getMonthFromIso,
    uid,
    escapeHtml,
    icon,
    createSeedData,
    downloadBlob,
    exportCsv,
    exportWordDoc
  };
})(window);
