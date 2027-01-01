/* ==========================================================================
   TQC - Test Question Collection Management System
   Main Application Logic (Vanilla JS ES6+, Offline-ready, file:// safe)
   ========================================================================== */

(function () {
  'use strict';

  const D = window.TQCData;
  const STORAGE_KEY = 'tqc_system_db_v1';
  const SESSION_KEY = 'tqc_system_session_v1';

  /* ---------- Application State ---------- */
  let isApplyingRemote = false;
  let db = loadDB();
  let session = loadSession();
  let state = {
    view: 'dashboard',
    editingPaperId: null,
    printPaperId: null,
    printMode: 'exam', // 'exam' | 'key' | 'sheet'
    printShowGuides: true,
    printOptionCols: 2,
    settingsTab: 'org',
    papersViewMode: 'grid', // 'grid' | 'table'
    filters: {
      papers: { q: '', subjectId: '', session: '', month: '', status: '' },
      bank: { q: '', subjectId: '', type: '', difficulty: '' }
    },
    batchSelected: new Set()
  };

  /* ---------- Storage Helpers ---------- */
  function loadDB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.subjects) && Array.isArray(parsed.papers)) {
          // Ensure required sections exist
          const seed = D.createSeedData();
          parsed.settings = Object.assign({}, seed.settings, parsed.settings || {});
          parsed.settings.margins = Object.assign({}, seed.settings.margins, parsed.settings.margins || {});
          // One-time migration: update old default institution & signature labels without touching user data
          let migrated = false;
          if (parsed.settings.orgLine1 === 'ក្រសួងការងារ និងបណ្តុះបណ្តាលវិជ្ជាជីវៈ') {
            parsed.settings.orgLine1 = seed.settings.orgLine1;
            migrated = true;
          }
          if (parsed.settings.orgLine2 === 'មជ្ឈមណ្ឌលបណ្តុះបណ្តាលវិជ្ជាជីវៈ និងអប់រំ') {
            parsed.settings.orgLine2 = seed.settings.orgLine2;
            migrated = true;
          }
          if (parsed.settings.orgRef === 'លេខ៖ ......... / ២៦ វិ.ត') {
            parsed.settings.orgRef = seed.settings.orgRef;
            migrated = true;
          }
          if (parsed.settings.sigCenter === 'ប្រធានដេប៉ាតឺម៉ង់') {
            parsed.settings.sigCenter = seed.settings.sigCenter;
            migrated = true;
          }
          if (parsed.settings.sigRight === 'បានឃើញ និងឯកភាព\nនាយកមជ្ឈមណ្ឌល') {
            parsed.settings.sigRight = seed.settings.sigRight;
            migrated = true;
          }
          if (!parsed.settings.headerStyleMigrated) {
            parsed.settings.headerStyle = 'moeys_exam';
            parsed.settings.headerStyleMigrated = true;
            migrated = true;
          }
          if (!parsed.settings.gradeLevelsMigrated) {
            const levelMap = {
              'ថ្នាក់ទី១២ / មូលដ្ឋាន': 'ថ្នាក់ទី១២',
              'គ្រប់កម្រិត': 'ថ្នាក់ទី១១',
              'ថ្នាក់ទី១២ / បច្ចេកទេស': 'ថ្នាក់ទី១២',
              'កម្រិតមធ្យម': 'ថ្នាក់ទី១០',
              'ជំនាញ VET': 'ថ្នាក់ទី១០',
              'ឆ្នាំទី១ - វេនព្រឹក': 'ថ្នាក់ទី១០',
              'ថ្នាក់ទី១២ «ក»': 'ថ្នាក់ទី១២',
              'កម្រិតមធ្យម (Pre-Intermediate)': 'ថ្នាក់ទី១០',
              'ជំនាញបច្ចេកទេសអគ្គិសនី': 'ថ្នាក់ទី១១'
            };
            (parsed.subjects || []).forEach((s) => {
              if (s.level && levelMap[s.level]) { s.level = levelMap[s.level]; migrated = true; }
            });
            (parsed.papers || []).forEach((p) => {
              if (p.gradeLevel && levelMap[p.gradeLevel]) { p.gradeLevel = levelMap[p.gradeLevel]; migrated = true; }
            });
            parsed.settings.gradeLevelsMigrated = true;
            migrated = true;
          }
          if (!Array.isArray(parsed.users) || !parsed.users.length) parsed.users = seed.users;
          if (!Array.isArray(parsed.logs)) parsed.logs = [];
          if (!Array.isArray(parsed.questionBank)) parsed.questionBank = [];
          // Backfill ownership & approval metadata for legacy papers/questions
          (parsed.papers || []).forEach((p) => {
            if (!p.createdBy) { p.createdBy = 'admin'; migrated = true; }
            if (p.session === 'ប្រឡងបញ្ចប់វគ្គ') { p.session = 'ប្រឡងចុងឆ្នាំសិក្សា'; migrated = true; }
            if ((p.status === 'ready' || p.status === 'archived') && !p.approvedBy) {
              p.approvedBy = 'admin';
              p.approvedAt = p.approvedAt || p.updatedAt || new Date().toISOString();
              migrated = true;
            }
          });
          (parsed.questionBank || []).forEach((q) => {
            if (!q.createdBy) { q.createdBy = 'admin'; migrated = true; }
          });
          if (migrateMatchingPhrase(parsed)) migrated = true;
          if (migrated) saveDB(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Could not read localStorage, using seed data:', e);
    }
    const seed = D.createSeedData();
    saveDB(seed);
    return seed;
  }

  function saveDB(target = db, opts = {}) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(target));
    } catch (e) {
      showToast('ទំហំផ្ទុកក្នុង Browser ពេញ! សូមបម្រុងទុក JSON ឬកាត់បន្ថយរូបភាព។', 'error');
    }
    if (!isApplyingRemote && window.TQCFirebase) {
      window.TQCFirebase.schedulePush(target, Boolean(opts.immediate));
    }
  }

  function migrateMatchingPhrase(parsed) {
    let changed = false;
    const fix = (val) => {
      if (typeof val !== 'string') return val;
      const next = val.replace(/(ក[\s\u200b]*)ជា[\u200b]*មួយ([\s\u200b]*ខ)/g, '$1និង$2');
      if (next !== val) changed = true;
      return next;
    };
    (parsed.papers || []).forEach((p) => {
      p.instructions = fix(p.instructions);
      (p.sections || []).forEach((sec) => {
        sec.title = fix(sec.title);
        (sec.questions || []).forEach((q) => {
          q.text = fix(q.text);
        });
      });
    });
    (parsed.questionBank || []).forEach((q) => {
      q.text = fix(q.text);
    });
    return changed;
  }

  function applyMigrations(parsed) {
    const seed = D.createSeedData();
    let migrated = false;
    parsed.settings = Object.assign({}, seed.settings, parsed.settings || {});
    parsed.settings.margins = Object.assign({}, seed.settings.margins, parsed.settings.margins || {});
    if (parsed.settings.orgLine1 === 'ក្រសួងការងារ និងបណ្តុះបណ្តាលវិជ្ជាជីវៈ') {
      parsed.settings.orgLine1 = seed.settings.orgLine1;
      migrated = true;
    }
    if (parsed.settings.orgLine2 === 'មជ្ឈមណ្ឌលបណ្តុះបណ្តាលវិជ្ជាជីវៈ និងអប់រំ') {
      parsed.settings.orgLine2 = seed.settings.orgLine2;
      migrated = true;
    }
    if (parsed.settings.orgRef === 'លេខ៖ ......... / ២៦ វិ.ត') {
      parsed.settings.orgRef = seed.settings.orgRef;
      migrated = true;
    }
    if (parsed.settings.sigCenter === 'ប្រធានដេប៉ាតឺម៉ង់') {
      parsed.settings.sigCenter = seed.settings.sigCenter;
      migrated = true;
    }
    if (parsed.settings.sigRight === 'បានឃើញ និងឯកភាព\nនាយកមជ្ឈមណ្ឌល') {
      parsed.settings.sigRight = seed.settings.sigRight;
      migrated = true;
    }
    if (!parsed.settings.headerStyleMigrated) {
      parsed.settings.headerStyle = 'moeys_exam';
      parsed.settings.headerStyleMigrated = true;
      migrated = true;
    }
    if (!parsed.settings.gradeLevelsMigrated) {
      const levelMap = {
        'ថ្នាក់ទី១២ / មូលដ្ឋាន': 'ថ្នាក់ទី១២',
        'គ្រប់កម្រិត': 'ថ្នាក់ទី១១',
        'ថ្នាក់ទី១២ / បច្ចេកទេស': 'ថ្នាក់ទី១២',
        'កម្រិតមធ្យម': 'ថ្នាក់ទី១០',
        'ជំនាញ VET': 'ថ្នាក់ទី១០',
        'ឆ្នាំទី១ - វេនព្រឹក': 'ថ្នាក់ទី១០',
        'ថ្នាក់ទី១២ «ក»': 'ថ្នាក់ទី១២',
        'កម្រិតមធ្យម (Pre-Intermediate)': 'ថ្នាក់ទី១០',
        'ជំនាញបច្ចេកទេសអគ្គិសនី': 'ថ្នាក់ទី១១'
      };
      (parsed.subjects || []).forEach((s) => {
        if (s.level && levelMap[s.level]) { s.level = levelMap[s.level]; migrated = true; }
      });
      (parsed.papers || []).forEach((p) => {
        if (p.gradeLevel && levelMap[p.gradeLevel]) { p.gradeLevel = levelMap[p.gradeLevel]; migrated = true; }
      });
      parsed.settings.gradeLevelsMigrated = true;
      migrated = true;
    }
    if (!Array.isArray(parsed.users) || !parsed.users.length) {
      parsed.users = seed.users;
      migrated = true;
    }
    if (!Array.isArray(parsed.logs)) parsed.logs = [];
    if (!Array.isArray(parsed.questionBank)) parsed.questionBank = [];
    (parsed.papers || []).forEach((p) => {
      if (!p.createdBy) { p.createdBy = 'admin'; migrated = true; }
      if (p.session === 'ប្រឡងបញ្ចប់វគ្គ') { p.session = 'ប្រឡងចុងឆ្នាំសិក្សា'; migrated = true; }
      if ((p.status === 'ready' || p.status === 'archived') && !p.approvedBy) {
        p.approvedBy = 'admin';
        p.approvedAt = p.approvedAt || p.updatedAt || new Date().toISOString();
        migrated = true;
      }
    });
    (parsed.questionBank || []).forEach((q) => {
      if (!q.createdBy) { q.createdBy = 'admin'; migrated = true; }
    });
    if (migrateMatchingPhrase(parsed)) migrated = true;
    return migrated;
  }

  function updateSyncPill(st, info = {}) {
    const pill = document.getElementById('sync-status-pill');
    const txt = pill ? pill.querySelector('.sync-text') : null;
    const labels = {
      connecting: 'កំពុងភ្ជាប់ Cloud...',
      syncing: 'កំពុងធ្វើសមកាលកម្ម...',
      connected: 'បានភ្ជាប់ Cloud',
      offline: 'Offline (ក្នុងម៉ាស៊ីន)',
      permission_denied: 'សូមបើក Firebase Rules',
      error: 'មានបញ្ហាភ្ជាប់ Cloud'
    };
    if (pill) {
      pill.className = `sync-pill ${st}`;
      pill.title = info.lastError || (info.lastSyncedAt ? `ធ្វើសមកាលកម្មចុងក្រោយ៖ ${new Date(info.lastSyncedAt).toLocaleString('km-KH')}` : labels[st] || st);
    }
    if (txt) txt.textContent = labels[st] || st;

    const cardStatus = document.getElementById('fb-sync-status-label');
    if (cardStatus) {
      cardStatus.textContent = labels[st] || st;
      cardStatus.className = `badge ${st === 'connected' ? 'badge-success' : st === 'syncing' || st === 'connecting' ? 'badge-warning' : 'badge-danger'}`;
    }
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
  }

  function saveSession(sess, remember = true) {
    session = sess;
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      if (sess) {
        (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(sess));
      }
    } catch (e) {}
  }

  function logActivity(action) {
    const user = session ? session.username : 'system';
    db.logs.unshift({
      id: D.uid('log'),
      time: new Date().toISOString(),
      user,
      action
    });
    if (db.logs.length > 150) db.logs.length = 150;
    saveDB();
  }

  function isAdmin() {
    return session && (session.role === 'admin' || session.role === 'editor');
  }

  function isSuperAdmin() {
    return session && session.role === 'admin';
  }

  function isRegularUser() {
    return session && session.role === 'editor';
  }

  function isPaperApproved(paper) {
    return Boolean(paper && (paper.status === 'ready' || paper.status === 'archived' || paper.approvedBy));
  }

  function canEditPaper(paper) {
    if (!paper || !session) return false;
    if (isSuperAdmin()) return true;
    if (!isRegularUser()) return false;
    const owner = paper.createdBy || 'admin';
    return owner === session.username && !isPaperApproved(paper);
  }

  function canDeletePaper(paper) {
    return canEditPaper(paper);
  }

  function canEditQuestion(q) {
    if (!q || !session) return false;
    if (isSuperAdmin()) return true;
    if (!isRegularUser()) return false;
    return (q.createdBy || 'admin') === session.username;
  }

  function getUserDisplayName(username) {
    if (!username) return 'admin';
    const found = (db.users || []).find((u) => u.username === username);
    return found ? `${found.displayName || found.username}` : username;
  }

  function getPaperEditBlockReason(paper) {
    if (!session || session.role === 'guest') return 'អ្នកមើលទូទៅមិនមានសិទ្ធិកែប្រែ ឬលុបវិញ្ញាសាទេ!';
    if (isSuperAdmin()) return '';
    const owner = paper.createdBy || 'admin';
    if (owner !== session.username) {
      return `អ្នកមិនមានសិទ្ធិកែប្រែ ឬលុបវិញ្ញាសារបស់អ្នកប្រើ «${getUserDisplayName(owner)}» ទេ!`;
    }
    if (isPaperApproved(paper)) {
      return 'វិញ្ញាសានេះត្រូវបាន Admin អនុម័ត (Approved) រួចហើយ — អ្នកមិនអាចកែប្រែ ឬលុបបានទៀតទេ!';
    }
    return '';
  }

  function approvePaper(paperId) {
    if (!isSuperAdmin()) {
      showToast('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិអនុម័តវិញ្ញាសា!', 'warning');
      return;
    }
    const p = getPaper(paperId);
    if (!p) return;
    p.status = 'ready';
    p.approvedBy = session.username;
    p.approvedAt = new Date().toISOString();
    p.updatedAt = p.approvedAt;
    saveDB();
    logActivity(`Admin បានអនុម័ត (Approved) វិញ្ញាសា៖ ${p.title}`);
    showToast(`បានអនុម័តវិញ្ញាសា «${p.title}» — ឥឡូវ User មិនអាចកែ/លុបបានទេ!`, 'success');
    renderCurrentView();
  }

  function unapprovePaper(paperId) {
    if (!isSuperAdmin()) {
      showToast('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិដកការអនុម័ត!', 'warning');
      return;
    }
    const p = getPaper(paperId);
    if (!p) return;
    confirmAction('ដកការអនុម័តវិញ្ញាសា', `តើអ្នកចង់ដកការអនុម័តពី «${p.title}» ដើម្បីឱ្យម្ចាស់វិញ្ញាសាអាចកែប្រែឡើងវិញបានមែនទេ?`, () => {
      p.status = 'review';
      delete p.approvedBy;
      delete p.approvedAt;
      p.updatedAt = new Date().toISOString();
      saveDB();
      logActivity(`Admin បានដកការអនុម័តវិញ្ញាសា៖ ${p.title}`);
      showToast('បានដកការអនុម័ត — វិញ្ញាសាអាចកែប្រែឡើងវិញបាន!', 'success');
      renderCurrentView();
    }, false);
  }

  /* ---------- Utilities ---------- */
  function getSubject(id) {
    return db.subjects.find((s) => s.id === id) || null;
  }

  function getPaper(id) {
    return db.papers.find((p) => p.id === id) || null;
  }

  function getPaperStats(paper) {
    let totalQuestions = 0;
    let totalPoints = 0;
    (paper.sections || []).forEach((sec) => {
      (sec.questions || []).forEach((q) => {
        totalQuestions += 1;
        totalPoints += Number(q.points) || 0;
      });
    });
    return { totalQuestions, totalPoints };
  }

  const renderMath = (str) => (window.TQCMath ? window.TQCMath.renderRichMath(str) : D.escapeHtml(str));

  function detectMathTab(subjectId) {
    const subj = getSubject(subjectId);
    const hay = subj ? `${subj.name} ${subj.nameEn || ''} ${subj.code || ''}`.toLowerCase() : '';
    if (hay.includes('គីមី') || hay.includes('chem')) return 'chemistry';
    if (hay.includes('រូប') || hay.includes('phys') || hay.includes('elec') || hay.includes('អគ្គិសនី')) return 'physics';
    return 'math';
  }

  function hydrateIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      const name = el.getAttribute('data-icon');
      if (name && !el.innerHTML.trim()) {
        el.innerHTML = D.icon(name);
      }
    });
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const iconName = type === 'success' ? 'check' : type === 'error' ? 'x' : 'sparkles';
    el.innerHTML = `<span style="display:inline-flex">${D.icon(iconName)}</span><span>${D.escapeHtml(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(18px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  /* ---------- Modal Helper ---------- */
  let modalCleanup = null;
  function openModal({ title, bodyHtml, footerHtml = '', size = '', onOpen = null }) {
    const root = document.getElementById('modal-root');
    const dialog = document.getElementById('modal-dialog');
    dialog.className = 'modal-dialog' + (size ? ` modal-${size}` : '');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-footer').innerHTML = footerHtml;
    root.classList.remove('hidden');
    hydrateIcons(dialog);
    if (typeof onOpen === 'function') onOpen(dialog);
    modalCleanup = null;
  }

  function closeModal() {
    document.getElementById('modal-root').classList.add('hidden');
    if (typeof modalCleanup === 'function') modalCleanup();
    modalCleanup = null;
  }

  function confirmAction(title, message, onConfirm, danger = true) {
    openModal({
      title,
      size: 'sm',
      bodyHtml: `<p class="m-0" style="line-height:1.7">${D.escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="confirm-cancel-btn">បោះបង់</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">យល់ព្រម</button>
      `,
      onOpen: () => {
        document.getElementById('confirm-cancel-btn').onclick = closeModal;
        document.getElementById('confirm-ok-btn').onclick = () => {
          closeModal();
          onConfirm();
        };
      }
    });
  }

  /* ---------- Theme & Dynamic @page Print Styles ---------- */
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    db.settings.theme = t;
    const iconHtml = D.icon(t === 'dark' ? 'sun' : 'moon');
    ['sidebar-theme-btn', 'topbar-theme-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        const ic = btn.querySelector('[data-icon]');
        if (ic) ic.innerHTML = iconHtml;
      }
    });
  }

  function toggleTheme() {
    applyTheme(db.settings.theme === 'dark' ? 'light' : 'dark');
    saveDB();
  }

  function applyDynamicPageStyle() {
    const m = db.settings.margins || { top: 20, right: 20, bottom: 20, left: 25 };
    const orient = db.settings.orientation === 'landscape' ? 'landscape' : 'portrait';
    const el = document.getElementById('dynamic-page-style');
    if (el) {
      el.textContent = `
        @page {
          size: A4 ${orient};
          margin: ${Number(m.top) || 20}mm ${Number(m.right) || 20}mm ${Number(m.bottom) || 20}mm ${Number(m.left) || 25}mm;
        }
      `;
    }
  }

  /* ---------- Image Compression Helper ---------- */
  function readAndResizeImage(file, maxWidth = 800, maxHeight = 600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          resolve(canvas.toDataURL(mime, quality));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /* ---------- Authentication UI ---------- */
  function updateAuthVisibility() {
    const loginScreen = document.getElementById('login-screen');
    const appShell = document.getElementById('app-shell');
    const instLabel = document.getElementById('login-institution-label');
    if (instLabel) instLabel.textContent = db.settings.orgLine2 || db.settings.orgLine1;

    if (!session) {
      loginScreen.classList.remove('hidden');
      appShell.classList.add('hidden');
      return;
    }

    loginScreen.classList.add('hidden');
    appShell.classList.remove('hidden');

    document.getElementById('user-display-name').textContent = session.displayName || session.username;
    document.getElementById('user-avatar').textContent = (session.username || 'U').charAt(0).toUpperCase();
    const roleMap = {
      admin: 'អ្នកគ្រប់គ្រងប្រព័ន្ធ (Admin)',
      editor: 'អ្នកប្រើប្រាស់ធម្មតា (User)',
      guest: 'អ្នកមើលទូទៅ (Read-only)'
    };
    document.getElementById('user-role-label').textContent = roleMap[session.role] || 'អ្នកប្រើប្រាស់';

    const pill = document.getElementById('topbar-role-pill');
    pill.textContent = session.role === 'admin' ? 'Admin' : session.role === 'editor' ? 'User' : 'អ្នកមើលទូទៅ';
    pill.className = 'role-pill' + (session.role === 'guest' ? ' guest' : '');

    document.querySelectorAll('.admin-only').forEach((el) => {
      el.classList.toggle('hidden', !isAdmin());
    });
    document.querySelectorAll('.super-admin-only').forEach((el) => {
      el.classList.toggle('hidden', !isSuperAdmin());
    });
    document.querySelectorAll('.guest-only').forEach((el) => {
      el.classList.toggle('hidden', isAdmin());
    });
    const stLabel = document.getElementById('nav-settings-label');
    if (stLabel) {
      stLabel.textContent = isSuperAdmin() ? 'ការកំណត់ និងបម្រុងទុក' : 'គណនី & ពាក្យសម្ងាត់';
    }
  }

  function updateNavBadges() {
    document.getElementById('nav-papers-count').textContent = db.papers.length;
    document.getElementById('nav-bank-count').textContent = db.questionBank.length;
    document.getElementById('nav-subjects-count').textContent = db.subjects.length;
  }

  function navigate(view, opts = {}) {
    if (!isAdmin() && ['builder', 'batch', 'settings'].includes(view)) {
      showToast('មុខងារនេះសម្រាប់តែអ្នកប្រើប្រាស់ដែលបានចូលគណនីប៉ុណ្ណោះ!', 'warning');
      return;
    }
    if (view === 'batch' && !isSuperAdmin()) {
      showToast('មុខងារកែប្រែកាលបរិច្ឆេទរួមសម្រាប់តែ Admin ប៉ុណ្ណោះ!', 'warning');
      return;
    }
    if (view === 'builder' && opts.paperId) {
      const targetPaper = getPaper(opts.paperId);
      if (targetPaper && !canEditPaper(targetPaper)) {
        showToast(getPaperEditBlockReason(targetPaper), 'warning');
        return;
      }
    }
    if (view === 'settings' && !isSuperAdmin()) {
      state.settingsTab = 'security';
    }
    state.view = view;
    if (opts.paperId) {
      if (view === 'builder') state.editingPaperId = opts.paperId;
      if (view === 'print') state.printPaperId = opts.paperId;
    }
    // Close mobile drawer
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('show');

    // Sync active nav buttons
    document.querySelectorAll('.nav-item, .bottom-nav-item').forEach((btn) => {
      const target = btn.getAttribute('data-view');
      const isActive = target === view || (view === 'builder' && target === 'papers');
      btn.classList.toggle('active', isActive);
    });

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setTopbar(title, subtitle) {
    document.getElementById('topbar-title').textContent = title;
    document.getElementById('topbar-subtitle').textContent = subtitle;
  }

  function renderCurrentView() {
    updateNavBadges();
    applyDynamicPageStyle();
    const container = document.getElementById('main-content');
    switch (state.view) {
      case 'dashboard': renderDashboard(container); break;
      case 'papers': renderPapers(container); break;
      case 'builder': renderBuilder(container); break;
      case 'bank': renderBank(container); break;
      case 'subjects': renderSubjects(container); break;
      case 'batch': renderBatchEditor(container); break;
      case 'print': renderPrintStudio(container); break;
      case 'settings': renderSettings(container); break;
      case 'about': renderAbout(container); break;
      default: renderDashboard(container);
    }
    hydrateIcons(container);
  }

  /* ==========================================================================
     VIEW 1: DASHBOARD
     ========================================================================== */
  function renderDashboard(el) {
    setTopbar('ផ្ទាំងគ្រប់គ្រង', 'ទិដ្ឋភាពទូទៅនៃប្រព័ន្ធគ្រប់គ្រងវិញ្ញាសាប្រឡងតេស្ត');
    const totalPapers = db.papers.length;
    const readyPapers = db.papers.filter((p) => p.status === 'ready').length;
    const totalBank = db.questionBank.length;
    const totalSubjects = db.subjects.length;

    const maxSubjCount = Math.max(
      1,
      ...db.subjects.map((s) => db.papers.filter((p) => p.subjectId === s.id).length)
    );

    const diffCounts = {
      easy: db.questionBank.filter((q) => q.difficulty === 'easy').length,
      medium: db.questionBank.filter((q) => q.difficulty === 'medium').length,
      hard: db.questionBank.filter((q) => q.difficulty === 'hard').length
    };
    const totalDiff = Math.max(1, totalBank);

    const recentPapers = [...db.papers]
      .sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''))
      .slice(0, 6);

    el.innerHTML = `
      <div class="hero-banner">
        <div>
          <h3>សូមស្វាគមន៍មកកាន់ប្រព័ន្ធ TQC</h3>
          <p>${D.escapeHtml(db.settings.orgLine2 || db.settings.orgLine1)}</p>
        </div>
        <div class="hero-actions">
          ${isAdmin() ? `
            <button type="button" class="btn btn-white" id="dash-new-paper">
              <span data-icon="plus"></span><span>បង្កើតវិញ្ញាសាថ្មី</span>
            </button>
          ` : ''}
          ${isSuperAdmin() ? `
            <button type="button" class="btn btn-glass" id="dash-batch-btn">
              <span data-icon="calendar"></span><span>កែប្រែថ្ងៃ/ខែ/សម័យរួម</span>
            </button>
          ` : ''}
          <button type="button" class="btn btn-glass" id="dash-print-btn">
            <span data-icon="printer"></span><span>បោះពុម្ព A4 / PDF</span>
          </button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-icon kpi-blue"><span data-icon="book"></span></div>
          <div>
            <div class="kpi-value">${totalSubjects}</div>
            <div class="kpi-label">មុខវិជ្ជាសរុប</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon kpi-purple"><span data-icon="fileText"></span></div>
          <div>
            <div class="kpi-value">${totalPapers}</div>
            <div class="kpi-label">វិញ្ញាសាប្រឡងសរុប</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon kpi-green"><span data-icon="check"></span></div>
          <div>
            <div class="kpi-value">${readyPapers}</div>
            <div class="kpi-label">រួចរាល់សម្រាប់បោះពុម្ព</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon kpi-amber"><span data-icon="database"></span></div>
          <div>
            <div class="kpi-value">${totalBank}</div>
            <div class="kpi-label">សំណួរក្នុងឃ្លាំងសរុប</div>
          </div>
        </div>
      </div>

      <div class="dashboard-grid">
        <div class="card">
          <div class="card-header">
            <h3>វិញ្ញាសាប្រឡងថ្មីៗ / ជិតដល់ថ្ងៃប្រឡង</h3>
            <button type="button" class="btn btn-ghost btn-sm" id="dash-all-papers">មើលទាំងអស់ →</button>
          </div>
          <div class="table-wrap">
            ${recentPapers.length ? `
              <table class="data-table">
                <thead>
                  <tr>
                    <th>មុខវិជ្ជា / វិញ្ញាសា</th>
                    <th>ប្រឡង & ខែ</th>
                    <th>កាលបរិច្ឆេទ</th>
                    <th>ស្ថានភាព</th>
                    <th class="text-right">សកម្មភាព</th>
                  </tr>
                </thead>
                <tbody>
                  ${recentPapers.map((p) => {
                    const subj = getSubject(p.subjectId);
                    const st = D.PAPER_STATUSES[p.status] || D.PAPER_STATUSES.draft;
                    const editable = canEditPaper(p);
                    const approved = isPaperApproved(p);
                    return `
                      <tr>
                        <td>
                          <div class="font-bold">${D.escapeHtml(p.title)}</div>
                          <div class="text-muted" style="font-size:0.78rem">
                            ${subj ? `<span style="color:${subj.color};font-weight:700">${D.escapeHtml(subj.code)}</span> • ` : ''}
                            ${D.escapeHtml(p.code || '')} • ដោយ <strong>${D.escapeHtml(p.createdBy || 'admin')}</strong>
                          </div>
                        </td>
                        <td>
                          <div>${D.escapeHtml(p.session || '-')}</div>
                          <div class="text-muted" style="font-size:0.78rem">ខែ${D.escapeHtml(p.month || '-')}</div>
                        </td>
                        <td style="white-space:nowrap">${D.escapeHtml(D.formatKhmerDate(p.examDate, false, false) || '-')}</td>
                        <td>
                          <span class="badge ${st.badge}">${approved ? '🔒 ' : ''}${st.label}</span>
                        </td>
                        <td class="text-right">
                          <div class="flex justify-end gap-1">
                            <button type="button" class="btn btn-soft-primary btn-xs dash-print-one" data-id="${p.id}" title="បោះពុម្ព A4 / PDF">
                              <span data-icon="printer"></span>
                            </button>
                            ${editable ? `
                              <button type="button" class="btn btn-outline btn-xs dash-edit-one" data-id="${p.id}" title="កែសម្រួល">
                                <span data-icon="edit"></span>
                              </button>
                            ` : ''}
                            ${isSuperAdmin() && !approved ? `
                              <button type="button" class="btn btn-success btn-xs dash-approve-one" data-id="${p.id}" title="អនុម័ត (Approve)">
                                <span data-icon="check"></span>
                              </button>
                            ` : ''}
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            ` : `<div class="empty-state"><h4>មិនទាន់មានវិញ្ញាសាប្រឡងទេ</h4><p>ចាប់ផ្តើមបង្កើតវិញ្ញាសាដំបូងរបស់អ្នក។</p></div>`}
          </div>
        </div>

        <div class="flex-col gap-3">
          <div class="card">
            <div class="card-header"><h3>វិញ្ញាសាតាមមុខវិជ្ជា</h3></div>
            <div class="card-body">
              ${db.subjects.map((s) => {
                const count = db.papers.filter((p) => p.subjectId === s.id).length;
                const qCount = db.questionBank.filter((q) => q.subjectId === s.id).length;
                const pct = Math.round((count / maxSubjCount) * 100);
                return `
                  <div class="chart-row">
                    <div class="chart-meta">
                      <span class="font-semibold">${D.escapeHtml(s.name)}</span>
                      <span class="text-muted">${count} វិញ្ញាសា • ${qCount} សំណួរ</span>
                    </div>
                    <div class="chart-track">
                      <div class="chart-fill" style="width:${pct}%;background:${s.color}"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h3>កម្រិតលំបាកក្នុងឃ្លាំងសំណួរ</h3></div>
            <div class="card-body">
              <div class="chart-row">
                <div class="chart-meta"><span>ងាយ (Easy)</span><span class="font-bold">${diffCounts.easy} (${Math.round(diffCounts.easy / totalDiff * 100)}%)</span></div>
                <div class="chart-track"><div class="chart-fill" style="width:${Math.round(diffCounts.easy / totalDiff * 100)}%;background:#059669"></div></div>
              </div>
              <div class="chart-row">
                <div class="chart-meta"><span>មធ្យម (Medium)</span><span class="font-bold">${diffCounts.medium} (${Math.round(diffCounts.medium / totalDiff * 100)}%)</span></div>
                <div class="chart-track"><div class="chart-fill" style="width:${Math.round(diffCounts.medium / totalDiff * 100)}%;background:#d97706"></div></div>
              </div>
              <div class="chart-row">
                <div class="chart-meta"><span>ពិបាក (Hard)</span><span class="font-bold">${diffCounts.hard} (${Math.round(diffCounts.hard / totalDiff * 100)}%)</span></div>
                <div class="chart-track"><div class="chart-fill" style="width:${Math.round(diffCounts.hard / totalDiff * 100)}%;background:#dc2626"></div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const np = el.querySelector('#dash-new-paper');
    if (np) np.onclick = () => openNewPaperModal();
    const bb = el.querySelector('#dash-batch-btn');
    if (bb) bb.onclick = () => navigate('batch');
    el.querySelector('#dash-print-btn').onclick = () => navigate('print', { paperId: recentPapers[0]?.id });
    el.querySelector('#dash-all-papers').onclick = () => navigate('papers');
    el.querySelectorAll('.dash-print-one').forEach((b) => {
      b.onclick = () => navigate('print', { paperId: b.dataset.id });
    });
    el.querySelectorAll('.dash-edit-one').forEach((b) => {
      b.onclick = () => navigate('builder', { paperId: b.dataset.id });
    });
    el.querySelectorAll('.dash-approve-one').forEach((b) => {
      b.onclick = () => approvePaper(b.dataset.id);
    });
  }

  /* ==========================================================================
     VIEW 2: EXAM PAPERS LIST
     ========================================================================== */
  function renderPapers(el) {
    setTopbar('វិញ្ញាសាប្រឡងតាមមុខវិជ្ជា', 'ស្វែងរក បង្កើត ចម្លង ច្របល់សំណួរ និងបោះពុម្ពជា PDF A4');
    const f = state.filters.papers;

    const filtered = db.papers.filter((p) => {
      if (f.subjectId && p.subjectId !== f.subjectId) return false;
      if (f.session && p.session !== f.session) return false;
      if (f.month && p.month !== f.month) return false;
      if (f.status && p.status !== f.status) return false;
      if (f.q) {
        const q = f.q.toLowerCase();
        const subj = getSubject(p.subjectId);
        const hay = `${p.title} ${p.code} ${p.session} ${p.month} ${p.gradeLevel} ${subj ? subj.name + ' ' + subj.code : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const allSessions = [...new Set([...D.EXAM_SESSIONS, ...db.papers.map((p) => p.session).filter(Boolean)])];

    el.innerHTML = `
      <div class="toolbar">
        <div class="flex gap-2 flex-wrap">
          ${isAdmin() ? `
            <button type="button" class="btn btn-primary" id="papers-new-btn">
              <span data-icon="plus"></span><span>បង្កើតវិញ្ញាសាថ្មី</span>
            </button>
            <button type="button" class="btn btn-outline" id="papers-auto-btn">
              <span data-icon="sparkles"></span><span>បង្កើតស្វ័យប្រវត្តិ</span>
            </button>
            ${isRegularUser() ? `<span class="badge badge-primary">អ្នកអាចកែ/លុបបានតែវិញ្ញាសារបស់អ្នកដែលមិនទាន់ Approved</span>` : ''}
          ` : `<span class="badge badge-warning">ទម្រង់អ្នកមើលទូទៅ — អាចមើល និងបោះពុម្ពបាន</span>`}
        </div>
        <div class="flex gap-2 items-center">
          <span class="text-muted" style="font-size:0.86rem">បង្ហាញ ${filtered.length} / ${db.papers.length} វិញ្ញាសា</span>
          <button type="button" class="btn btn-sm ${state.papersViewMode === 'grid' ? 'btn-primary' : 'btn-outline'}" id="view-grid-btn">កាត</button>
          <button type="button" class="btn btn-sm ${state.papersViewMode === 'table' ? 'btn-primary' : 'btn-outline'}" id="view-table-btn">តារាង</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="input-icon-wrap">
          <span class="input-icon" data-icon="search"></span>
          <input type="search" id="pf-q" placeholder="ស្វែងរកចំណងជើង, កូដ, ថ្នាក់..." value="${D.escapeHtml(f.q)}" />
        </div>
        <select id="pf-subject">
          <option value="">-- មុខវិជ្ជាទាំងអស់ --</option>
          ${db.subjects.map((s) => `<option value="${s.id}" ${f.subjectId === s.id ? 'selected' : ''}>${D.escapeHtml(s.name)}</option>`).join('')}
        </select>
        <select id="pf-session">
          <option value="">-- ប្រឡងទាំងអស់ --</option>
          ${allSessions.map((ss) => `<option value="${D.escapeHtml(ss)}" ${f.session === ss ? 'selected' : ''}>${D.escapeHtml(ss)}</option>`).join('')}
        </select>
        <div class="flex gap-1">
          <select id="pf-month" class="flex-1">
            <option value="">-- ខែទាំងអស់ --</option>
            ${D.KHMER_MONTHS.map((m) => `<option value="${m}" ${f.month === m ? 'selected' : ''}>ខែ${m}</option>`).join('')}
          </select>
          <select id="pf-status" class="flex-1">
            <option value="">ស្ថានភាព</option>
            ${Object.entries(D.PAPER_STATUSES).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="card empty-state">
          <span data-icon="fileText"></span>
          <h4>រកមិនឃើញវិញ្ញាសាប្រឡងទេ</h4>
          <p>សាកល្បងកែប្រែពាក្យស្វែងរក ឬបង្កើតវិញ្ញាសាថ្មី។</p>
          ${isAdmin() ? `<button type="button" class="btn btn-primary" id="empty-new-paper">បង្កើតវិញ្ញាសាថ្មី</button>` : ''}
        </div>
      ` : state.papersViewMode === 'grid' ? `
        <div class="papers-grid">
          ${filtered.map((p) => {
            const subj = getSubject(p.subjectId);
            const stats = getPaperStats(p);
            const st = D.PAPER_STATUSES[p.status] || D.PAPER_STATUSES.draft;
            const approved = isPaperApproved(p);
            const editable = canEditPaper(p);
            const ownerName = p.createdBy || 'admin';
            const isMine = session && ownerName === session.username;
            return `
              <div class="paper-card">
                <div class="paper-card-accent" style="background:${subj ? subj.color : '#1d4ed8'}"></div>
                <div class="paper-card-body">
                  <div class="flex items-center justify-between gap-2">
                    <span class="badge badge-primary" style="background:${subj ? subj.color + '1a' : ''};color:${subj ? subj.color : ''}">
                      ${D.escapeHtml(subj ? subj.name : 'មិនបានកំណត់')}
                    </span>
                    <span class="badge ${st.badge}">${approved ? '🔒 ' : ''}${st.label}</span>
                  </div>
                  <h4 class="paper-card-title">${D.escapeHtml(p.title)}</h4>
                  <div class="paper-meta-list">
                    <div class="paper-meta-item"><span data-icon="award"></span><span>${D.escapeHtml(p.session || '-')} • ខែ${D.escapeHtml(p.month || '-')}</span></div>
                    <div class="paper-meta-item"><span data-icon="calendar"></span><span>${D.escapeHtml(D.formatKhmerDate(p.examDate, false, false) || 'មិនទាន់កំណត់ថ្ងៃ')}</span></div>
                    <div class="paper-meta-item"><span data-icon="clock"></span><span>រយៈពេល ${p.duration || 60} នាទី • ${D.escapeHtml(p.version || 'កំណែ A')}</span></div>
                    <div class="paper-meta-item"><span data-icon="user"></span><span>អ្នកបង្កើត៖ <strong>${D.escapeHtml(ownerName)}</strong>${isMine ? ' (របស់ខ្ញុំ)' : ''}</span></div>
                  </div>
                  <div class="paper-card-stats">
                    <span><strong>${stats.totalQuestions}</strong> សំណួរ</span>
                    <span><strong>${stats.totalPoints}</strong> ពិន្ទុ</span>
                    <span>${D.escapeHtml(p.code || '')}</span>
                  </div>
                </div>
                <div class="paper-card-footer">
                  <div class="flex gap-1 flex-wrap">
                    <button type="button" class="btn btn-primary btn-xs p-print" data-id="${p.id}">
                      <span data-icon="printer"></span><span>A4 / PDF</span>
                    </button>
                    ${editable ? `
                      <button type="button" class="btn btn-outline btn-xs p-edit" data-id="${p.id}">
                        <span data-icon="edit"></span><span>កែប្រែ</span>
                      </button>
                    ` : ''}
                    ${isSuperAdmin() ? (approved ? `
                      <button type="button" class="btn btn-outline btn-xs p-unapprove" data-id="${p.id}" title="ដកការអនុម័ត (Unlock)">
                        <span data-icon="lock"></span><span>ដកអនុម័ត</span>
                      </button>
                    ` : `
                      <button type="button" class="btn btn-success btn-xs p-approve" data-id="${p.id}" title="អនុម័តវិញ្ញាសា (Approve)">
                        <span data-icon="check"></span><span>អនុម័ត</span>
                      </button>
                    `) : ''}
                  </div>
                  ${isAdmin() ? `
                    <div class="flex gap-1">
                      ${editable ? `<button type="button" class="icon-btn sm p-meta" data-id="${p.id}" title="កែថ្ងៃ/សម័យ/ខែរហ័ស"><span data-icon="calendar"></span></button>` : ''}
                      <button type="button" class="icon-btn sm p-dup" data-id="${p.id}" title="ចម្លងជាវិញ្ញាសាថ្មីរបស់ខ្ញុំ"><span data-icon="copy"></span></button>
                      ${editable ? `<button type="button" class="icon-btn sm text-danger p-del" data-id="${p.id}" title="លុប"><span data-icon="trash"></span></button>` : ''}
                    </div>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>កូដ / ចំណងជើង</th>
                  <th>មុខវិជ្ជា</th>
                  <th>ប្រឡង</th>
                  <th>ខែ / កាលបរិច្ឆេទ</th>
                  <th>សំណួរ / ពិន្ទុ</th>
                  <th>ស្ថានភាព</th>
                  <th>អ្នកបង្កើត</th>
                  <th class="text-right">សកម្មភាព</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((p) => {
                  const subj = getSubject(p.subjectId);
                  const stats = getPaperStats(p);
                  const st = D.PAPER_STATUSES[p.status] || D.PAPER_STATUSES.draft;
                  const approved = isPaperApproved(p);
                  const editable = canEditPaper(p);
                  return `
                    <tr>
                      <td>
                        <div class="font-bold">${D.escapeHtml(p.title)}</div>
                        <div class="text-muted" style="font-size:0.78rem">${D.escapeHtml(p.code || '')} • ${D.escapeHtml(p.version || '')}</div>
                      </td>
                      <td>${D.escapeHtml(subj ? subj.name : '-')}</td>
                      <td>${D.escapeHtml(p.session || '-')}</td>
                      <td>
                        <div>ខែ${D.escapeHtml(p.month || '-')}</div>
                        <div class="text-muted" style="font-size:0.78rem">${D.escapeHtml(p.examDate || '-')}</div>
                      </td>
                      <td>${stats.totalQuestions} សំណួរ / <strong>${stats.totalPoints}</strong> ពិន្ទុ</td>
                      <td><span class="badge ${st.badge}">${approved ? '🔒 ' : ''}${st.label}</span></td>
                      <td><span class="text-secondary" style="font-size:0.84rem">${D.escapeHtml(p.createdBy || 'admin')}</span></td>
                      <td class="text-right">
                        <div class="flex justify-end gap-1">
                          <button type="button" class="btn btn-primary btn-xs p-print" data-id="${p.id}" title="បោះពុម្ព"><span data-icon="printer"></span></button>
                          ${isSuperAdmin() ? (approved
                            ? `<button type="button" class="btn btn-outline btn-xs p-unapprove" data-id="${p.id}" title="ដកការអនុម័ត"><span data-icon="lock"></span></button>`
                            : `<button type="button" class="btn btn-success btn-xs p-approve" data-id="${p.id}" title="អនុម័ត"><span data-icon="check"></span></button>`) : ''}
                          ${editable ? `<button type="button" class="btn btn-outline btn-xs p-edit" data-id="${p.id}" title="កែប្រែ"><span data-icon="edit"></span></button>` : ''}
                          ${isAdmin() ? `<button type="button" class="btn btn-outline btn-xs p-dup" data-id="${p.id}" title="ចម្លង"><span data-icon="copy"></span></button>` : ''}
                          ${editable ? `<button type="button" class="btn btn-soft-danger btn-xs p-del" data-id="${p.id}" title="លុប"><span data-icon="trash"></span></button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;

    // Events
    const bind = (id, fn) => { const x = el.querySelector(id); if (x) x.onclick = fn; };
    bind('#papers-new-btn', openNewPaperModal);
    bind('#empty-new-paper', openNewPaperModal);
    bind('#papers-auto-btn', openAutoGenerateModal);
    bind('#view-grid-btn', () => { state.papersViewMode = 'grid'; renderPapers(el); hydrateIcons(el); });
    bind('#view-table-btn', () => { state.papersViewMode = 'table'; renderPapers(el); hydrateIcons(el); });

    const qInput = el.querySelector('#pf-q');
    qInput.oninput = (e) => {
      state.filters.papers.q = e.target.value;
      const pos = e.target.selectionStart;
      renderPapers(el);
      hydrateIcons(el);
      const next = el.querySelector('#pf-q');
      next.focus();
      next.setSelectionRange(pos, pos);
    };
    el.querySelector('#pf-subject').onchange = (e) => { state.filters.papers.subjectId = e.target.value; renderPapers(el); hydrateIcons(el); };
    el.querySelector('#pf-session').onchange = (e) => { state.filters.papers.session = e.target.value; renderPapers(el); hydrateIcons(el); };
    el.querySelector('#pf-month').onchange = (e) => { state.filters.papers.month = e.target.value; renderPapers(el); hydrateIcons(el); };
    el.querySelector('#pf-status').onchange = (e) => { state.filters.papers.status = e.target.value; renderPapers(el); hydrateIcons(el); };

    el.querySelectorAll('.p-print').forEach((b) => (b.onclick = () => navigate('print', { paperId: b.dataset.id })));
    el.querySelectorAll('.p-edit').forEach((b) => (b.onclick = () => navigate('builder', { paperId: b.dataset.id })));
    el.querySelectorAll('.p-meta').forEach((b) => (b.onclick = () => openQuickMetaModal(b.dataset.id)));
    el.querySelectorAll('.p-dup').forEach((b) => (b.onclick = () => duplicatePaper(b.dataset.id)));
    el.querySelectorAll('.p-del').forEach((b) => (b.onclick = () => deletePaper(b.dataset.id)));
    el.querySelectorAll('.p-approve').forEach((b) => (b.onclick = () => approvePaper(b.dataset.id)));
    el.querySelectorAll('.p-unapprove').forEach((b) => (b.onclick = () => unapprovePaper(b.dataset.id)));
  }

  function openNewPaperModal() {
    const today = new Date().toISOString().slice(0, 10);
    const defaultMonth = D.getMonthFromIso(today);
    const firstSubj = db.subjects[0];
    openModal({
      title: 'បង្កើតវិញ្ញាសាប្រឡងថ្មី',
      size: 'md',
      bodyHtml: `
        <form id="new-paper-form">
          <div class="form-group">
            <label>មុខវិជ្ជា *</label>
            <select id="np-subject" required>
              ${db.subjects.map((s) => `<option value="${s.id}">${D.escapeHtml(s.name)} (${D.escapeHtml(s.code)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>ចំណងជើងវិញ្ញាសា *</label>
            <input type="text" id="np-title" value="វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា ${D.escapeHtml(firstSubj ? firstSubj.name : '')}" required />
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label>ប្រឡង *</label>
              <select id="np-session" required>
                ${D.EXAM_SESSIONS.map((s) => `<option value="${D.escapeHtml(s)}" ${s === 'ប្រឡងប្រចាំខែ' ? 'selected' : ''}>${D.escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>ខែដែលតេស្ត *</label>
              <select id="np-month">
                ${D.KHMER_MONTHS.map((m) => `<option value="${m}" ${m === defaultMonth ? 'selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-grid-3">
            <div class="form-group">
              <label>កាលបរិច្ឆេទប្រឡង *</label>
              <input type="date" id="np-date" value="${today}" required />
            </div>
            <div class="form-group">
              <label>រយៈពេល (នាទី)</label>
              <input type="number" id="np-duration" min="10" max="300" value="${firstSubj ? firstSubj.defaultDuration : 60}" />
            </div>
            <div class="form-group">
              <label>កំណែវិញ្ញាសា</label>
              <input type="text" id="np-version" value="កំណែ A" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label>ថ្នាក់ / កម្រិត</label>
              <select id="np-grade">
                ${D.GRADE_LEVELS.map((g) => `<option value="${g}" ${firstSubj && firstSubj.level === g ? 'selected' : ''}>${g}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>ឆ្នាំសិក្សា</label>
              <input type="text" id="np-year" value="2026-2027" />
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="np-cancel">បោះបង់</button>
        <button type="button" class="btn btn-primary" id="np-save"><span data-icon="plus"></span><span>បង្កើត & រៀបចំសំណួរ</span></button>
      `,
      onOpen: () => {
        document.getElementById('np-cancel').onclick = closeModal;
        document.getElementById('np-subject').onchange = (e) => {
          const s = getSubject(e.target.value);
          if (s) {
            document.getElementById('np-title').value = `វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា ${s.name}`;
            document.getElementById('np-duration').value = s.defaultDuration || 60;
            const gSel = document.getElementById('np-grade');
            if (gSel && D.GRADE_LEVELS.includes(s.level)) gSel.value = s.level;
          }
        };
        document.getElementById('np-date').onchange = (e) => {
          const m = D.getMonthFromIso(e.target.value);
          if (m) document.getElementById('np-month').value = m;
        };
        document.getElementById('np-save').onclick = () => {
          const subjId = document.getElementById('np-subject').value;
          const subj = getSubject(subjId);
          const dateVal = document.getElementById('np-date').value;
          const title = document.getElementById('np-title').value.trim();
          if (!title) { showToast('សូមបញ្ចូលចំណងជើងវិញ្ញាសា', 'warning'); return; }
          const paper = {
            id: D.uid('paper'),
            code: `TQC-${subj ? subj.code : 'GEN'}-${dateVal.slice(0, 7)}`,
            title,
            subjectId: subjId,
            session: document.getElementById('np-session').value.trim() || 'ប្រឡងប្រចាំខែ',
            month: document.getElementById('np-month').value,
            academicYear: document.getElementById('np-year').value.trim() || '2026-2027',
            examDate: dateVal,
            lunarDate: '',
            duration: Number(document.getElementById('np-duration').value) || 60,
            gradeLevel: document.getElementById('np-grade').value.trim(),
            shift: 'ព្រឹក',
            version: document.getElementById('np-version').value.trim() || 'កំណែ A',
            status: 'draft',
            instructions: 'បេក្ខជនត្រូវសរសេរចម្លើយឱ្យបានច្បាស់លាស់។ ហាមប្រើឯកសារ ឬទូរសព្ទដៃក្នុងពេលប្រឡង។',
            showCandidateBox: true,
            showSignatures: true,
            showLogo: true,
            useKhmerNumbers: db.settings.useKhmerNumbers,
            sections: [
              { id: D.uid('sec'), title: 'ផ្នែកទី១៖ សំណួរពហុជ្រើសរើស', questions: [] }
            ],
            createdBy: session ? session.username : 'admin',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          db.papers.unshift(paper);
          saveDB();
          logActivity(`បានបង្កើតវិញ្ញាសាថ្មី៖ ${paper.title}`);
          closeModal();
          showToast('បានបង្កើតវិញ្ញាសាថ្មីរួចរាល់!', 'success');
          navigate('builder', { paperId: paper.id });
        };
      }
    });
  }

  function openAutoGenerateModal() {
    const today = new Date().toISOString().slice(0, 10);
    const defaultMonth = D.getMonthFromIso(today);
    openModal({
      title: 'បង្កើតវិញ្ញាសាស្វ័យប្រវត្តិពីឃ្លាំងសំណួរ',
      size: 'md',
      bodyHtml: `
        <div class="alert alert-info">ប្រព័ន្ធនឹងជ្រើសរើសសំណួរដោយចៃដន្យពីឃ្លាំងសំណួរតាមមុខវិជ្ជា និងកម្រិតលំបាកដែលអ្នកកំណត់។</div>
        <div class="form-group">
          <label>មុខវិជ្ជា *</label>
          <select id="ag-subject">
            ${db.subjects.map((s) => {
              const cnt = db.questionBank.filter((q) => q.subjectId === s.id).length;
              return `<option value="${s.id}">${D.escapeHtml(s.name)} (${cnt} សំណួរ)</option>`;
            }).join('')}
          </select>
        </div>
        <div class="form-grid-3">
          <div class="form-group">
            <label>ចំនួនសំណួរ «ងាយ»</label>
            <input type="number" id="ag-easy" min="0" max="50" value="2" />
          </div>
          <div class="form-group">
            <label>ចំនួនសំណួរ «មធ្យម»</label>
            <input type="number" id="ag-medium" min="0" max="50" value="2" />
          </div>
          <div class="form-group">
            <label>ចំនួនសំណួរ «ពិបាក»</label>
            <input type="number" id="ag-hard" min="0" max="50" value="1" />
          </div>
        </div>
        <div class="form-grid-3">
          <div class="form-group">
            <label>ប្រឡង</label>
            <select id="ag-session">
              ${D.EXAM_SESSIONS.map((s) => `<option value="${D.escapeHtml(s)}" ${s === 'ប្រឡងប្រចាំខែ' ? 'selected' : ''}>${D.escapeHtml(s)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>ខែដែលតេស្ត</label>
            <select id="ag-month">${D.KHMER_MONTHS.map((m) => `<option value="${m}" ${m === defaultMonth ? 'selected' : ''}>${m}</option>`).join('')}</select>
          </div>
          <div class="form-group">
            <label>កាលបរិច្ឆេទ</label>
            <input type="date" id="ag-date" value="${today}" />
          </div>
        </div>
        <label class="checkbox-label mt-1">
          <input type="checkbox" id="ag-shuffle-opts" checked />
          <span>ច្របល់ជម្រើស ក/ខ/គ/ឃ ដោយស្វ័យប្រវត្តិ (MCQ)</span>
        </label>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="ag-cancel">បោះបង់</button>
        <button type="button" class="btn btn-primary" id="ag-go"><span data-icon="sparkles"></span><span>បង្កើតស្វ័យប្រវត្តិ</span></button>
      `,
      onOpen: () => {
        document.getElementById('ag-cancel').onclick = closeModal;
        document.getElementById('ag-go').onclick = () => {
          const subjId = document.getElementById('ag-subject').value;
          const subj = getSubject(subjId);
          const pool = db.questionBank.filter((q) => q.subjectId === subjId);
          if (!pool.length) { showToast('មិនមានសំណួរក្នុងឃ្លាំងសម្រាប់មុខវិជ្ជានេះទេ!', 'warning'); return; }
          const pick = (diff, n) => shuffleArray(pool.filter((q) => q.difficulty === diff)).slice(0, Math.max(0, n));
          const chosen = [
            ...pick('easy', Number(document.getElementById('ag-easy').value)),
            ...pick('medium', Number(document.getElementById('ag-medium').value)),
            ...pick('hard', Number(document.getElementById('ag-hard').value))
          ];
          if (!chosen.length) { showToast('មិនមានសំណួរត្រូវនឹងចំនួនដែលបានកំណត់ទេ!', 'warning'); return; }
          const shuffleOpts = document.getElementById('ag-shuffle-opts').checked;
          const cloned = chosen.map((q) => {
            const c = JSON.parse(JSON.stringify(q));
            c.id = D.uid('pq');
            if (shuffleOpts && c.type === 'mcq' && Array.isArray(c.options)) {
              shuffleMcqOptions(c);
            }
            return c;
          });
          const dateVal = document.getElementById('ag-date').value;
          const secObj = cloned.filter((q) => ['mcq', 'tf', 'fill', 'matching'].includes(q.type));
          const secSubj = cloned.filter((q) => ['short', 'essay'].includes(q.type));
          const sections = [];
          if (secObj.length) sections.push({ id: D.uid('sec'), title: 'ផ្នែកទី១៖ សំណួរវត្ថុវិស័យ', questions: secObj });
          if (secSubj.length) sections.push({ id: D.uid('sec'), title: 'ផ្នែកទី២៖ សំណួរសរសេរ និងលំហាត់', questions: secSubj });

          const paper = {
            id: D.uid('paper'),
            code: `TQC-${subj ? subj.code : 'AUTO'}-${dateVal.slice(0, 7)}`,
            title: `វិញ្ញាសាប្រឡងតេស្តមុខវិជ្ជា ${subj ? subj.name : ''}`,
            subjectId: subjId,
            session: document.getElementById('ag-session').value.trim() || 'ប្រឡងប្រចាំខែ',
            month: document.getElementById('ag-month').value,
            academicYear: '2026-2027',
            examDate: dateVal,
            lunarDate: '',
            duration: subj ? subj.defaultDuration : 60,
            gradeLevel: subj ? subj.level : '',
            shift: 'ព្រឹក',
            version: 'កំណែ A',
            status: 'draft',
            instructions: 'បេក្ខជនត្រូវសរសេរចម្លើយឱ្យបានច្បាស់លាស់។',
            showCandidateBox: true,
            showSignatures: true,
            showLogo: true,
            useKhmerNumbers: db.settings.useKhmerNumbers,
            sections,
            createdBy: session ? session.username : 'admin',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          db.papers.unshift(paper);
          saveDB();
          logActivity(`បានបង្កើតវិញ្ញាសាស្វ័យប្រវត្តិ៖ ${paper.title} (${cloned.length} សំណួរ)`);
          closeModal();
          showToast(`បានបង្កើតវិញ្ញាសាដោយមាន ${cloned.length} សំណួរ!`, 'success');
          navigate('builder', { paperId: paper.id });
        };
      }
    });
  }

  function openQuickMetaModal(paperId) {
    const p = getPaper(paperId);
    if (!p) return;
    if (!canEditPaper(p)) {
      showToast(getPaperEditBlockReason(p), 'warning');
      return;
    }
    const allowedStatuses = isSuperAdmin()
      ? Object.entries(D.PAPER_STATUSES)
      : Object.entries(D.PAPER_STATUSES).filter(([k]) => k === 'draft' || k === 'review');
    openModal({
      title: 'កែប្រែកាលបរិច្ឆេទ ប្រឡង និងខែដែលតេស្ត',
      size: 'sm',
      bodyHtml: `
        <div class="mb-2 font-bold">${D.escapeHtml(p.title)}</div>
        <div class="form-group">
          <label>កាលបរិច្ឆេទប្រឡងតេស្ត</label>
          <input type="date" id="qm-date" value="${D.escapeHtml(p.examDate || '')}" />
        </div>
        <div class="form-group">
          <label>ប្រឡង</label>
          <select id="qm-session">
            ${[...new Set([...D.EXAM_SESSIONS, ...(p.session ? [p.session] : [])])].map((s) => `<option value="${D.escapeHtml(s)}" ${s === p.session ? 'selected' : ''}>${D.escapeHtml(s)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>ខែដែលតេស្ត</label>
          <select id="qm-month">
            ${D.KHMER_MONTHS.map((m) => `<option value="${m}" ${p.month === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>កាលបរិច្ឆេទចន្ទគតិខ្មែរ (បើមាន)</label>
          <input type="text" id="qm-lunar" value="${D.escapeHtml(p.lunarDate || '')}" placeholder="ឧ. ថ្ងៃចន្ទ ៤រោច ខែមិគសិរ ឆ្នាំមមី..." />
        </div>
        <div class="form-group">
          <label>ស្ថានភាព</label>
          <select id="qm-status">
            ${allowedStatuses.map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="qm-cancel">បោះបង់</button>
        <button type="button" class="btn btn-primary" id="qm-save"><span data-icon="save"></span><span>រក្សាទុក</span></button>
      `,
      onOpen: () => {
        document.getElementById('qm-cancel').onclick = closeModal;
        document.getElementById('qm-date').onchange = (e) => {
          const m = D.getMonthFromIso(e.target.value);
          if (m) document.getElementById('qm-month').value = m;
        };
        document.getElementById('qm-save').onclick = () => {
          if (!canEditPaper(p)) {
            showToast(getPaperEditBlockReason(p), 'warning');
            closeModal();
            return;
          }
          p.examDate = document.getElementById('qm-date').value;
          p.session = document.getElementById('qm-session').value.trim();
          p.month = document.getElementById('qm-month').value;
          p.lunarDate = document.getElementById('qm-lunar').value.trim();
          const newStatus = document.getElementById('qm-status').value;
          if (isSuperAdmin() || newStatus === 'draft' || newStatus === 'review') {
            p.status = newStatus;
            if (isSuperAdmin() && (newStatus === 'ready' || newStatus === 'archived')) {
              p.approvedBy = p.approvedBy || session.username;
              p.approvedAt = p.approvedAt || new Date().toISOString();
            } else if (isSuperAdmin() && (newStatus === 'draft' || newStatus === 'review')) {
              delete p.approvedBy;
              delete p.approvedAt;
            }
          }
          p.updatedAt = new Date().toISOString();
          saveDB();
          logActivity(`បានកែប្រែកាលបរិច្ឆេទ/សម័យ/ខែ៖ ${p.title}`);
          closeModal();
          showToast('បានរក្សាទុកកាលបរិច្ឆេទថ្មី!', 'success');
          renderCurrentView();
        };
      }
    });
  }

  function duplicatePaper(paperId) {
    if (!isAdmin()) {
      showToast('អ្នកមិនមានសិទ្ធិចម្លងវិញ្ញាសាទេ!', 'warning');
      return;
    }
    const src = getPaper(paperId);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = D.uid('paper');
    copy.version = src.version === 'កំណែ A' ? 'កំណែ B' : `${src.version || 'កំណែ'} (ចម្លង)`;
    copy.title = `${src.title} (${copy.version})`;
    copy.status = 'draft';
    copy.createdBy = session.username;
    delete copy.approvedBy;
    delete copy.approvedAt;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = new Date().toISOString();
    copy.sections.forEach((s) => {
      s.id = D.uid('sec');
      s.questions.forEach((q) => { q.id = D.uid('pq'); });
    });
    db.papers.unshift(copy);
    saveDB();
    logActivity(`បានចម្លងវិញ្ញាសា៖ ${copy.title}`);
    showToast('បានចម្លងវិញ្ញាសាថ្មីជារបស់អ្នករួចរាល់!', 'success');
    renderCurrentView();
  }

  function deletePaper(paperId) {
    const p = getPaper(paperId);
    if (!p) return;
    if (!canDeletePaper(p)) {
      showToast(getPaperEditBlockReason(p), 'warning');
      return;
    }
    confirmAction('លុបវិញ្ញាសាប្រឡង', `តើអ្នកពិតជាចង់លុបវិញ្ញាសា «${p.title}» មែនទេ?`, () => {
      if (!canDeletePaper(p)) {
        showToast(getPaperEditBlockReason(p), 'warning');
        return;
      }
      db.papers = db.papers.filter((x) => x.id !== paperId);
      saveDB();
      logActivity(`បានលុបវិញ្ញាសា៖ ${p.title}`);
      showToast('បានលុបវិញ្ញាសា!', 'success');
      if (state.view === 'builder') navigate('papers');
      else renderCurrentView();
    });
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function shuffleMcqOptions(q) {
    if (!q.options || q.options.length < 2) return;
    const correctVal = q.options[q.answer];
    const shuffled = shuffleArray(q.options);
    q.options = shuffled;
    q.answer = shuffled.indexOf(correctVal);
  }

  /* ==========================================================================
     VIEW 3: PAPER BUILDER (EDIT METADATA + SECTIONS + QUESTIONS)
     ========================================================================== */
  function renderBuilder(el) {
    const p = getPaper(state.editingPaperId);
    if (!p) { navigate('papers'); return; }
    if (!canEditPaper(p)) {
      showToast(getPaperEditBlockReason(p), 'warning');
      navigate('papers');
      return;
    }
    const stats = getPaperStats(p);
    const approved = isPaperApproved(p);
    const allowedStatuses = isSuperAdmin()
      ? Object.entries(D.PAPER_STATUSES)
      : Object.entries(D.PAPER_STATUSES).filter(([k]) => k === 'draft' || k === 'review');
    setTopbar(p.title, `អ្នកបង្កើត៖ ${p.createdBy || 'admin'} • ${stats.totalQuestions} សំណួរ • ${stats.totalPoints} ពិន្ទុ`);

    el.innerHTML = `
      <div class="toolbar">
        <div class="flex gap-2 flex-wrap">
          <button type="button" class="btn btn-outline btn-sm" id="b-back">
            <span data-icon="arrowLeft"></span><span>ត្រឡប់ក្រោយ</span>
          </button>
          <span class="badge badge-primary">${stats.totalQuestions} សំណួរ</span>
          <span class="badge badge-success">ពិន្ទុសរុប៖ ${stats.totalPoints}</span>
          <span class="badge badge-muted">អ្នកបង្កើត៖ ${D.escapeHtml(p.createdBy || 'admin')}</span>
        </div>
        <div class="flex gap-2 flex-wrap">
          ${isSuperAdmin() ? (approved ? `
            <button type="button" class="btn btn-outline btn-sm" id="b-unapprove">
              <span data-icon="lock"></span><span>ដកការអនុម័ត</span>
            </button>
          ` : `
            <button type="button" class="btn btn-success btn-sm" id="b-approve">
              <span data-icon="check"></span><span>អនុម័ត (Approve)</span>
            </button>
          `) : ''}
          <button type="button" class="btn btn-outline btn-sm" id="b-shuffle" title="ច្របល់លំដាប់សំណួរ និងជម្រើស MCQ">
            <span data-icon="shuffle"></span><span>ច្របល់សំណួរ (A/B)</span>
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="b-print">
            <span data-icon="printer"></span><span>មើល & បោះពុម្ព A4</span>
          </button>
        </div>
      </div>

      <div class="builder-layout">
        <!-- Left Metadata Panel -->
        <div class="card builder-sticky">
          <div class="card-header">
            <h3>ព័ត៌មានវិញ្ញាសា</h3>
            <span class="badge ${(D.PAPER_STATUSES[p.status] || D.PAPER_STATUSES.draft).badge}">
              ${(D.PAPER_STATUSES[p.status] || D.PAPER_STATUSES.draft).label}
            </span>
          </div>
          <div class="card-body">
            <div class="form-group">
              <label>ចំណងជើងវិញ្ញាសា</label>
              <input type="text" id="bm-title" value="${D.escapeHtml(p.title)}" />
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>មុខវិជ្ជា</label>
                <select id="bm-subject">
                  ${db.subjects.map((s) => `<option value="${s.id}" ${p.subjectId === s.id ? 'selected' : ''}>${D.escapeHtml(s.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label>កូដវិញ្ញាសា</label>
                <input type="text" id="bm-code" value="${D.escapeHtml(p.code || '')}" />
              </div>
            </div>
            <div class="form-group">
              <label>ប្រឡង</label>
              <select id="bm-session">
                ${[...new Set([...D.EXAM_SESSIONS, ...(p.session ? [p.session] : [])])].map((s) => `<option value="${D.escapeHtml(s)}" ${s === p.session ? 'selected' : ''}>${D.escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>ខែដែលតេស្ត</label>
                <select id="bm-month">
                  ${D.KHMER_MONTHS.map((m) => `<option value="${m}" ${p.month === m ? 'selected' : ''}>${m}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label>ឆ្នាំសិក្សា</label>
                <input type="text" id="bm-year" value="${D.escapeHtml(p.academicYear || '2026-2027')}" />
              </div>
            </div>
            <div class="form-group">
              <label>កាលបរិច្ឆេទប្រឡងតេស្ត</label>
              <input type="date" id="bm-date" value="${D.escapeHtml(p.examDate || '')}" />
              <span class="form-hint">${D.escapeHtml(D.formatKhmerDate(p.examDate, true, p.useKhmerNumbers))}</span>
            </div>
            <div class="form-group">
              <label>កាលបរិច្ឆេទចន្ទគតិខ្មែរ (បើមាន)</label>
              <input type="text" id="bm-lunar" value="${D.escapeHtml(p.lunarDate || '')}" placeholder="ថ្ងៃ... រោច/កើត ខែ..." />
            </div>
            <div class="form-grid-3">
              <div class="form-group">
                <label>រយៈពេល(នាទី)</label>
                <input type="number" id="bm-duration" min="10" max="300" value="${p.duration || 60}" />
              </div>
              <div class="form-group">
                <label>វេន</label>
                <input type="text" id="bm-shift" value="${D.escapeHtml(p.shift || 'ព្រឹក')}" />
              </div>
              <div class="form-group">
                <label>កំណែ</label>
                <input type="text" id="bm-version" value="${D.escapeHtml(p.version || 'កំណែ A')}" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>ថ្នាក់ / កម្រិត</label>
                <select id="bm-grade">
                  ${[...new Set([...D.GRADE_LEVELS, ...(p.gradeLevel ? [p.gradeLevel] : [])])].map((g) => `<option value="${D.escapeHtml(g)}" ${p.gradeLevel === g ? 'selected' : ''}>${D.escapeHtml(g)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label>ស្ថានភាព</label>
                <select id="bm-status">
                  ${allowedStatuses.map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-group">
              <label>ផ្នែក / ក្រុម (បង្ហាញក្នុងវង់ក្រចកក្បែរមុខវិជ្ជា)</label>
              <input type="text" id="bm-track" value="${D.escapeHtml(p.track || '')}" placeholder="ឧ. ថ្នាក់វិទ្យាសាស្ត្រ ឬ ថ្នាក់វិទ្យាសាស្ត្រសង្គម" />
            </div>
            <div class="form-group">
              <label>សេចក្តីណែនាំសម្រាប់បេក្ខជន</label>
              <textarea id="bm-inst" rows="2">${D.escapeHtml(p.instructions || '')}</textarea>
            </div>
            <div class="flex-col gap-1">
              <label class="checkbox-label"><input type="checkbox" id="bm-cand" ${p.showCandidateBox !== false ? 'checked' : ''} /><span>បង្ហាញប្រអប់ឈ្មោះបេក្ខជន & ពិន្ទុ</span></label>
              <label class="checkbox-label"><input type="checkbox" id="bm-sig" ${p.showSignatures !== false ? 'checked' : ''} /><span>បង្ហាញប្រអប់ហត្ថលេខា</span></label>
              <label class="checkbox-label"><input type="checkbox" id="bm-logo" ${p.showLogo !== false ? 'checked' : ''} /><span>បង្ហាញ Logo ស្ថាប័ន</span></label>
              <label class="checkbox-label"><input type="checkbox" id="bm-khnum" ${p.useKhmerNumbers !== false ? 'checked' : ''} /><span>ប្រើលេខខ្មែរ (១, ២, ៣)</span></label>
            </div>
            <button type="button" class="btn btn-primary btn-block mt-3" id="bm-save-btn">
              <span data-icon="save"></span><span>រក្សាទុកព័ត៌មានវិញ្ញាសា</span>
            </button>
          </div>
        </div>

        <!-- Right Sections & Questions Panel -->
        <div>
          <div class="toolbar" style="margin-bottom:12px">
            <h3 class="m-0">ផ្នែក និងសំណួរ</h3>
            <button type="button" class="btn btn-outline btn-sm" id="b-add-section">
              <span data-icon="plus"></span><span>បន្ថែមផ្នែកថ្មី</span>
            </button>
          </div>

          ${(p.sections || []).map((sec, sIdx) => {
            const secPts = sec.questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0);
            return `
              <div class="section-card">
                <div class="section-card-head">
                  <div class="flex items-center gap-2 flex-1">
                    <input type="text" class="section-title-input flex-1 sec-title-inp" data-sidx="${sIdx}" value="${D.escapeHtml(sec.title)}" />
                    <span class="badge badge-muted">${secPts} ពិន្ទុ</span>
                  </div>
                  <div class="flex gap-1 flex-wrap">
                    <button type="button" class="btn btn-primary btn-xs sec-add-q" data-sidx="${sIdx}">
                      <span data-icon="plus"></span><span>សំណួរថ្មី</span>
                    </button>
                    <button type="button" class="btn btn-outline btn-xs sec-pick-bank" data-sidx="${sIdx}">
                      <span data-icon="database"></span><span>យកពីឃ្លាំង</span>
                    </button>
                    <button type="button" class="icon-btn sm text-danger sec-del" data-sidx="${sIdx}" title="លុបផ្នែកនេះ">
                      <span data-icon="trash"></span>
                    </button>
                  </div>
                </div>
                <div>
                  ${sec.questions.length === 0 ? `
                    <div class="empty-state" style="padding:28px 16px">
                      <p class="m-0">មិនទាន់មានសំណួរក្នុងផ្នែកនេះទេ។ ចុច «សំណួរថ្មី» ឬ «យកពីឃ្លាំង»។</p>
                    </div>
                  ` : sec.questions.map((q, qIdx) => {
                    const qt = D.QUESTION_TYPES[q.type] || D.QUESTION_TYPES.short;
                    const optLabels = p.useKhmerNumbers !== false ? D.KHMER_OPTION_LABELS : D.LATIN_OPTION_LABELS;
                    return `
                      <div class="q-item-card">
                        <div class="q-num-badge">${qIdx + 1}</div>
                        <div class="q-item-body">
                          <div class="flex items-center gap-2 flex-wrap mb-1">
                            <span class="badge ${qt.badge}">${qt.short}</span>
                            <span class="badge badge-muted">${q.points || 0} ពិន្ទុ</span>
                            ${q.topic ? `<span class="text-muted" style="font-size:0.77rem">${D.escapeHtml(q.topic)}</span>` : ''}
                          </div>
                          <div class="q-item-text">${renderMath(q.text)}</div>
                          ${q.image ? `<img src="${q.image}" class="q-thumb" alt="រូបភាពសំណួរ" />` : ''}
                          ${q.type === 'mcq' && Array.isArray(q.options) ? `
                            <div class="q-options-preview">
                              ${q.options.map((opt, oi) => `
                                <div class="${q.answer === oi ? 'q-option-correct' : ''}">
                                  ${optLabels[oi] || oi + 1}. ${renderMath(opt)} ${q.answer === oi ? '✓' : ''}
                                </div>
                              `).join('')}
                            </div>
                          ` : ''}
                          ${q.type === 'tf' ? `<div class="text-success" style="font-size:0.82rem;margin-top:4px">ចម្លើយ៖ ${q.answer ? 'ត្រូវ' : 'ខុស'}</div>` : ''}
                          ${q.type === 'matching' && Array.isArray(q.pairs) ? `
                            <div class="text-muted" style="font-size:0.8rem;margin-top:4px">
                              ${q.pairs.map((pr) => `${renderMath(pr.left)} ⇄ ${renderMath(pr.right)}`).join(' • ')}
                            </div>
                          ` : ''}
                          ${q.answer && ['fill', 'short', 'essay', 'matching'].includes(q.type) ? `
                            <div class="text-success" style="font-size:0.82rem;margin-top:4px">ចម្លើយ៖ ${renderMath(String(q.answer).slice(0, 180))}${String(q.answer).length > 180 ? '...' : ''}</div>
                          ` : ''}
                        </div>
                        <div class="q-item-actions">
                          <button type="button" class="icon-btn sm bordered q-up" data-sidx="${sIdx}" data-qidx="${qIdx}" ${qIdx === 0 ? 'disabled' : ''} title="រំកិលឡើង"><span data-icon="arrowUp"></span></button>
                          <button type="button" class="icon-btn sm bordered q-down" data-sidx="${sIdx}" data-qidx="${qIdx}" ${qIdx === sec.questions.length - 1 ? 'disabled' : ''} title="រំកិលចុះ"><span data-icon="arrowDown"></span></button>
                          <button type="button" class="icon-btn sm bordered q-edit" data-sidx="${sIdx}" data-qidx="${qIdx}" title="កែសំណួរ"><span data-icon="edit"></span></button>
                          <button type="button" class="icon-btn sm bordered text-danger q-del" data-sidx="${sIdx}" data-qidx="${qIdx}" title="លុបសំណួរ"><span data-icon="trash"></span></button>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Metadata save helper
    const saveMeta = (silent = false) => {
      p.title = el.querySelector('#bm-title').value.trim() || p.title;
      p.subjectId = el.querySelector('#bm-subject').value;
      p.code = el.querySelector('#bm-code').value.trim();
      p.session = el.querySelector('#bm-session').value.trim();
      p.month = el.querySelector('#bm-month').value;
      p.academicYear = el.querySelector('#bm-year').value.trim();
      p.examDate = el.querySelector('#bm-date').value;
      p.lunarDate = el.querySelector('#bm-lunar').value.trim();
      p.duration = Number(el.querySelector('#bm-duration').value) || 60;
      p.shift = el.querySelector('#bm-shift').value.trim();
      p.version = el.querySelector('#bm-version').value.trim();
      p.gradeLevel = el.querySelector('#bm-grade').value.trim();
      p.track = el.querySelector('#bm-track').value.trim();
      const chosenStatus = el.querySelector('#bm-status').value;
      if (isSuperAdmin() || chosenStatus === 'draft' || chosenStatus === 'review') {
        p.status = chosenStatus;
        if (isSuperAdmin() && (chosenStatus === 'ready' || chosenStatus === 'archived')) {
          p.approvedBy = p.approvedBy || session.username;
          p.approvedAt = p.approvedAt || new Date().toISOString();
        } else if (isSuperAdmin() && (chosenStatus === 'draft' || chosenStatus === 'review')) {
          delete p.approvedBy;
          delete p.approvedAt;
        }
      }
      p.instructions = el.querySelector('#bm-inst').value.trim();
      p.showCandidateBox = el.querySelector('#bm-cand').checked;
      p.showSignatures = el.querySelector('#bm-sig').checked;
      p.showLogo = el.querySelector('#bm-logo').checked;
      p.useKhmerNumbers = el.querySelector('#bm-khnum').checked;
      p.updatedAt = new Date().toISOString();
      saveDB();
      if (!silent) {
        logActivity(`បានកែប្រែព័ត៌មានវិញ្ញាសា៖ ${p.title}`);
        showToast('បានរក្សាទុកព័ត៌មានវិញ្ញាសា!', 'success');
        renderBuilder(el);
        hydrateIcons(el);
      }
    };

    el.querySelector('#bm-date').onchange = (e) => {
      const m = D.getMonthFromIso(e.target.value);
      if (m) el.querySelector('#bm-month').value = m;
      saveMeta(true);
      renderBuilder(el);
      hydrateIcons(el);
    };
    el.querySelector('#bm-save-btn').onclick = () => saveMeta(false);
    el.querySelector('#b-back').onclick = () => { saveMeta(true); navigate('papers'); };
    el.querySelector('#b-print').onclick = () => { saveMeta(true); navigate('print', { paperId: p.id }); };
    const bApp = el.querySelector('#b-approve');
    if (bApp) bApp.onclick = () => { saveMeta(true); approvePaper(p.id); };
    const bUnapp = el.querySelector('#b-unapprove');
    if (bUnapp) bUnapp.onclick = () => { saveMeta(true); unapprovePaper(p.id); };

    el.querySelector('#b-shuffle').onclick = () => {
      confirmAction('ច្របល់សំណួរ', 'តើអ្នកចង់ច្របល់លំដាប់សំណួរ និងជម្រើស ក/ខ/គ/ឃ ក្នុងវិញ្ញាសានេះមែនទេ?', () => {
        p.sections.forEach((sec) => {
          sec.questions = shuffleArray(sec.questions);
          sec.questions.forEach((q) => { if (q.type === 'mcq') shuffleMcqOptions(q); });
        });
        p.updatedAt = new Date().toISOString();
        saveDB();
        logActivity(`បានច្របល់សំណួរក្នុងវិញ្ញាសា៖ ${p.title}`);
        showToast('បានច្របល់លំដាប់សំណួរ និងជម្រើសរួចរាល់!', 'success');
        renderBuilder(el);
        hydrateIcons(el);
      }, false);
    };

    el.querySelector('#b-add-section').onclick = () => {
      saveMeta(true);
      const num = p.sections.length + 1;
      p.sections.push({ id: D.uid('sec'), title: `ផ្នែកទី${D.toKhmerNum(num, p.useKhmerNumbers !== false)}៖ សំណួរបន្ថែម`, questions: [] });
      saveDB();
      renderBuilder(el);
      hydrateIcons(el);
    };

    el.querySelectorAll('.sec-title-inp').forEach((inp) => {
      inp.onchange = () => {
        p.sections[Number(inp.dataset.sidx)].title = inp.value.trim();
        p.updatedAt = new Date().toISOString();
        saveDB();
      };
    });
    el.querySelectorAll('.sec-del').forEach((btn) => {
      btn.onclick = () => {
        const sIdx = Number(btn.dataset.sidx);
        confirmAction('លុបផ្នែក', `តើអ្នកចង់លុប «${p.sections[sIdx].title}» និងសំណួរទាំងអស់ក្នុងផ្នែកនេះមែនទេ?`, () => {
          p.sections.splice(sIdx, 1);
          saveDB();
          renderBuilder(el);
          hydrateIcons(el);
        });
      };
    });
    el.querySelectorAll('.sec-add-q').forEach((btn) => {
      btn.onclick = () => {
        saveMeta(true);
        const sIdx = Number(btn.dataset.sidx);
        openQuestionEditorModal({
          subjectId: p.subjectId,
          allowSaveToBank: true,
          onSave: (q, saveToBank) => {
            p.sections[sIdx].questions.push(q);
            if (saveToBank) {
              const bankCopy = JSON.parse(JSON.stringify(q));
              bankCopy.id = D.uid('qb');
              bankCopy.subjectId = p.subjectId;
              bankCopy.createdBy = session ? session.username : 'admin';
              db.questionBank.unshift(bankCopy);
            }
            p.updatedAt = new Date().toISOString();
            saveDB();
            showToast('បានបន្ថែមសំណួរ!', 'success');
            renderBuilder(el);
            hydrateIcons(el);
          }
        });
      };
    });
    el.querySelectorAll('.sec-pick-bank').forEach((btn) => {
      btn.onclick = () => {
        saveMeta(true);
        openPickFromBankModal(p, Number(btn.dataset.sidx));
      };
    });
    el.querySelectorAll('.q-up').forEach((btn) => {
      btn.onclick = () => {
        const s = p.sections[Number(btn.dataset.sidx)];
        const i = Number(btn.dataset.qidx);
        if (i > 0) {
          [s.questions[i - 1], s.questions[i]] = [s.questions[i], s.questions[i - 1]];
          saveDB(); renderBuilder(el); hydrateIcons(el);
        }
      };
    });
    el.querySelectorAll('.q-down').forEach((btn) => {
      btn.onclick = () => {
        const s = p.sections[Number(btn.dataset.sidx)];
        const i = Number(btn.dataset.qidx);
        if (i < s.questions.length - 1) {
          [s.questions[i + 1], s.questions[i]] = [s.questions[i], s.questions[i + 1]];
          saveDB(); renderBuilder(el); hydrateIcons(el);
        }
      };
    });
    el.querySelectorAll('.q-edit').forEach((btn) => {
      btn.onclick = () => {
        const sIdx = Number(btn.dataset.sidx);
        const qIdx = Number(btn.dataset.qidx);
        const q = p.sections[sIdx].questions[qIdx];
        openQuestionEditorModal({
          question: q,
          subjectId: p.subjectId,
          allowSaveToBank: false,
          onSave: (updated) => {
            p.sections[sIdx].questions[qIdx] = updated;
            p.updatedAt = new Date().toISOString();
            saveDB();
            showToast('បានកែប្រែសំណួរ!', 'success');
            renderBuilder(el);
            hydrateIcons(el);
          }
        });
      };
    });
    el.querySelectorAll('.q-del').forEach((btn) => {
      btn.onclick = () => {
        const sIdx = Number(btn.dataset.sidx);
        const qIdx = Number(btn.dataset.qidx);
        p.sections[sIdx].questions.splice(qIdx, 1);
        saveDB();
        renderBuilder(el);
        hydrateIcons(el);
      };
    });
  }

  /* ---------- Question Editor Modal (shared between Builder & Bank) ---------- */
  function openQuestionEditorModal({ question = null, subjectId = null, allowSaveToBank = false, showSubjectSelect = false, onSave }) {
    const isNew = !question;
    const q = question ? JSON.parse(JSON.stringify(question)) : {
      id: D.uid(showSubjectSelect ? 'qb' : 'pq'),
      subjectId: subjectId || (db.subjects[0] && db.subjects[0].id) || '',
      type: 'mcq',
      difficulty: 'medium',
      points: 5,
      topic: '',
      text: '',
      options: ['', '', '', ''],
      answer: 0,
      lines: 3,
      pairs: [{ left: '', right: '' }, { left: '', right: '' }],
      image: '',
      explanation: ''
    };
    let currentImage = q.image || '';

    const renderTypeFields = (type) => {
      if (type === 'mcq') {
        const opts = Array.isArray(q.options) && q.options.length ? q.options : ['', '', '', ''];
        return `
          <div class="form-group">
            <label>ជម្រើសចម្លើយ (ជ្រើសរង្វង់មុខចម្លើយដែលត្រឹមត្រូវ • ចុច ∑ សម្រាប់រូបមន្ត)</label>
            <div id="qe-opts-list">
              ${opts.map((opt, idx) => `
                <div class="opt-editor-row">
                  <input type="radio" name="qe-correct" value="${idx}" ${Number(q.answer) === idx ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--success)" />
                  <input type="text" class="qe-opt-input" placeholder="ជម្រើស ${D.KHMER_OPTION_LABELS[idx] || idx + 1}" value="${D.escapeHtml(opt)}" />
                  <button type="button" class="mt-trigger-btn compact qe-opt-mt" title="បញ្ចូលរូបមន្ត MathType">∑ f(x)</button>
                  <button type="button" class="icon-btn sm text-danger qe-rm-opt" data-idx="${idx}" title="លុប"><span data-icon="x"></span></button>
                </div>
              `).join('')}
            </div>
            <button type="button" class="btn btn-outline btn-xs mt-1" id="qe-add-opt" style="align-self:flex-start"><span data-icon="plus"></span><span>បន្ថែមជម្រើស</span></button>
          </div>
        `;
      }
      if (type === 'tf') {
        return `
          <div class="form-group">
            <label>ចម្លើយត្រឹមត្រូវ</label>
            <div class="flex gap-3">
              <label class="checkbox-label"><input type="radio" name="qe-tf" value="true" ${q.answer !== false ? 'checked' : ''} /><span>ត្រូវ (True)</span></label>
              <label class="checkbox-label"><input type="radio" name="qe-tf" value="false" ${q.answer === false ? 'checked' : ''} /><span>ខុស (False)</span></label>
            </div>
          </div>
        `;
      }
      if (type === 'matching') {
        const pairs = Array.isArray(q.pairs) && q.pairs.length ? q.pairs : [{ left: '', right: '' }, { left: '', right: '' }];
        return `
          <div class="form-group">
            <label>គូពាក្យផ្គូផ្គង (ជួរ A និង ជួរ B)</label>
            <div id="qe-pairs-list">
              ${pairs.map((pr, idx) => `
                <div class="form-grid-2 mb-1 qe-pair-row">
                  <input type="text" class="qe-pair-left" placeholder="ជួរ A #${idx + 1}" value="${D.escapeHtml(pr.left)}" />
                  <input type="text" class="qe-pair-right" placeholder="ជួរ B #${idx + 1}" value="${D.escapeHtml(pr.right)}" />
                </div>
              `).join('')}
            </div>
            <button type="button" class="btn btn-outline btn-xs mt-1" id="qe-add-pair" style="align-self:flex-start"><span data-icon="plus"></span><span>បន្ថែមគូ</span></button>
          </div>
          <div class="form-group">
            <label>ចម្លើយផ្គូផ្គងត្រឹមត្រូវ (សម្រាប់អត្រាកំណែ)</label>
            <input type="text" id="qe-answer-text" value="${D.escapeHtml(typeof q.answer === 'string' ? q.answer : '')}" placeholder="ឧ. 1-ខ, 2-ក, 3-ឃ" />
          </div>
        `;
      }
      return `
        ${type === 'short' || type === 'essay' ? `
          <div class="form-group">
            <label>ចំនួនបន្ទាត់សម្រាប់សិស្សសរសេរចម្លើយ</label>
            <input type="number" id="qe-lines" min="0" max="20" value="${Number.isFinite(q.lines) ? q.lines : (type === 'essay' ? 5 : 3)}" />
          </div>
        ` : ''}
        <div class="form-group">
          <div class="flex items-center justify-between gap-2">
            <label class="m-0">ចម្លើយគំរូ / អត្រាកំណែ</label>
            <button type="button" class="mt-trigger-btn" id="qe-ans-mt" title="បញ្ចូលរូបមន្ត MathType">∑ MathType</button>
          </div>
          <textarea id="qe-answer-text" rows="2" placeholder="បញ្ចូលចម្លើយត្រឹមត្រូវសម្រាប់គ្រូ...">${D.escapeHtml(typeof q.answer === 'string' ? q.answer : '')}</textarea>
          <div id="qe-ans-preview" class="qe-live-preview ${typeof q.answer === 'string' && q.answer.includes('$') ? '' : 'hidden'}"></div>
        </div>
      `;
    };

    openModal({
      title: isNew ? 'បន្ថែមសំណួរថ្មី' : 'កែប្រែសំណួរ',
      size: 'lg',
      bodyHtml: `
        <div class="form-grid-3">
          ${showSubjectSelect ? `
            <div class="form-group">
              <label>មុខវិជ្ជា</label>
              <select id="qe-subject">
                ${db.subjects.map((s) => `<option value="${s.id}" ${q.subjectId === s.id ? 'selected' : ''}>${D.escapeHtml(s.name)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div class="form-group">
            <label>ប្រភេទសំណួរ</label>
            <select id="qe-type">
              ${Object.entries(D.QUESTION_TYPES).map(([k, v]) => `<option value="${k}" ${q.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>កម្រិតលំបាក</label>
            <select id="qe-diff">
              ${Object.entries(D.DIFFICULTIES).map(([k, v]) => `<option value="${k}" ${q.difficulty === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>ពិន្ទុ</label>
            <input type="number" id="qe-points" min="0" max="200" step="0.5" value="${q.points ?? 5}" />
          </div>
        </div>
        <div class="form-group">
          <label>មេរៀន / ប្រធានបទ (Topic)</label>
          <input type="text" id="qe-topic" value="${D.escapeHtml(q.topic || '')}" placeholder="ឧ. ពិជគណិត, វេយ្យាករណ៍, Networking..." />
        </div>
        <div class="form-group">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <label class="m-0">ខ្លឹមសារសំណួរ * <span class="text-muted" style="font-weight:400;font-size:0.78rem">(គាំទ្រ MathType / រូបមន្ត)</span></label>
            <button type="button" class="mt-trigger-btn" id="qe-text-mt" title="បើកកម្មវិធីសរសេររូបមន្ត គណិត/រូប/គីមី">∑ f(x) MathType</button>
          </div>
          <textarea id="qe-text" rows="3" placeholder="សរសេរសំណួរនៅទីនេះ... ឬចុច ∑ f(x) MathType ដើម្បីបញ្ចូលរូបមន្ត" required>${D.escapeHtml(q.text || '')}</textarea>
          <div id="qe-text-preview" class="qe-live-preview ${q.text && q.text.includes('$') ? '' : 'hidden'}"></div>
        </div>

        <div id="qe-type-fields">${renderTypeFields(q.type)}</div>

        <div class="form-group">
          <label>រូបភាពភ្ជាប់ (តារាង ដ្យាក្រាម សៀគ្វី...) — បើមាន</label>
          <div class="image-upload-box">
            <div id="qe-img-preview">${currentImage ? `<img src="${currentImage}" alt="preview" />` : ''}</div>
            <div class="flex justify-center gap-2 flex-wrap" style="justify-content:center">
              <label class="btn btn-outline btn-xs" style="cursor:pointer">
                <span data-icon="upload"></span><span>ជ្រើសរូបភាព</span>
                <input type="file" id="qe-img-file" accept="image/*" class="hidden" />
              </label>
              <button type="button" class="btn btn-soft-danger btn-xs ${currentImage ? '' : 'hidden'}" id="qe-img-clear">លុបរូបភាព</button>
            </div>
          </div>
        </div>

        <div class="form-group">
          <div class="flex items-center justify-between gap-2">
            <label class="m-0">ការពន្យល់បន្ថែម (បង្ហាញតែលើអត្រាកំណែ)</label>
            <button type="button" class="mt-trigger-btn" id="qe-exp-mt" title="បញ្ចូលរូបមន្ត MathType">∑ MathType</button>
          </div>
          <input type="text" id="qe-explain" value="${D.escapeHtml(q.explanation || '')}" placeholder="ស្រេចចិត្ត" />
          <div id="qe-exp-preview" class="qe-live-preview ${q.explanation && q.explanation.includes('$') ? '' : 'hidden'}"></div>
        </div>

        ${allowSaveToBank ? `
          <label class="checkbox-label">
            <input type="checkbox" id="qe-save-bank" checked />
            <span>រក្សាទុកច្បាប់ចម្លងមួយចូលទៅក្នុង «ឃ្លាំងសំណួរ» ផងដែរ</span>
          </label>
        ` : ''}
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="qe-cancel">បោះបង់</button>
        <button type="button" class="btn btn-primary" id="qe-save"><span data-icon="save"></span><span>រក្សាទុកសំណួរ</span></button>
      `,
      onOpen: (dialog) => {
        const typeFields = dialog.querySelector('#qe-type-fields');
        const currentSubjId = () => (showSubjectSelect ? dialog.querySelector('#qe-subject')?.value : q.subjectId) || subjectId;
        const bindPreview = (inpEl, prevEl) => {
          if (!inpEl || !prevEl) return;
          const sync = () => {
            const val = inpEl.value;
            if (val && val.includes('$')) {
              prevEl.classList.remove('hidden');
              prevEl.innerHTML = renderMath(val);
            } else {
              prevEl.classList.add('hidden');
              prevEl.innerHTML = '';
            }
          };
          sync();
          inpEl.addEventListener('input', sync);
        };

        // Main question & explanation MathType triggers + live previews
        bindPreview(dialog.querySelector('#qe-text'), dialog.querySelector('#qe-text-preview'));
        bindPreview(dialog.querySelector('#qe-explain'), dialog.querySelector('#qe-exp-preview'));
        const qMt = dialog.querySelector('#qe-text-mt');
        if (qMt) qMt.onclick = () => window.TQCMath && window.TQCMath.openEditor({ targetInput: dialog.querySelector('#qe-text'), initialTab: detectMathTab(currentSubjId()) });
        const eMt = dialog.querySelector('#qe-exp-mt');
        if (eMt) eMt.onclick = () => window.TQCMath && window.TQCMath.openEditor({ targetInput: dialog.querySelector('#qe-explain'), initialTab: detectMathTab(currentSubjId()) });

        const bindDynamic = () => {
          hydrateIcons(typeFields);
          bindPreview(typeFields.querySelector('#qe-answer-text'), typeFields.querySelector('#qe-ans-preview'));
          const ansMt = typeFields.querySelector('#qe-ans-mt');
          if (ansMt) ansMt.onclick = () => window.TQCMath && window.TQCMath.openEditor({ targetInput: typeFields.querySelector('#qe-answer-text'), initialTab: detectMathTab(currentSubjId()) });
          typeFields.querySelectorAll('.qe-opt-mt').forEach((btn) => {
            btn.onclick = () => {
              const inp = btn.closest('.opt-editor-row')?.querySelector('.qe-opt-input');
              if (inp && window.TQCMath) window.TQCMath.openEditor({ targetInput: inp, initialTab: detectMathTab(currentSubjId()) });
            };
          });
          const addOpt = typeFields.querySelector('#qe-add-opt');
          if (addOpt) {
            addOpt.onclick = () => {
              const list = typeFields.querySelector('#qe-opts-list');
              const idx = list.querySelectorAll('.opt-editor-row').length;
              const row = document.createElement('div');
              row.className = 'opt-editor-row';
              row.innerHTML = `
                <input type="radio" name="qe-correct" value="${idx}" style="width:18px;height:18px;accent-color:var(--success)" />
                <input type="text" class="qe-opt-input" placeholder="ជម្រើស ${D.KHMER_OPTION_LABELS[idx] || idx + 1}" />
                <button type="button" class="mt-trigger-btn compact qe-opt-mt" title="បញ្ចូលរូបមន្ត MathType">∑ f(x)</button>
                <button type="button" class="icon-btn sm text-danger qe-rm-opt"><span data-icon="x"></span></button>
              `;
              list.appendChild(row);
              hydrateIcons(row);
              row.querySelector('.qe-opt-mt').onclick = () => {
                const inp = row.querySelector('.qe-opt-input');
                if (inp && window.TQCMath) window.TQCMath.openEditor({ targetInput: inp, initialTab: detectMathTab(currentSubjId()) });
              };
              row.querySelector('.qe-rm-opt').onclick = () => row.remove();
            };
          }
          typeFields.querySelectorAll('.qe-rm-opt').forEach((b) => {
            b.onclick = () => {
              if (typeFields.querySelectorAll('.opt-editor-row').length > 2) b.closest('.opt-editor-row').remove();
            };
          });
          const addPair = typeFields.querySelector('#qe-add-pair');
          if (addPair) {
            addPair.onclick = () => {
              const list = typeFields.querySelector('#qe-pairs-list');
              const n = list.querySelectorAll('.qe-pair-row').length + 1;
              const row = document.createElement('div');
              row.className = 'form-grid-2 mb-1 qe-pair-row';
              row.innerHTML = `<input type="text" class="qe-pair-left" placeholder="ជួរ A #${n}" /><input type="text" class="qe-pair-right" placeholder="ជួរ B #${n}" />`;
              list.appendChild(row);
            };
          }
        };
        bindDynamic();

        dialog.querySelector('#qe-type').onchange = (e) => {
          q.type = e.target.value;
          typeFields.innerHTML = renderTypeFields(q.type);
          bindDynamic();
        };

        dialog.querySelector('#qe-img-file').onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          try {
            currentImage = await readAndResizeImage(file, 760, 520, 0.8);
            dialog.querySelector('#qe-img-preview').innerHTML = `<img src="${currentImage}" alt="preview" />`;
            dialog.querySelector('#qe-img-clear').classList.remove('hidden');
          } catch (err) {
            showToast('មិនអាចផ្ទុករូបភាពបានទេ!', 'error');
          }
        };
        dialog.querySelector('#qe-img-clear').onclick = () => {
          currentImage = '';
          dialog.querySelector('#qe-img-preview').innerHTML = '';
          dialog.querySelector('#qe-img-clear').classList.add('hidden');
        };

        dialog.querySelector('#qe-cancel').onclick = closeModal;
        dialog.querySelector('#qe-save').onclick = () => {
          const text = dialog.querySelector('#qe-text').value.trim();
          if (!text) { showToast('សូមបញ្ចូលខ្លឹមសារសំណួរ!', 'warning'); return; }
          const type = dialog.querySelector('#qe-type').value;
          const out = {
            id: q.id,
            subjectId: showSubjectSelect ? dialog.querySelector('#qe-subject').value : q.subjectId,
            type,
            difficulty: dialog.querySelector('#qe-diff').value,
            points: Number(dialog.querySelector('#qe-points').value) || 0,
            topic: dialog.querySelector('#qe-topic').value.trim(),
            text,
            image: currentImage,
            explanation: dialog.querySelector('#qe-explain').value.trim()
          };
          if (type === 'mcq') {
            const rows = [...typeFields.querySelectorAll('.opt-editor-row')];
            out.options = rows.map((r) => r.querySelector('.qe-opt-input').value.trim());
            let checkedIdx = rows.findIndex((r) => r.querySelector('input[type="radio"]').checked);
            out.answer = checkedIdx >= 0 ? checkedIdx : 0;
          } else if (type === 'tf') {
            const r = typeFields.querySelector('input[name="qe-tf"]:checked');
            out.answer = r ? r.value === 'true' : true;
          } else if (type === 'matching') {
            out.pairs = [...typeFields.querySelectorAll('.qe-pair-row')]
              .map((r) => ({ left: r.querySelector('.qe-pair-left').value.trim(), right: r.querySelector('.qe-pair-right').value.trim() }))
              .filter((pr) => pr.left || pr.right);
            out.answer = (typeFields.querySelector('#qe-answer-text')?.value || '').trim();
          } else {
            out.lines = Number(typeFields.querySelector('#qe-lines')?.value ?? 3);
            out.answer = (typeFields.querySelector('#qe-answer-text')?.value || '').trim();
          }
          const saveBank = allowSaveToBank ? dialog.querySelector('#qe-save-bank')?.checked : false;
          closeModal();
          onSave(out, saveBank);
        };
      }
    });
  }

  function openPickFromBankModal(paper, sIdx) {
    let filterSubj = paper.subjectId || '';
    let filterQ = '';
    const selected = new Set();

    const drawList = (dialog) => {
      const items = db.questionBank.filter((q) => {
        if (filterSubj && q.subjectId !== filterSubj) return false;
        if (filterQ && !`${q.text} ${q.topic}`.toLowerCase().includes(filterQ.toLowerCase())) return false;
        return true;
      });
      dialog.querySelector('#pb-list').innerHTML = items.length ? items.map((q) => {
        const qt = D.QUESTION_TYPES[q.type] || D.QUESTION_TYPES.short;
        const df = D.DIFFICULTIES[q.difficulty] || D.DIFFICULTIES.medium;
        return `
          <label class="log-item" style="cursor:pointer">
            <div class="flex gap-2 items-start flex-1">
              <input type="checkbox" class="pb-chk" value="${q.id}" ${selected.has(q.id) ? 'checked' : ''} style="margin-top:4px;accent-color:var(--primary)" />
              <div class="flex-1">
                <div class="flex gap-1 flex-wrap mb-1">
                  <span class="badge ${qt.badge}">${qt.short}</span>
                  <span class="badge ${df.badge}">${df.label}</span>
                  <span class="badge badge-muted">${q.points} ពិន្ទុ</span>
                </div>
                <div style="white-space:pre-wrap">${D.escapeHtml(q.text)}</div>
              </div>
            </div>
          </label>
        `;
      }).join('') : `<div class="empty-state" style="padding:24px"><p class="m-0">មិនមានសំណួរត្រូវគ្នាទេ</p></div>`;
      dialog.querySelectorAll('.pb-chk').forEach((chk) => {
        chk.onchange = () => {
          if (chk.checked) selected.add(chk.value);
          else selected.delete(chk.value);
          dialog.querySelector('#pb-count').textContent = selected.size;
        };
      });
    };

    openModal({
      title: 'ជ្រើសសំណួរពីឃ្លាំងសំណួរ',
      size: 'lg',
      bodyHtml: `
        <div class="form-grid-2 mb-2">
          <input type="search" id="pb-q" placeholder="ស្វែងរកសំណួរ..." />
          <select id="pb-subj">
            <option value="">-- មុខវិជ្ជាទាំងអស់ --</option>
            ${db.subjects.map((s) => `<option value="${s.id}" ${s.id === filterSubj ? 'selected' : ''}>${D.escapeHtml(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="log-list" id="pb-list" style="max-height:52vh;overflow-y:auto"></div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="pb-cancel">បោះបង់</button>
        <button type="button" class="btn btn-primary" id="pb-add">បញ្ចូល (<span id="pb-count">0</span>) សំណួរ</button>
      `,
      onOpen: (dialog) => {
        drawList(dialog);
        dialog.querySelector('#pb-subj').onchange = (e) => { filterSubj = e.target.value; drawList(dialog); };
        dialog.querySelector('#pb-q').oninput = (e) => { filterQ = e.target.value; drawList(dialog); };
        dialog.querySelector('#pb-cancel').onclick = closeModal;
        dialog.querySelector('#pb-add').onclick = () => {
          if (!selected.size) { showToast('សូមធីកជ្រើសយ៉ាងតិច ១ សំណួរ', 'warning'); return; }
          selected.forEach((id) => {
            const src = db.questionBank.find((x) => x.id === id);
            if (src) {
              const copy = JSON.parse(JSON.stringify(src));
              copy.id = D.uid('pq');
              paper.sections[sIdx].questions.push(copy);
            }
          });
          paper.updatedAt = new Date().toISOString();
          saveDB();
          closeModal();
          showToast(`បានបញ្ចូល ${selected.size} សំណួរទៅក្នុងវិញ្ញាសា!`, 'success');
          renderBuilder(document.getElementById('main-content'));
          hydrateIcons(document.getElementById('main-content'));
        };
      }
    });
  }

  /* ==========================================================================
     VIEW 4: QUESTION BANK
     ========================================================================== */
  function renderBank(el) {
    setTopbar('ឃ្លាំងសំណួរតាមមុខវិជ្ជា', 'រក្សាទុក និងប្រើប្រាស់សំណួរឡើងវិញសម្រាប់បង្កើតវិញ្ញាសារហ័ស');
    const f = state.filters.bank;
    const filtered = db.questionBank.filter((q) => {
      if (f.subjectId && q.subjectId !== f.subjectId) return false;
      if (f.type && q.type !== f.type) return false;
      if (f.difficulty && q.difficulty !== f.difficulty) return false;
      if (f.q) {
        const hay = `${q.text} ${q.topic} ${q.answer || ''}`.toLowerCase();
        if (!hay.includes(f.q.toLowerCase())) return false;
      }
      return true;
    });

    el.innerHTML = `
      <div class="toolbar">
        <div class="flex gap-2 flex-wrap">
          ${isAdmin() ? `
            <button type="button" class="btn btn-primary" id="bank-add-btn">
              <span data-icon="plus"></span><span>បន្ថែមសំណួរថ្មី</span>
            </button>
          ` : ''}
          <button type="button" class="btn btn-outline" id="bank-csv-btn">
            <span data-icon="download"></span><span>នាំចេញ Excel (.CSV)</span>
          </button>
        </div>
        <span class="text-muted" style="font-size:0.86rem">សរុប ${filtered.length} / ${db.questionBank.length} សំណួរ</span>
      </div>

      <div class="filter-bar">
        <div class="input-icon-wrap">
          <span class="input-icon" data-icon="search"></span>
          <input type="search" id="bf-q" placeholder="ស្វែងរកខ្លឹមសារសំណួរ ឬមេរៀន..." value="${D.escapeHtml(f.q)}" />
        </div>
        <select id="bf-subject">
          <option value="">-- មុខវិជ្ជាទាំងអស់ --</option>
          ${db.subjects.map((s) => `<option value="${s.id}" ${f.subjectId === s.id ? 'selected' : ''}>${D.escapeHtml(s.name)}</option>`).join('')}
        </select>
        <select id="bf-type">
          <option value="">-- ប្រភេទទាំងអស់ --</option>
          ${Object.entries(D.QUESTION_TYPES).map(([k, v]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
        <select id="bf-diff">
          <option value="">-- កម្រិតលំបាកទាំងអស់ --</option>
          ${Object.entries(D.DIFFICULTIES).map(([k, v]) => `<option value="${k}" ${f.difficulty === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
      </div>

      <div class="card">
        <div class="table-wrap">
          ${filtered.length ? `
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:45%">សំណួរ</th>
                  <th>មុខវិជ្ជា</th>
                  <th>ប្រភេទ</th>
                  <th>កម្រិត</th>
                  <th>ពិន្ទុ</th>
                  ${isAdmin() ? `<th class="text-right">សកម្មភាព</th>` : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered.map((q) => {
                  const s = getSubject(q.subjectId);
                  const qt = D.QUESTION_TYPES[q.type] || D.QUESTION_TYPES.short;
                  const df = D.DIFFICULTIES[q.difficulty] || D.DIFFICULTIES.medium;
                  return `
                    <tr>
                      <td>
                        <div style="white-space:pre-wrap;font-weight:500">${renderMath(q.text)}</div>
                        ${q.topic ? `<div class="text-muted" style="font-size:0.78rem">ប្រធានបទ៖ ${D.escapeHtml(q.topic)}</div>` : ''}
                      </td>
                      <td><span style="color:${s ? s.color : ''};font-weight:600">${D.escapeHtml(s ? s.name : '-')}</span></td>
                      <td><span class="badge ${qt.badge}">${qt.short}</span></td>
                      <td><span class="badge ${df.badge}">${df.label}</span></td>
                      <td><strong>${q.points}</strong></td>
                      ${isAdmin() ? `
                        <td class="text-right">
                          <div class="flex justify-end gap-1">
                            ${canEditQuestion(q) ? `
                              <button type="button" class="btn btn-outline btn-xs qb-edit" data-id="${q.id}"><span data-icon="edit"></span></button>
                              <button type="button" class="btn btn-soft-danger btn-xs qb-del" data-id="${q.id}"><span data-icon="trash"></span></button>
                            ` : `<span class="text-muted" style="font-size:0.75rem">${D.escapeHtml(q.createdBy || 'admin')}</span>`}
                          </div>
                        </td>
                      ` : ''}
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          ` : `<div class="empty-state"><span data-icon="database"></span><h4>មិនមានសំណួរត្រូវគ្នាទេ</h4><p>បន្ថែមសំណួរថ្មីដើម្បីងាយស្រួលបង្កើតវិញ្ញាសា។</p></div>`}
        </div>
      </div>
    `;

    const addBtn = el.querySelector('#bank-add-btn');
    if (addBtn) {
      addBtn.onclick = () => openQuestionEditorModal({
        subjectId: f.subjectId || db.subjects[0]?.id,
        showSubjectSelect: true,
        onSave: (q) => {
          q.createdBy = session ? session.username : 'admin';
          db.questionBank.unshift(q);
          saveDB();
          logActivity(`បានបន្ថែមសំណួរចូលឃ្លាំង៖ ${q.text.slice(0, 40)}...`);
          showToast('បានបន្ថែមសំណួរចូលឃ្លាំង!', 'success');
          renderBank(el); hydrateIcons(el); updateNavBadges();
        }
      });
    }
    el.querySelector('#bank-csv-btn').onclick = () => {
      const rows = [['មុខវិជ្ជា', 'ប្រភេទ', 'កម្រិត', 'ប្រធានបទ', 'ពិន្ទុ', 'សំណួរ', 'ជម្រើស', 'ចម្លើយ']];
      filtered.forEach((q) => {
        const s = getSubject(q.subjectId);
        const ans = q.type === 'mcq' && Array.isArray(q.options) ? q.options[q.answer] : (q.type === 'tf' ? (q.answer ? 'ត្រូវ' : 'ខុស') : (q.answer || ''));
        rows.push([s ? s.name : '', q.type, q.difficulty, q.topic || '', q.points, q.text, (q.options || []).join(' | '), ans]);
      });
      D.exportCsv(rows, `TQC-QuestionBank-${new Date().toISOString().slice(0, 10)}.csv`);
      showToast('បានទាញយកឯកសារ CSV រួចរាល់!', 'success');
    };

    const qInp = el.querySelector('#bf-q');
    qInp.oninput = (e) => {
      state.filters.bank.q = e.target.value;
      const pos = e.target.selectionStart;
      renderBank(el); hydrateIcons(el);
      const next = el.querySelector('#bf-q');
      next.focus(); next.setSelectionRange(pos, pos);
    };
    el.querySelector('#bf-subject').onchange = (e) => { state.filters.bank.subjectId = e.target.value; renderBank(el); hydrateIcons(el); };
    el.querySelector('#bf-type').onchange = (e) => { state.filters.bank.type = e.target.value; renderBank(el); hydrateIcons(el); };
    el.querySelector('#bf-diff').onchange = (e) => { state.filters.bank.difficulty = e.target.value; renderBank(el); hydrateIcons(el); };

    el.querySelectorAll('.qb-edit').forEach((b) => {
      b.onclick = () => {
        const idx = db.questionBank.findIndex((x) => x.id === b.dataset.id);
        if (idx < 0) return;
        if (!canEditQuestion(db.questionBank[idx])) {
          showToast('អ្នកមិនមានសិទ្ធិកែប្រែសំណួររបស់អ្នកប្រើផ្សេងទេ!', 'warning');
          return;
        }
        openQuestionEditorModal({
          question: db.questionBank[idx],
          showSubjectSelect: true,
          onSave: (updated) => {
            updated.createdBy = db.questionBank[idx].createdBy || 'admin';
            db.questionBank[idx] = updated;
            saveDB();
            showToast('បានកែប្រែសំណួរ!', 'success');
            renderBank(el); hydrateIcons(el);
          }
        });
      };
    });
    el.querySelectorAll('.qb-del').forEach((b) => {
      b.onclick = () => {
        const target = db.questionBank.find((x) => x.id === b.dataset.id);
        if (!target) return;
        if (!canEditQuestion(target)) {
          showToast('អ្នកមិនមានសិទ្ធិលុបសំណួររបស់អ្នកប្រើផ្សេងទេ!', 'warning');
          return;
        }
        confirmAction('លុបសំណួរ', 'តើអ្នកចង់លុបសំណួរនេះចេញពីឃ្លាំងសំណួរមែនទេ?', () => {
          db.questionBank = db.questionBank.filter((x) => x.id !== b.dataset.id);
          saveDB();
          showToast('បានលុបសំណួរ!', 'success');
          renderBank(el); hydrateIcons(el); updateNavBadges();
        });
      };
    });
  }

  /* ==========================================================================
     VIEW 5: SUBJECTS MANAGEMENT
     ========================================================================== */
  function renderSubjects(el) {
    setTopbar('គ្រប់គ្រងមុខវិជ្ជា', 'បន្ថែម ឬកែប្រែមុខវិជ្ជា និងរយៈពេលប្រឡងលំនាំដើម');
    el.innerHTML = `
      <div class="toolbar">
        <div>
          ${isSuperAdmin() ? `
            <button type="button" class="btn btn-primary" id="subj-add-btn">
              <span data-icon="plus"></span><span>បន្ថែមមុខវិជ្ជាថ្មី</span>
            </button>
          ` : ''}
        </div>
        <span class="text-muted">សរុប ${db.subjects.length} មុខវិជ្ជា</span>
      </div>

      <div class="subjects-grid">
        ${db.subjects.map((s) => {
          const pCnt = db.papers.filter((p) => p.subjectId === s.id).length;
          const qCnt = db.questionBank.filter((q) => q.subjectId === s.id).length;
          return `
            <div class="subject-card">
              <div class="flex items-center gap-3">
                <div class="subject-dot" style="background:${s.color}">${D.escapeHtml(s.code.slice(0, 4))}</div>
                <div class="flex-1" style="min-width:0">
                  <div class="font-bold" style="font-size:1.02rem">${D.escapeHtml(s.name)}</div>
                  <div class="text-muted" style="font-size:0.82rem">${D.escapeHtml(s.nameEn || '')}</div>
                </div>
              </div>
              <div class="text-secondary" style="font-size:0.84rem">
                <div>កម្រិត៖ ${D.escapeHtml(s.level || '-')}</div>
                <div>រយៈពេលប្រឡងលំនាំដើម៖ ${s.defaultDuration || 60} នាទី</div>
              </div>
              <div class="flex gap-2">
                <span class="badge badge-primary">${pCnt} វិញ្ញាសា</span>
                <span class="badge badge-muted">${qCnt} សំណួរ</span>
              </div>
              <div class="flex justify-between gap-2 pt-2" style="border-top:1px solid var(--border);padding-top:10px">
                <button type="button" class="btn btn-outline btn-xs s-view-papers" data-id="${s.id}">មើលវិញ្ញាសា →</button>
                ${isSuperAdmin() ? `
                  <div class="flex gap-1">
                    <button type="button" class="icon-btn sm bordered s-edit" data-id="${s.id}" title="កែប្រែ"><span data-icon="edit"></span></button>
                    <button type="button" class="icon-btn sm bordered text-danger s-del" data-id="${s.id}" title="លុប"><span data-icon="trash"></span></button>
                  </div>
                ` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const addBtn = el.querySelector('#subj-add-btn');
    if (addBtn) addBtn.onclick = () => openSubjectModal();
    el.querySelectorAll('.s-view-papers').forEach((b) => {
      b.onclick = () => {
        state.filters.papers.subjectId = b.dataset.id;
        navigate('papers');
      };
    });
    el.querySelectorAll('.s-edit').forEach((b) => (b.onclick = () => openSubjectModal(getSubject(b.dataset.id))));
    el.querySelectorAll('.s-del').forEach((b) => {
      b.onclick = () => {
        const s = getSubject(b.dataset.id);
        if (!s) return;
        confirmAction('លុបមុខវិជ្ជា', `តើអ្នកចង់លុបមុខវិជ្ជា «${s.name}» មែនទេ?`, () => {
          db.subjects = db.subjects.filter((x) => x.id !== s.id);
          saveDB();
          logActivity(`បានលុបមុខវិជ្ជា៖ ${s.name}`);
          showToast('បានលុបមុខវិជ្ជា!', 'success');
          renderSubjects(el); hydrateIcons(el); updateNavBadges();
        });
      };
    });
  }

  function openSubjectModal(subj = null) {
    const isNew = !subj;
    const s = subj || { id: D.uid('subj'), code: '', name: '', nameEn: '', color: '#2563eb', level: '', defaultDuration: 60 };
    openModal({
      title: isNew ? 'បន្ថែមមុខវិជ្ជាថ្មី' : 'កែប្រែមុខវិជ្ជា',
      size: 'sm',
      bodyHtml: `
        <div class="form-grid-2">
          <div class="form-group">
            <label>កូដមុខវិជ្ជា *</label>
            <input type="text" id="sm-code" value="${D.escapeHtml(s.code)}" placeholder="ឧ. BIO, CHEM" required />
          </div>
          <div class="form-group">
            <label>ពណ៌សម្គាល់</label>
            <input type="color" id="sm-color" value="${s.color || '#2563eb'}" style="height:40px;padding:3px" />
          </div>
        </div>
        <div class="form-group">
          <label>ឈ្មោះមុខវិជ្ជា (ភាសាខ្មែរ) *</label>
          <input type="text" id="sm-name" value="${D.escapeHtml(s.name)}" required />
        </div>
        <div class="form-group">
          <label>ឈ្មោះជាភាសាអង់គ្លេស</label>
          <input type="text" id="sm-en" value="${D.escapeHtml(s.nameEn || '')}" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>ថ្នាក់ / កម្រិត</label>
            <select id="sm-level">
              ${[...new Set([...D.GRADE_LEVELS, ...(s.level ? [s.level] : [])])].map((g) => `<option value="${D.escapeHtml(g)}" ${s.level === g ? 'selected' : ''}>${D.escapeHtml(g)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>រយៈពេលលំនាំដើម(នាទី)</label>
            <input type="number" id="sm-dur" min="10" max="300" value="${s.defaultDuration || 60}" />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="sm-cancel">បោះបង់</button>
        <button type="button" class="btn btn-primary" id="sm-save"><span data-icon="save"></span><span>រក្សាទុក</span></button>
      `,
      onOpen: () => {
        document.getElementById('sm-cancel').onclick = closeModal;
        document.getElementById('sm-save').onclick = () => {
          const code = document.getElementById('sm-code').value.trim().toUpperCase();
          const name = document.getElementById('sm-name').value.trim();
          if (!code || !name) { showToast('សូមបញ្ចូលកូដ និងឈ្មោះមុខវិជ្ជា!', 'warning'); return; }
          s.code = code;
          s.name = name;
          s.nameEn = document.getElementById('sm-en').value.trim();
          s.color = document.getElementById('sm-color').value;
          s.level = document.getElementById('sm-level').value.trim();
          s.defaultDuration = Number(document.getElementById('sm-dur').value) || 60;
          if (isNew) {
            db.subjects.push(s);
            logActivity(`បានបន្ថែមមុខវិជ្ជាថ្មី៖ ${s.name}`);
          } else {
            logActivity(`បានកែប្រែមុខវិជ្ជា៖ ${s.name}`);
          }
          saveDB();
          closeModal();
          showToast('បានរក្សាទុកមុខវិជ្ជា!', 'success');
          renderCurrentView();
        };
      }
    });
  }

  /* ==========================================================================
     VIEW 6: BATCH UPDATE DATE / SESSION / MONTH
     ========================================================================== */
  function renderBatchEditor(el) {
    setTopbar('កែប្រែកាលបរិច្ឆេទ សម័យ និងខែប្រឡងរួម', 'កែប្រែវិញ្ញាសាច្រើនមុខវិជ្ជាក្នុងពេលតែមួយយ៉ាងរហ័ស');
    const today = new Date().toISOString().slice(0, 10);
    const defaultMonth = D.getMonthFromIso(today);

    el.innerHTML = `
      <div class="card mb-3">
        <div class="card-header">
          <h3>កំណត់តម្លៃថ្មីសម្រាប់វិញ្ញាសាដែលបានធីក</h3>
          <span class="badge badge-primary">បានជ្រើស ${state.batchSelected.size} / ${db.papers.length} វិញ្ញាសា</span>
        </div>
        <div class="card-body">
          <div class="form-grid-4">
            <div class="form-group">
              <label class="checkbox-label"><input type="checkbox" id="ba-upd-date" checked /><span>កាលបរិច្ឆេទប្រឡងថ្មី</span></label>
              <input type="date" id="ba-date" value="${today}" />
            </div>
            <div class="form-group">
              <label class="checkbox-label"><input type="checkbox" id="ba-upd-session" checked /><span>ប្រឡងថ្មី</span></label>
              <select id="ba-session">
                ${D.EXAM_SESSIONS.map((s) => `<option value="${D.escapeHtml(s)}" ${s === 'ប្រឡងប្រចាំខែ' ? 'selected' : ''}>${D.escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="checkbox-label"><input type="checkbox" id="ba-upd-month" checked /><span>ខែដែលតេស្តថ្មី</span></label>
              <select id="ba-month">
                ${D.KHMER_MONTHS.map((m) => `<option value="${m}" ${m === defaultMonth ? 'selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="checkbox-label"><input type="checkbox" id="ba-upd-status" /><span>ស្ថានភាពថ្មី</span></label>
              <select id="ba-status">
                ${Object.entries(D.PAPER_STATUSES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="checkbox-label"><input type="checkbox" id="ba-upd-lunar" /><span>កាលបរិច្ឆេទចន្ទគតិខ្មែរថ្មី (ស្រេចចិត្ត)</span></label>
            <input type="text" id="ba-lunar" placeholder="ឧ. ថ្ងៃចន្ទ ៤រោច ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០" />
          </div>
          <div class="flex gap-2 flex-wrap">
            <button type="button" class="btn btn-primary" id="ba-apply">
              <span data-icon="check"></span><span>អនុវត្តការកែប្រែលើវិញ្ញាសាដែលបានជ្រើស</span>
            </button>
            <button type="button" class="btn btn-outline" id="ba-select-all">ជ្រើសទាំងអស់</button>
            <button type="button" class="btn btn-ghost" id="ba-clear-all">ដកជម្រើសទាំងអស់</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:44px"><input type="checkbox" id="ba-head-chk" ${state.batchSelected.size === db.papers.length && db.papers.length > 0 ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--primary)" /></th>
                <th>វិញ្ញាសា / មុខវិជ្ជា</th>
                <th>ប្រឡងបច្ចុប្បន្ន</th>
                <th>ខែបច្ចុប្បន្ន</th>
                <th>កាលបរិច្ឆេទបច្ចុប្បន្ន</th>
                <th>ស្ថានភាព</th>
              </tr>
            </thead>
            <tbody>
              ${db.papers.map((p) => {
                const s = getSubject(p.subjectId);
                const checked = state.batchSelected.has(p.id);
                const st = D.PAPER_STATUSES[p.status] || D.PAPER_STATUSES.draft;
                return `
                  <tr class="${checked ? 'batch-row-selected' : ''}">
                    <td><input type="checkbox" class="ba-row-chk" value="${p.id}" ${checked ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--primary)" /></td>
                    <td>
                      <div class="font-bold">${D.escapeHtml(p.title)}</div>
                      <div class="text-muted" style="font-size:0.78rem">${D.escapeHtml(s ? s.name : '-')} • ${D.escapeHtml(p.code || '')}</div>
                    </td>
                    <td>${D.escapeHtml(p.session || '-')}</td>
                    <td>ខែ${D.escapeHtml(p.month || '-')}</td>
                    <td>${D.escapeHtml(p.examDate || '-')}</td>
                    <td><span class="badge ${st.badge}">${st.label}</span></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelector('#ba-date').onchange = (e) => {
      const m = D.getMonthFromIso(e.target.value);
      if (m) el.querySelector('#ba-month').value = m;
    };
    el.querySelector('#ba-select-all').onclick = () => {
      db.papers.forEach((p) => state.batchSelected.add(p.id));
      renderBatchEditor(el); hydrateIcons(el);
    };
    el.querySelector('#ba-clear-all').onclick = () => {
      state.batchSelected.clear();
      renderBatchEditor(el); hydrateIcons(el);
    };
    el.querySelector('#ba-head-chk').onchange = (e) => {
      if (e.target.checked) db.papers.forEach((p) => state.batchSelected.add(p.id));
      else state.batchSelected.clear();
      renderBatchEditor(el); hydrateIcons(el);
    };
    el.querySelectorAll('.ba-row-chk').forEach((chk) => {
      chk.onchange = () => {
        if (chk.checked) state.batchSelected.add(chk.value);
        else state.batchSelected.delete(chk.value);
        renderBatchEditor(el); hydrateIcons(el);
      };
    });
    el.querySelector('#ba-apply').onclick = () => {
      if (!state.batchSelected.size) { showToast('សូមធីកជ្រើសយ៉ាងតិច ១ វិញ្ញាសា!', 'warning'); return; }
      const uDate = el.querySelector('#ba-upd-date').checked;
      const uSess = el.querySelector('#ba-upd-session').checked;
      const uMonth = el.querySelector('#ba-upd-month').checked;
      const uStatus = el.querySelector('#ba-upd-status').checked;
      const uLunar = el.querySelector('#ba-upd-lunar').checked;

      let count = 0;
      db.papers.forEach((p) => {
        if (!state.batchSelected.has(p.id)) return;
        if (uDate) p.examDate = el.querySelector('#ba-date').value;
        if (uSess) p.session = el.querySelector('#ba-session').value.trim();
        if (uMonth) p.month = el.querySelector('#ba-month').value;
        if (uStatus) p.status = el.querySelector('#ba-status').value;
        if (uLunar) p.lunarDate = el.querySelector('#ba-lunar').value.trim();
        p.updatedAt = new Date().toISOString();
        count += 1;
      });
      saveDB();
      logActivity(`បានកែប្រែកាលបរិច្ឆេទ/សម័យ/ខែរួមលើ ${count} វិញ្ញាសា`);
      showToast(`បានកែប្រែជោគជ័យលើ ${count} វិញ្ញាសា!`, 'success');
      renderBatchEditor(el); hydrateIcons(el);
    };
  }

  /* ==========================================================================
     VIEW 7: PRINT STUDIO & A4 PDF EXPORT
     ========================================================================== */
  function buildExamPaperHtml(paper, mode = 'exam', opts = {}) {
    const s = db.settings;
    const subj = getSubject(paper.subjectId);
    const useKh = opts.useKhmerNumbers !== undefined ? opts.useKhmerNumbers : (paper.useKhmerNumbers !== false);
    const fmtN = (n) => D.toKhmerNum(n, useKh);
    const optLabels = useKh ? D.KHMER_OPTION_LABELS : D.LATIN_OPTION_LABELS;
    const stats = getPaperStats(paper);
    const optionCols = opts.optionCols || 2;
    const font = s.paperFont || '"Battambang", "Khmer OS Battambang", serif';
    const fontSize = s.paperFontSize || 11;

    const headerStyle = opts.headerStyle || s.headerStyle || 'moeys_exam';

    const buildMoeysSessionLine = () => {
      let dayPart = `<span class="moeys-dot-inline"></span>`;
      let monthStr = paper.month ? D.escapeHtml(paper.month) : '';
      let yearStr = '';
      if (paper.examDate) {
        const parts = paper.examDate.split('-').map(Number);
        if (parts.length === 3 && !parts.some(isNaN)) {
          const [y, m, d] = parts;
          yearStr = fmtN(y);
          if (!monthStr) monthStr = D.escapeHtml(D.KHMER_MONTHS[m - 1] || '');
          dayPart = `<span class="moeys-value-moul" style="margin:0 4px">${fmtN(d)}</span>`;
        }
      }
      return `${dayPart} <span class="moeys-value-moul">${monthStr}${yearStr ? ' ' + yearStr : ''}</span>`;
    };

    const headerHtml = headerStyle === 'moeys_exam' ? `
      <div class="moeys-header-grid">
        <div class="moeys-left">
          <div class="moeys-row">
            <span class="moeys-label">មណ្ឌលប្រឡង៖</span>
            ${s.examCenter
              ? `<span class="moeys-value-normal" style="border-bottom:1.2px dotted #444;flex:1;padding-left:4px">${D.escapeHtml(s.examCenter)}</span>`
              : `<span class="moeys-dot-fill"></span>`}
          </div>
          <div class="moeys-row">
            <span class="moeys-label">លេខបន្ទប់៖</span>
            <span class="moeys-dot-fill" style="max-width:80px"></span>
            <span class="moeys-label" style="margin-left:4px">លេខតុ៖</span>
            <span class="moeys-dot-fill"></span>
          </div>
          <div class="moeys-row">
            <span class="moeys-label">ឈ្មោះបេក្ខជន៖</span>
            <span class="moeys-dot-fill"></span>
          </div>
          <div class="moeys-row">
            <span class="moeys-label">ហត្ថលេខាបេក្ខជន៖</span>
            <span class="moeys-dot-fill"></span>
          </div>
        </div>

        <div class="moeys-right">
          <div class="moeys-right-title">
            ${(() => {
              const sess = (paper.session || 'ប្រឡងឆមាសលើកទី១').trim();
              const m = (paper.month || '').trim();
              const sessText = (m && sess.includes('ប្រចាំខែ') && !sess.includes(m)) ? `${sess}${m}` : sess;
              return `${D.escapeHtml(sessText)}${paper.gradeLevel ? ` ${D.escapeHtml(paper.gradeLevel)}` : ''}`;
            })()}
          </div>
          <div class="moeys-row">
            <span class="moeys-label">សម័យប្រឡង៖</span>
            ${buildMoeysSessionLine()}
          </div>
          <div class="moeys-row" style="white-space:normal">
            <span class="moeys-label">វិញ្ញាសា៖</span>
            <span class="moeys-value-moul" style="margin-left:4px">${D.escapeHtml(subj ? subj.name : paper.title || '-')}</span>
            ${paper.track ? `<span class="moeys-value-normal" style="margin-left:4px">( ${D.escapeHtml(paper.track)} )</span>` : ''}
          </div>
          <div class="moeys-row">
            <span class="moeys-label">រយៈពេល៖</span>
            <span class="moeys-value-moul" style="margin-left:4px">${fmtN(paper.duration || 60)}នាទី</span>
          </div>
          <div class="moeys-row">
            <span class="moeys-label">ពិន្ទុ៖</span>
            <span class="moeys-value-moul" style="margin-left:4px">${fmtN(stats.totalPoints)} ពិន្ទុ</span>
          </div>
        </div>
      </div>

      ${mode === 'key' ? `<div style="text-align:center;margin:4px 0"><div class="answer-key-stamp">★ អត្រាកំណែ (សម្រាប់គ្រូបង្រៀន) ★</div></div>` : ''}
      ${mode === 'sheet' ? `<div style="text-align:center;margin:4px 0"><div class="answer-key-stamp" style="border-color:#1e3a8a;color:#1e3a8a">ក្រដាសចម្លើយបេក្ខជន (ANSWER SHEET)</div></div>` : ''}
      <div class="moeys-sub-heading">ប្រធាន៖</div>
    ` : headerStyle === 'moeys_boxed' ? (() => {
      const sessRaw = (paper.session || '').trim();
      const monthRaw = (paper.month || '').trim();
      const sessFull = (monthRaw && sessRaw.includes('ប្រចាំខែ') && !sessRaw.includes(monthRaw)) ? `${sessRaw}${monthRaw}` : sessRaw;
      const examLabel = sessFull.replace(/^ប្រឡង\s*/, '');
      const subjName = subj ? subj.name : (paper.title || '');
      const gradeNum = (paper.gradeLevel || '').replace(/^ថ្នាក់ទី\s*/, '').trim();
      let sessionText = '';
      if (paper.examDate) {
        const parts = paper.examDate.split('-').map(Number);
        if (parts.length === 3 && !parts.some(isNaN)) {
          const [y, m, d] = parts;
          const mName = monthRaw || D.KHMER_MONTHS[m - 1] || '';
          sessionText = `${fmtN(d)} ${mName ? mName + ' ' : ''}${fmtN(y)}`.trim();
        }
      } else if (monthRaw) {
        sessionText = monthRaw;
      }
      const centerText = (s.examCenter || '').trim();
      const scissorsSvg = `<svg class="mbx-cut-icon" viewBox="0 0 24 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="4.5" cy="4.5" r="2.6"/><circle cx="4.5" cy="13.5" r="2.6"/><line x1="6.7" y1="6.1" x2="21.5" y2="14.5"/><line x1="6.7" y1="11.9" x2="21.5" y2="3.5"/></svg>`;
      return `
      <div class="mbx-header">
        <div class="mbx-frame">
          <div class="mbx-ministry">${D.escapeHtml(s.orgLine1 || 'ក្រសួងអប់រំ យុវជន និងកីឡា')}</div>
          <div class="mbx-row">
            <div class="mbx-field" style="flex:1.25">
              <span class="mbx-label">ប្រឡង</span>
              <span class="mbx-dots ${examLabel ? '' : 'empty'}">${D.escapeHtml(examLabel)}</span>
            </div>
            <div class="mbx-field" style="flex:0.95">
              <span class="mbx-label">មុខវិជ្ជា:</span>
              <span class="mbx-dots ${subjName ? '' : 'empty'}">${D.escapeHtml(subjName)}</span>
            </div>
            <div class="mbx-field" style="flex:0.55">
              <span class="mbx-label">ថ្នាក់ទី</span>
              <span class="mbx-dots ${gradeNum ? '' : 'empty'}" style="text-align:center">${D.escapeHtml(gradeNum)}</span>
            </div>
            <div class="mbx-field" style="flex:0 0 138px">
              <span class="mbx-moul-label">បន្ទប់លេខ:</span>
              <span class="mbx-dots empty"></span>
            </div>
          </div>

          <div class="mbx-row">
            <div class="mbx-field" style="flex:1">
              <span class="mbx-label">សម័យប្រឡង:</span>
              <span class="mbx-line ${sessionText ? '' : 'empty'}" style="max-width:210px">${D.escapeHtml(sessionText)}</span>
            </div>
            <div class="mbx-field" style="flex:0 0 138px">
              <span class="mbx-moul-label">តុលេខ:</span>
              <span class="mbx-dots empty"></span>
            </div>
          </div>

          <div class="mbx-row" style="margin-top:4px">
            <span class="mbx-label mbx-invig-head">អនុរក្ស</span>
            <div class="mbx-field" style="flex:1.35">
              <span class="mbx-label">គោត្តនាម នាម:</span>
              <span class="mbx-line empty"></span>
            </div>
            <div class="mbx-field" style="flex:0.95">
              <span class="mbx-label">មណ្ឌលប្រឡង:</span>
              <span class="mbx-line ${centerText ? '' : 'empty'}">${D.escapeHtml(centerText)}</span>
            </div>
          </div>

          <div class="mbx-lower-grid">
            <div class="mbx-lower-left">
              <div class="mbx-row" style="margin-bottom:0">
                <div class="mbx-field mbx-invig-field">
                  <span class="mbx-label">${fmtN(1)}.</span>
                  <span class="mbx-dots empty"></span>
                </div>
                <div class="mbx-field" style="flex:1">
                  <span class="mbx-label">ថ្ងៃ ខែ ឆ្នាំកំណើត:</span>
                  <span class="mbx-line empty"></span>
                </div>
              </div>
              <div class="mbx-row" style="margin-bottom:0">
                <div class="mbx-field mbx-invig-field">
                  <span class="mbx-label">${fmtN(2)}.</span>
                  <span class="mbx-dots empty"></span>
                </div>
                <div class="mbx-field" style="flex:1">
                  <span class="mbx-label">ហត្ថលេខាបេក្ខជន:</span>
                  <span class="mbx-line empty"></span>
                </div>
              </div>
            </div>
            <div class="mbx-secret-box">
              <span>អក្សរសម្ងាត់:</span>
            </div>
          </div>

          <div class="mbx-footnote">*បេក្ខជនមិនត្រូវធ្វើសញ្ញាសំគាល់អ្វីមួយនៅលើសន្លឹកប្រឡងឡើយ។ សន្លឹកប្រឡងណាមានធ្វើសញ្ញាសំគាល់ នឹងត្រូវបានពិន្ទុសូន្យ។</div>
        </div>

        <div class="mbx-cut-line">
          ${scissorsSvg}
          <div class="mbx-cut-rule"></div>
        </div>

        <div class="mbx-stub">
          <div class="mbx-score-oval">/${fmtN(stats.totalPoints)}</div>
          <div class="mbx-stub-meta">
            <div class="mbx-field">
              <span class="mbx-label">វិញ្ញាសា:</span>
              <span class="mbx-dots ${subjName ? '' : 'empty'}" style="flex:0 1 auto;min-width:75px;padding:0 6px 1px">${D.escapeHtml(subjName)}</span>
            </div>
            <div class="mbx-label">
              រយៈពេល<span class="mbx-inline-val">${fmtN(paper.duration || 60)}</span>នាទី, ពិន្ទុសរុប<span class="mbx-inline-val">${fmtN(stats.totalPoints)}</span>
            </div>
          </div>
          <div class="mbx-secret-box stub">
            <span>អក្សរសម្ងាត់:</span>
          </div>
        </div>
      </div>

      ${mode === 'key' ? `<div style="text-align:center;margin:4px 0"><div class="answer-key-stamp">★ អត្រាកំណែ (សម្រាប់គ្រូបង្រៀន) ★</div></div>` : ''}
      ${mode === 'sheet' ? `<div style="text-align:center;margin:4px 0"><div class="answer-key-stamp" style="border-color:#1e3a8a;color:#1e3a8a">ក្រដាសចម្លើយបេក្ខជន (ANSWER SHEET)</div></div>` : ''}
      <div class="moeys-sub-heading">ប្រធាន៖</div>
    `;
    })() : `
      ${s.showMotto !== false ? `
        <div class="exam-motto-top">
          <div class="exam-motto-line1">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div class="exam-motto-line2">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          <div class="exam-kbach-divider">${D.KBACH_DIVIDER_SVG}</div>
        </div>
      ` : ''}

      <div class="exam-header-grid">
        <div class="exam-org-block">
          ${paper.showLogo !== false && s.logoDataUrl ? `<img src="${s.logoDataUrl}" class="exam-org-logo" alt="Logo" />` : ''}
          <div class="exam-org-text">
            <div class="exam-org-line1">${D.escapeHtml(s.orgLine1 || '')}</div>
            <div class="exam-org-line2">${D.escapeHtml(s.orgLine2 || '')}</div>
            ${s.orgRef ? `<div class="exam-org-ref">${D.escapeHtml(s.orgRef)}</div>` : ''}
          </div>
        </div>
        <div class="exam-right-dates">
          ${paper.lunarDate ? `<div class="exam-lunar-date">${D.escapeHtml(paper.lunarDate)}</div>` : ''}
          <div class="exam-solar-date">${D.escapeHtml(D.formatKhmerDate(paper.examDate, !paper.lunarDate, useKh) || '')}</div>
        </div>
      </div>

      <div class="exam-title-block">
        <h1 class="exam-main-title">${D.escapeHtml(paper.title)}</h1>
        <div class="exam-session-line">
          ${D.escapeHtml(paper.session || '')}${paper.month ? ` • ${D.escapeHtml(paper.month)}` : ''}${paper.academicYear ? ` • ឆ្នាំសិក្សា ${fmtN(paper.academicYear)}` : ''}
        </div>
        <div class="exam-meta-strip">
          <span><strong>មុខវិជ្ជា៖</strong> ${D.escapeHtml(subj ? subj.name : '-')}</span>
          ${paper.gradeLevel ? `<span><strong>ថ្នាក់/កម្រិត៖</strong> ${D.escapeHtml(paper.gradeLevel)}</span>` : ''}
          <span><strong>រយៈពេល៖</strong> ${fmtN(paper.duration || 60)} នាទី</span>
          <span><strong>ពិន្ទុសរុប៖</strong> ${fmtN(stats.totalPoints)} ពិន្ទុ</span>
          ${paper.version ? `<span><strong>${D.escapeHtml(paper.version)}</strong></span>` : ''}
        </div>
        ${mode === 'key' ? `<div class="answer-key-stamp">★ អត្រាកំណែ (សម្រាប់គ្រូបង្រៀន) ★</div>` : ''}
        ${mode === 'sheet' ? `<div class="answer-key-stamp" style="border-color:#1e3a8a;color:#1e3a8a">ក្រដាសចម្លើយបេក្ខជន (ANSWER SHEET)</div>` : ''}
      </div>

      ${paper.showCandidateBox !== false && mode !== 'key' ? `
        <table class="candidate-box">
          <tr>
            <td><strong>គោត្តនាម និងនាម៖</strong> ............................................</td>
            <td><strong>ភេទ៖</strong> ..........</td>
            <td rowspan="2" class="candidate-score-cell">
              ពិន្ទុសរុប / ${fmtN(stats.totalPoints)}
              <div class="candidate-score-space"></div>
            </td>
          </tr>
          <tr>
            <td><strong>ថ្នាក់ / ជំនាញ៖</strong> ${D.escapeHtml(paper.gradeLevel || '.......................')}</td>
            <td><strong>លេខតុ៖</strong> ..........</td>
          </tr>
        </table>
      ` : ''}
    `;

    let bodyHtml = '';
    if (mode === 'sheet') {
      // Standalone Answer Sheet
      const mcqList = [];
      let globalIdx = 0;
      (paper.sections || []).forEach((sec) => {
        (sec.questions || []).forEach((q) => {
          globalIdx += 1;
          mcqList.push({ num: globalIdx, q });
        });
      });
      const objItems = mcqList.filter((it) => it.q.type === 'mcq' || it.q.type === 'tf');
      const writtenItems = mcqList.filter((it) => it.q.type !== 'mcq' && it.q.type !== 'tf');
      bodyHtml = `
        <div class="exam-instructions"><strong>សេចក្តីណែនាំ៖</strong> ចូរគូសរង្វង់ ឬផាត់ពណ៌ឱ្យពេញរង្វង់ចម្លើយដែលត្រឹមត្រូវ។</div>
        ${objItems.length ? `
          <div class="exam-section">
            <div class="exam-section-header"><span class="exam-section-title">ផ្នែកសំណួរជ្រើសរើស / ត្រូវ-ខុស</span></div>
            <table class="as-table">
              <thead><tr><th style="width:70px">សំណួរ</th><th>ចម្លើយបេក្ខជន</th><th style="width:90px">ពិន្ទុ</th></tr></thead>
              <tbody>
                ${objItems.map((it) => `
                  <tr>
                    <td><strong>${fmtN(it.num)}</strong></td>
                    <td>
                      ${it.q.type === 'tf'
                        ? `<span class="exam-checkbox"></span> ត្រូវ &nbsp;&nbsp;&nbsp; <span class="exam-checkbox"></span> ខុស`
                        : (it.q.options || []).map((_, oi) => `<span class="as-bubble">${optLabels[oi] || oi + 1}</span>`).join('')}
                    </td>
                    <td></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
        ${writtenItems.length ? `
          <div class="exam-section">
            <div class="exam-section-header"><span class="exam-section-title">ផ្នែកចម្លើយសរសេរ</span></div>
            ${writtenItems.map((it) => `
              <div class="exam-question">
                <div><strong>${fmtN(it.num)}.</strong> (${fmtN(it.q.points || 0)} ពិន្ទុ)</div>
                <div class="exam-lines">
                  ${Array(Math.max(2, Number(it.q.lines) || 4)).fill('<div class="exam-line"></div>').join('')}
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      `;
    } else {
      // Exam Paper or Answer Key
      let qCounter = 0;
      bodyHtml = `
        ${paper.instructions && mode === 'exam' ? `<div class="exam-instructions"><strong>សេចក្តីណែនាំ៖</strong> ${D.escapeHtml(paper.instructions)}</div>` : ''}
        ${(paper.sections || []).map((sec) => {
          const secPts = (sec.questions || []).reduce((acc, q) => acc + (Number(q.points) || 0), 0);
          return `
            <div class="exam-section">
              <div class="exam-section-header">
                <span class="exam-section-points">(${fmtN(secPts)} ពិន្ទុ)</span>
                <span class="exam-section-title">${D.escapeHtml(sec.title)}</span>
              </div>
              ${(sec.questions || []).map((q) => {
                qCounter += 1;
                let extra = '';
                if (q.type === 'mcq' && Array.isArray(q.options)) {
                  extra += `<div class="exam-options cols-${optionCols}">
                    ${q.options.map((opt, oi) => {
                      const isCorrect = mode === 'key' && Number(q.answer) === oi;
                      return `<div class="exam-opt ${isCorrect ? 'exam-opt-correct' : ''}">
                        <span>${optLabels[oi] || oi + 1}.</span>
                        <span>${renderMath(opt)}${isCorrect ? ' ✓' : ''}</span>
                      </div>`;
                    }).join('')}
                  </div>`;
                } else if (q.type === 'tf') {
                  if (mode === 'key') {
                    extra += `<div class="exam-answer-box">ចម្លើយត្រឹមត្រូវ៖ <strong>${q.answer ? 'ត្រូវ (True)' : 'ខុស (False)'}</strong></div>`;
                  } else {
                    extra += `<div class="exam-tf-row"><span><span class="exam-checkbox"></span>ត្រូវ</span><span><span class="exam-checkbox"></span>ខុស</span></div>`;
                  }
                } else if (q.type === 'matching' && Array.isArray(q.pairs)) {
                  extra += `<table class="exam-matching-table">
                    <thead><tr><th style="width:45%;text-align:center;vertical-align:middle">A</th><th style="width:45%;text-align:center;vertical-align:middle">B</th><th style="width:10%;text-align:center;vertical-align:middle">ចម្លើយ</th></tr></thead>
                    <tbody>
                      ${q.pairs.map((pr) => `<tr><td style="text-align:left;vertical-align:middle">${renderMath(pr.left)}</td><td style="text-align:left;vertical-align:middle">${renderMath(pr.right)}</td><td style="text-align:center;vertical-align:middle"></td></tr>`).join('')}
                    </tbody>
                  </table>`;
                  if (mode === 'key' && q.answer) {
                    extra += `<div class="exam-answer-box">ចម្លើយ៖ ${renderMath(q.answer)}</div>`;
                  }
                } else {
                  if (mode === 'exam' && Number(q.lines) > 0) {
                    extra += `<div class="exam-lines">${Array(Number(q.lines)).fill('<div class="exam-line"></div>').join('')}</div>`;
                  }
                  if (mode === 'key' && q.answer) {
                    extra += `<div class="exam-answer-box"><strong>ចម្លើយគំរូ៖</strong>\n${renderMath(q.answer)}</div>`;
                  }
                }
                if (mode === 'key' && q.explanation) {
                  extra += `<div class="exam-answer-box" style="border-left-color:#2563eb;background:#eff6ff;color:#1e3a8a"><strong>ពន្យល់៖</strong> ${renderMath(q.explanation)}</div>`;
                }
                return `
                  <div class="exam-question">
                    <div class="exam-q-head">
                      <span class="exam-q-num">${fmtN(qCounter)}.</span>
                      <span class="exam-q-pts">(${fmtN(q.points || 0)} ពិន្ទុ)</span>
                      <span class="exam-q-text">${renderMath(q.text)}</span>
                    </div>
                    ${q.image ? `<img src="${q.image}" class="exam-q-image" alt="" />` : ''}
                    ${extra}
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }).join('')}
      `;
    }

    const sigBlock = paper.showSignatures !== false ? `
      <div class="exam-signatures">
        <div>
          <div class="exam-sig-title">${D.escapeHtml(s.sigLeft || 'អ្នករៀបចំវិញ្ញាសា').replace(/\n/g, '<br/>')}</div>
        </div>
        <div>
          <div class="exam-sig-title">${D.escapeHtml(s.sigCenter || 'ប្រធានក្រុមបច្ចេកទេស').replace(/\n/g, '<br/>')}</div>
        </div>
        <div>
          <div class="exam-sig-title">${D.escapeHtml(s.sigRight || 'បានឃើញ និងឯកភាព\nប្រធានមណ្ឌល').replace(/\n/g, '<br/>')}</div>
        </div>
      </div>
    ` : '';

    return `
      <div class="exam-doc" style="--paper-font:${font};--paper-font-size:${fontSize}pt">
        ${headerHtml}
        ${bodyHtml}
        <div class="exam-end-mark">— សូមជូនពរឱ្យបេក្ខជនទទួលបានជោគជ័យ —</div>
        ${sigBlock}
      </div>
    `;
  }

  function renderPrintStudio(el) {
    setTopbar('បោះពុម្ពក្រដាស A4 ជា PDF', 'កំណត់ Margin តាមស្តង់ដារដ្ឋបាល និងមើលទម្រង់ពិតមុនពេលបោះពុម្ព');
    if (!db.papers.length) {
      el.innerHTML = `<div class="card empty-state"><span data-icon="printer"></span><h4>មិនទាន់មានវិញ្ញាសាសម្រាប់បោះពុម្ពទេ</h4></div>`;
      return;
    }
    if (!getPaper(state.printPaperId)) state.printPaperId = db.papers[0].id;
    const p = getPaper(state.printPaperId);
    const m = db.settings.margins;

    const previewHtml = buildExamPaperHtml(p, state.printMode, {
      optionCols: state.printOptionCols
    });

    el.innerHTML = `
      <div class="print-studio-layout">
        <div class="card print-controls-panel">
          <div class="card-header">
            <h3>ការកំណត់បោះពុម្ព A4</h3>
          </div>
          <div class="card-body">
            <div class="form-group">
              <label>ជ្រើសវិញ្ញាសាប្រឡង</label>
              <select id="pr-paper">
                ${db.papers.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${D.escapeHtml(x.title)} (${D.escapeHtml(x.month || '')})</option>`).join('')}
              </select>
            </div>

            ${canEditPaper(p) ? `
              <button type="button" class="btn btn-outline btn-sm btn-block mb-3" id="pr-quick-meta">
                <span data-icon="calendar"></span><span>កែថ្ងៃប្រឡង / សម័យ / ខែរហ័ស</span>
              </button>
            ` : (isRegularUser() ? `
              <div class="alert alert-warning mb-3" style="font-size:0.78rem">
                ${D.escapeHtml(getPaperEditBlockReason(p))}
              </div>
            ` : '')}

            <div class="form-group">
              <label>ប្រភេទឯកសារបោះពុម្ព</label>
              <select id="pr-mode">
                <option value="exam" ${state.printMode === 'exam' ? 'selected' : ''}>វិញ្ញាសាប្រឡង (សិស្ស)</option>
                <option value="key" ${state.printMode === 'key' ? 'selected' : ''}>អត្រាកំណែ & ចម្លើយ (គ្រូ)</option>
                <option value="sheet" ${state.printMode === 'sheet' ? 'selected' : ''}>ក្រដាសចម្លើយ (Answer Sheet)</option>
              </select>
            </div>

            <div class="form-group">
              <label>ទម្រង់ក្បាលសន្លឹកវិញ្ញាសា</label>
              <select id="pr-header-style">
                <option value="moeys_exam" ${(db.settings.headerStyle || 'moeys_exam') === 'moeys_exam' ? 'selected' : ''}>គំរូប្រឡងឆមាស/បាក់ឌុប (២ ជួរឈរ)</option>
                <option value="moeys_boxed" ${db.settings.headerStyle === 'moeys_boxed' ? 'selected' : ''}>គំរូប្រអប់អក្សរសម្ងាត់ (មានខ្សែកាត់កន្ត្រៃ)</option>
                <option value="admin_official" ${db.settings.headerStyle === 'admin_official' ? 'selected' : ''}>គំរូលិខិតរដ្ឋបាលផ្លូវការ</option>
              </select>
            </div>

            <div class="form-group">
              <label>ស្តង់ដារ Margin រដ្ឋបាល (A4)</label>
              <div class="margin-preset-grid">
                ${Object.entries(D.MARGIN_PRESETS).map(([k, pr]) => `
                  <button type="button" class="preset-btn ${db.settings.marginPreset === k ? 'active' : ''}" data-preset="${k}">
                    <div class="font-semibold">${pr.label}</div>
                    <div class="text-muted" style="font-size:0.7rem">${pr.top}/${pr.bottom}/${pr.left}/${pr.right}mm</div>
                  </button>
                `).join('')}
              </div>
              <div class="form-grid-4">
                <div><label style="font-size:0.72rem">លើ(mm)</label><input type="number" id="pm-top" min="5" max="50" value="${m.top}" /></div>
                <div><label style="font-size:0.72rem">ក្រោម(mm)</label><input type="number" id="pm-bottom" min="5" max="50" value="${m.bottom}" /></div>
                <div><label style="font-size:0.72rem">ឆ្វេង(mm)</label><input type="number" id="pm-left" min="5" max="50" value="${m.left}" /></div>
                <div><label style="font-size:0.72rem">ស្តាំ(mm)</label><input type="number" id="pm-right" min="5" max="50" value="${m.right}" /></div>
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-group">
                <label>ទិសក្រដាស</label>
                <select id="pr-orient">
                  <option value="portrait" ${db.settings.orientation !== 'landscape' ? 'selected' : ''}>បញ្ឈរ (Portrait)</option>
                  <option value="landscape" ${db.settings.orientation === 'landscape' ? 'selected' : ''}>ផ្តេក (Landscape)</option>
                </select>
              </div>
              <div class="form-group">
                <label>ទំហំអក្សរ (pt)</label>
                <select id="pr-fontsize">
                  ${[9.5, 10, 10.5, 11, 11.5, 12, 13, 14].map((sz) => `<option value="${sz}" ${Number(db.settings.paperFontSize) === sz ? 'selected' : ''}>${sz} pt</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="form-group">
              <label>ជួរឈរជម្រើស MCQ</label>
              <select id="pr-cols">
                <option value="1" ${state.printOptionCols === 1 ? 'selected' : ''}>១ ជួរឈរ</option>
                <option value="2" ${state.printOptionCols === 2 ? 'selected' : ''}>២ ជួរឈរ (ស្តង់ដារ)</option>
                <option value="4" ${state.printOptionCols === 4 ? 'selected' : ''}>៤ ជួរឈរ</option>
              </select>
            </div>

            <label class="checkbox-label mb-3">
              <input type="checkbox" id="pr-guides" ${state.printShowGuides ? 'checked' : ''} />
              <span>បង្ហាញបន្ទាត់គន្លាត Margin លើអេក្រង់</span>
            </label>

            <button type="button" class="btn btn-primary btn-lg btn-block" id="pr-do-print">
              <span data-icon="printer"></span><span>បោះពុម្ព / រក្សាទុក PDF</span>
            </button>
            <button type="button" class="btn btn-outline btn-block mt-2" id="pr-export-word">
              <span data-icon="fileWord"></span><span>ទាញយកជា Microsoft Word (.doc)</span>
            </button>

            <div class="alert alert-info mt-3 mb-0" style="font-size:0.78rem">
              <strong>គន្លឹះ PDF៖</strong> នៅក្នុងផ្ទាំង Print សូមជ្រើស <em>Destination: Save as PDF</em>, <em>Paper size: A4</em>, និង <em>Margins: Default</em> (ប្រព័ន្ធបានកំណត់ Margin តាមស្តង់ដារដ្ឋបាលរួចជាស្រេច)។
            </div>
          </div>
        </div>

        <div class="paper-preview-stage">
          <div class="a4-sheet-wrapper">
            <div class="a4-sheet ${db.settings.orientation === 'landscape' ? 'landscape' : ''} ${state.printShowGuides ? 'show-guides' : ''}"
                 style="padding:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm">
              <div class="a4-inner-guide">${previewHtml}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    const rerender = () => {
      applyDynamicPageStyle();
      renderPrintStudio(el);
      hydrateIcons(el);
    };
    el.querySelector('#pr-paper').onchange = (e) => { state.printPaperId = e.target.value; rerender(); };
    el.querySelector('#pr-mode').onchange = (e) => { state.printMode = e.target.value; rerender(); };
    el.querySelector('#pr-header-style').onchange = (e) => { db.settings.headerStyle = e.target.value; saveDB(); rerender(); };
    el.querySelector('#pr-orient').onchange = (e) => { db.settings.orientation = e.target.value; saveDB(); rerender(); };
    el.querySelector('#pr-fontsize').onchange = (e) => { db.settings.paperFontSize = Number(e.target.value); saveDB(); rerender(); };
    el.querySelector('#pr-cols').onchange = (e) => { state.printOptionCols = Number(e.target.value); rerender(); };
    el.querySelector('#pr-guides').onchange = (e) => { state.printShowGuides = e.target.checked; rerender(); };

    const qmBtn = el.querySelector('#pr-quick-meta');
    if (qmBtn) qmBtn.onclick = () => openQuickMetaModal(p.id);

    el.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.preset;
        const pr = D.MARGIN_PRESETS[key];
        if (!pr) return;
        db.settings.marginPreset = key;
        db.settings.margins = { top: pr.top, right: pr.right, bottom: pr.bottom, left: pr.left };
        saveDB();
        rerender();
      };
    });

    ['top', 'bottom', 'left', 'right'].forEach((side) => {
      el.querySelector(`#pm-${side}`).onchange = (e) => {
        db.settings.marginPreset = 'custom';
        db.settings.margins[side] = Math.max(5, Math.min(50, Number(e.target.value) || 20));
        saveDB();
        rerender();
      };
    });

    el.querySelector('#pr-do-print').onclick = () => {
      applyDynamicPageStyle();
      const printRoot = document.getElementById('print-root');
      printRoot.innerHTML = previewHtml;
      logActivity(`បានបោះពុម្ព/នាំចេញ PDF៖ ${p.title} (${state.printMode})`);
      const prevTitle = document.title;
      document.title = `${p.code || 'TQC'}-${p.title}-${state.printMode}`;
      setTimeout(() => {
        window.print();
        setTimeout(() => { document.title = prevTitle; }, 400);
      }, 120);
    };

    el.querySelector('#pr-export-word').onclick = () => {
      D.exportWordDoc(previewHtml, `${p.code || 'TQC'}-${p.title}-${state.printMode}`, db.settings.margins);
      logActivity(`បានទាញយក Word (.doc)៖ ${p.title}`);
      showToast('បានទាញយកឯកសារ Word (.doc) រួចរាល់!', 'success');
    };
  }

  /* ==========================================================================
     VIEW 8: SETTINGS, SECURITY, BACKUP & LOGS
     ========================================================================== */
  function renderSettings(el) {
    const superAdmin = isSuperAdmin();
    if (!superAdmin) {
      state.settingsTab = 'security';
      setTopbar('គណនី & ពាក្យសម្ងាត់', 'គ្រប់គ្រងពាក្យសម្ងាត់ផ្ទាល់ខ្លួនរបស់អ្នក');
    } else {
      setTopbar('ការកំណត់ប្រព័ន្ធ និងបម្រុងទុក', 'ព័ត៌មានស្ថាប័ន ស្តង់ដារបោះពុម្ព គណនីអ្នកប្រើ និងការបម្រុងទុកទិន្នន័យ');
    }
    const s = db.settings;

    el.innerHTML = `
      <div class="tabs">
        ${superAdmin ? `<button type="button" class="tab-btn ${state.settingsTab === 'org' ? 'active' : ''}" data-tab="org">ស្ថាប័ន & ក្បាលសន្លឹក</button>` : ''}
        <button type="button" class="tab-btn ${state.settingsTab === 'security' ? 'active' : ''}" data-tab="security">គណនី & ពាក្យសម្ងាត់</button>
        ${superAdmin ? `<button type="button" class="tab-btn ${state.settingsTab === 'backup' ? 'active' : ''}" data-tab="backup">បម្រុងទុក & ស្ដារទិន្នន័យ</button>` : ''}
        ${superAdmin ? `<button type="button" class="tab-btn ${state.settingsTab === 'logs' ? 'active' : ''}" data-tab="logs">កំណត់ហេតុសកម្មភាព</button>` : ''}
      </div>
      <div id="settings-tab-body"></div>
    `;

    el.querySelectorAll('.tab-btn').forEach((b) => {
      b.onclick = () => { state.settingsTab = b.dataset.tab; renderSettings(el); hydrateIcons(el); };
    });

    const body = el.querySelector('#settings-tab-body');

    if (state.settingsTab === 'org') {
      body.innerHTML = `
        <div class="card">
          <div class="card-header"><h3>ព័ត៌មានស្ថាប័ន និងទម្រង់ក្បាលវិញ្ញាសា A4</h3></div>
          <div class="card-body">
            <div class="form-grid-2">
              <div class="form-group">
                <label>បន្ទាត់ទី១ (ក្រសួង / មន្ទីរ)</label>
                <input type="text" id="st-org1" value="${D.escapeHtml(s.orgLine1 || '')}" />
              </div>
              <div class="form-group">
                <label>បន្ទាត់ទី២ (សាលា / មជ្ឈមណ្ឌល)</label>
                <input type="text" id="st-org2" value="${D.escapeHtml(s.orgLine2 || '')}" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>លេខយោងរដ្ឋបាល (Ref)</label>
                <input type="text" id="st-ref" value="${D.escapeHtml(s.orgRef || '')}" />
              </div>
              <div class="form-group">
                <label>ពុម្ពអក្សរវិញ្ញាសា (Font)</label>
                <select id="st-font">
                  <option value='"Battambang", "Khmer OS Battambang", "Kantumruy Pro", serif' ${s.paperFont.includes('Battambang') ? 'selected' : ''}>Battambang / Khmer OS Battambang</option>
                  <option value='"Kantumruy Pro", "Khmer OS Siemreap", sans-serif' ${s.paperFont.includes('Kantumruy') ? 'selected' : ''}>Kantumruy Pro (ទាន់សម័យ)</option>
                  <option value='"Siemreap", "Khmer OS Siemreap", serif' ${s.paperFont.includes('Siemreap') ? 'selected' : ''}>Siemreap / Khmer OS Siemreap</option>
                  <option value='"Noto Sans Khmer", sans-serif' ${s.paperFont.includes('Noto Sans') ? 'selected' : ''}>Noto Sans Khmer</option>
                </select>
              </div>
            </div>
            <div class="form-group">
              <label>Logo ស្ថាប័ន (បង្ហាញលើក្បាលវិញ្ញាសា)</label>
              <div class="image-upload-box">
                <div id="st-logo-preview">${s.logoDataUrl ? `<img src="${s.logoDataUrl}" alt="logo" />` : '<div class="text-muted mb-1">មិនទាន់មាន Logo</div>'}</div>
                <div class="flex gap-2" style="justify-content:center">
                  <label class="btn btn-outline btn-xs" style="cursor:pointer">
                    <span data-icon="upload"></span><span>ផ្ទុក Logo ឡើង</span>
                    <input type="file" id="st-logo-file" accept="image/*" class="hidden" />
                  </label>
                  <button type="button" class="btn btn-soft-danger btn-xs ${s.logoDataUrl ? '' : 'hidden'}" id="st-logo-clear">លុប Logo</button>
                </div>
              </div>
            </div>
            <div class="form-grid-3">
              <div class="form-group">
                <label>ហត្ថលេខាខាងឆ្វេង</label>
                <textarea id="st-sig-l" rows="2">${D.escapeHtml(s.sigLeft || '')}</textarea>
              </div>
              <div class="form-group">
                <label>ហត្ថលេខាកណ្តាល</label>
                <textarea id="st-sig-c" rows="2">${D.escapeHtml(s.sigCenter || '')}</textarea>
              </div>
              <div class="form-group">
                <label>ហត្ថលេខាខាងស្តាំ</label>
                <textarea id="st-sig-r" rows="2">${D.escapeHtml(s.sigRight || '')}</textarea>
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>ទម្រង់ក្បាលសន្លឹកវិញ្ញាសា</label>
                <select id="st-header-style">
                  <option value="moeys_exam" ${(s.headerStyle || 'moeys_exam') === 'moeys_exam' ? 'selected' : ''}>គំរូប្រឡងឆមាស/បាក់ឌុប (២ ជួរឈរ)</option>
                  <option value="moeys_boxed" ${s.headerStyle === 'moeys_boxed' ? 'selected' : ''}>គំរូប្រអប់អក្សរសម្ងាត់ (មានខ្សែកាត់កន្ត្រៃ)</option>
                  <option value="admin_official" ${s.headerStyle === 'admin_official' ? 'selected' : ''}>គំរូលិខិតរដ្ឋបាលផ្លូវការ</option>
                </select>
              </div>
              <div class="form-group">
                <label>មណ្ឌលប្រឡង (ទុកទទេ = បន្ទាត់ចុច)</label>
                <input type="text" id="st-exam-center" value="${D.escapeHtml(s.examCenter || '')}" placeholder="ឧ. វិទ្យាល័យ ប៊ុនរ៉ានី ហ៊ុនសែន ចន្ទ្រា" />
              </div>
            </div>
            <div class="flex gap-3 flex-wrap mb-3">
              <label class="checkbox-label"><input type="checkbox" id="st-motto" ${s.showMotto !== false ? 'checked' : ''} /><span>បង្ហាញ «ព្រះរាជាណាចក្រកម្ពុជា / ជាតិ សាសនា ព្រះមហាក្សត្រ» (គំរូលិខិតរដ្ឋបាល)</span></label>
              <label class="checkbox-label"><input type="checkbox" id="st-show-day" ${s.showDayInSession !== false ? 'checked' : ''} /><span>បង្ហាញថ្ងៃប្រឡងលើបន្ទាត់សម័យប្រឡង (ដកធីក = ទុកចុច)</span></label>
              <label class="checkbox-label"><input type="checkbox" id="st-khnum" ${s.useKhmerNumbers !== false ? 'checked' : ''} /><span>ប្រើលេខខ្មែរជាលំនាំដើម</span></label>
            </div>
            <button type="button" class="btn btn-primary" id="st-org-save">
              <span data-icon="save"></span><span>រក្សាទុកការកំណត់ស្ថាប័ន</span>
            </button>
          </div>
        </div>
      `;

      body.querySelector('#st-logo-file').onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        s.logoDataUrl = await readAndResizeImage(file, 260, 260, 0.9);
        saveDB();
        renderSettings(el); hydrateIcons(el);
        showToast('បានផ្ទុក Logo ស្ថាប័នរួចរាល់!', 'success');
      };
      body.querySelector('#st-logo-clear').onclick = () => {
        s.logoDataUrl = ''; saveDB(); renderSettings(el); hydrateIcons(el);
      };
      body.querySelector('#st-org-save').onclick = () => {
        s.orgLine1 = body.querySelector('#st-org1').value.trim();
        s.orgLine2 = body.querySelector('#st-org2').value.trim();
        s.orgRef = body.querySelector('#st-ref').value.trim();
        s.paperFont = body.querySelector('#st-font').value;
        s.sigLeft = body.querySelector('#st-sig-l').value.trim();
        s.sigCenter = body.querySelector('#st-sig-c').value.trim();
        s.sigRight = body.querySelector('#st-sig-r').value.trim();
        s.headerStyle = body.querySelector('#st-header-style').value;
        s.examCenter = body.querySelector('#st-exam-center').value.trim();
        s.showDayInSession = body.querySelector('#st-show-day').checked;
        s.showMotto = body.querySelector('#st-motto').checked;
        s.useKhmerNumbers = body.querySelector('#st-khnum').checked;
        saveDB();
        logActivity('បានកែប្រែការកំណត់ស្ថាប័ន និងក្បាលវិញ្ញាសា');
        showToast('បានរក្សាទុកការកំណត់រួចរាល់!', 'success');
      };
    }

    if (state.settingsTab === 'security') {
      body.innerHTML = `
        <div class="dashboard-grid">
          <div class="card">
            <div class="card-header"><h3>ប្តូរពាក្យសម្ងាត់ (${D.escapeHtml(session.username)})</h3></div>
            <div class="card-body">
              <div class="form-group">
                <label>ពាក្យសម្ងាត់បច្ចុប្បន្ន</label>
                <input type="password" id="pw-old" autocomplete="current-password" />
              </div>
              <div class="form-group">
                <label>ពាក្យសម្ងាត់ថ្មី (យ៉ាងតិច 6 តួអក្សរ)</label>
                <input type="password" id="pw-new" autocomplete="new-password" />
              </div>
              <div class="form-group">
                <label>បញ្ជាក់ពាក្យសម្ងាត់ថ្មី</label>
                <input type="password" id="pw-confirm" autocomplete="new-password" />
              </div>
              <button type="button" class="btn btn-primary" id="pw-save-btn">
                <span data-icon="shield"></span><span>ផ្លាស់ប្តូរពាក្យសម្ងាត់</span>
              </button>
            </div>
          </div>

          ${superAdmin ? `
          <div class="card">
            <div class="card-header">
              <h3>គ្រប់គ្រងគណនី User (${db.users.length})</h3>
              <button type="button" class="btn btn-primary btn-xs" id="usr-add-btn"><span data-icon="plus"></span><span>បង្កើត User ធម្មតា</span></button>
            </div>
            <div class="card-body">
              <div class="alert alert-info" style="font-size:0.8rem">
                <strong>សិទ្ធិរបស់ User ធម្មតា៖</strong> អាចបង្កើត កែប្រែ និងលុបបានតែ<strong>វិញ្ញាសារបស់ខ្លួន</strong> ដែលមិនទាន់ Admin អនុម័ត (Approved) ប៉ុណ្ណោះ។ មិនអាចកែ/លុបវិញ្ញាសា User ផ្សេង ឬវិញ្ញាសាដែល Admin បានអនុម័តហើយឡើយ។
              </div>
              <div class="log-list">
                ${db.users.map((u) => {
                  const ownedCount = db.papers.filter((p) => (p.createdBy || 'admin') === u.username).length;
                  return `
                  <div class="log-item items-center">
                    <div>
                      <div class="font-bold">
                        ${D.escapeHtml(u.username)}
                        <span class="badge ${u.role === 'admin' ? 'badge-primary' : 'badge-success'}">${u.role === 'admin' ? 'Admin' : 'User ធម្មតា'}</span>
                        <span class="badge badge-muted">${ownedCount} វិញ្ញាសា</span>
                      </div>
                      <div class="text-muted" style="font-size:0.78rem">${D.escapeHtml(u.displayName || '')}</div>
                    </div>
                    ${u.username !== 'admin' ? `
                      <div class="flex gap-1">
                        <button type="button" class="btn btn-outline btn-xs usr-reset-pw" data-un="${D.escapeHtml(u.username)}" title="កំណត់ពាក្យសម្ងាត់ថ្មី"><span data-icon="lock"></span></button>
                        <button type="button" class="btn btn-soft-danger btn-xs usr-del" data-un="${D.escapeHtml(u.username)}" title="លុបគណនី"><span data-icon="trash"></span></button>
                      </div>
                    ` : ''}
                  </div>
                `;
                }).join('')}
              </div>
            </div>
          </div>
          ` : `
          <div class="card">
            <div class="card-header"><h3>សិទ្ធិប្រើប្រាស់របស់អ្នក</h3></div>
            <div class="card-body">
              <div class="alert alert-info mb-2">
                គណនី៖ <strong>${D.escapeHtml(session.username)}</strong> (User ធម្មតា)
              </div>
              <ul style="margin:0;padding-left:18px;font-size:0.88rem;line-height:1.85;color:var(--text-secondary)">
                <li>អាចបង្កើតវិញ្ញាសាថ្មី និងសំណួរថ្មីបាន</li>
                <li>អាចកែប្រែ ឬលុបបានតែ<strong>វិញ្ញាសាដែលអ្នកបានបង្កើត</strong> និងមិនទាន់ Admin អនុម័ត</li>
                <li>ពេល <strong>Admin អនុម័ត (Approved)</strong> រួច អ្នកមិនអាចកែប្រែ ឬលុបបានទៀតទេ</li>
                <li>មិនអាចកែប្រែ ឬលុបវិញ្ញាសារបស់ User ផ្សេងបានទេ (អាចមើល និងបោះពុម្ព A4/PDF បាន)</li>
              </ul>
            </div>
          </div>
          `}
        </div>
      `;

      body.querySelector('#pw-save-btn').onclick = () => {
        const oldPw = body.querySelector('#pw-old').value;
        const newPw = body.querySelector('#pw-new').value;
        const confirmPw = body.querySelector('#pw-confirm').value;
        const user = db.users.find((u) => u.username === session.username);
        if (!user) return;
        if (D.sha256(oldPw) !== user.passwordHash) { showToast('ពាក្យសម្ងាត់បច្ចុប្បន្នមិនត្រឹមត្រូវទេ!', 'error'); return; }
        if (newPw.length < 6) { showToast('ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច 6 តួអក្សរ!', 'warning'); return; }
        if (newPw !== confirmPw) { showToast('ការបញ្ជាក់ពាក្យសម្ងាត់មិនត្រូវគ្នាទេ!', 'warning'); return; }
        user.passwordHash = D.sha256(newPw);
        saveDB();
        logActivity(`បានផ្លាស់ប្តូរពាក្យសម្ងាត់គណនី៖ ${user.username}`);
        showToast('បានផ្លាស់ប្តូរពាក្យសម្ងាត់ជោគជ័យ!', 'success');
        body.querySelector('#pw-old').value = '';
        body.querySelector('#pw-new').value = '';
        body.querySelector('#pw-confirm').value = '';
      };

      const addUsr = body.querySelector('#usr-add-btn');
      if (addUsr) {
        addUsr.onclick = () => openModal({
          title: 'បង្កើតគណនី User ធម្មតាថ្មី',
          size: 'sm',
          bodyHtml: `
            <div class="form-group"><label>Username *</label><input type="text" id="nu-un" placeholder="ឧ. teacher1" /></div>
            <div class="form-group"><label>ឈ្មោះបង្ហាញ *</label><input type="text" id="nu-dn" placeholder="ឧ. លោកគ្រូ សុខ ដារ៉ា" /></div>
            <div class="form-group"><label>ពាក្យសម្ងាត់ *</label><input type="password" id="nu-pw" placeholder="យ៉ាងតិច 6 តួអក្សរ" /></div>
            <div class="alert alert-info mb-0" style="font-size:0.78rem">
              User នេះអាចបង្កើត កែប្រែ និងលុបបានតែវិញ្ញាសារបស់ខ្លួនមុនពេល Admin អនុម័ត (Approved) ប៉ុណ្ណោះ។
            </div>
          `,
          footerHtml: `<button type="button" class="btn btn-outline" id="nu-cancel">បោះបង់</button><button type="button" class="btn btn-primary" id="nu-save">បង្កើត User</button>`,
          onOpen: () => {
            document.getElementById('nu-cancel').onclick = closeModal;
            document.getElementById('nu-save').onclick = () => {
              const un = document.getElementById('nu-un').value.trim().toLowerCase();
              const dn = document.getElementById('nu-dn').value.trim();
              const pw = document.getElementById('nu-pw').value;
              if (!un || !dn || pw.length < 6) { showToast('សូមបំពេញព័ត៌មានឱ្យបានត្រឹមត្រូវ (ពាក្យសម្ងាត់ ≥ 6 តួ)!', 'warning'); return; }
              if (db.users.some((u) => u.username === un)) { showToast('ឈ្មោះអ្នកប្រើនេះមានរួចហើយ!', 'error'); return; }
              db.users.push({ username: un, displayName: dn, role: 'editor', passwordHash: D.sha256(pw) });
              saveDB();
              logActivity(`Admin បានបង្កើត User ធម្មតាថ្មី៖ ${un}`);
              closeModal();
              showToast('បានបង្កើតគណនី User ថ្មីរួចរាល់!', 'success');
              renderSettings(el); hydrateIcons(el);
            };
          }
        });
      }
      body.querySelectorAll('.usr-reset-pw').forEach((b) => {
        b.onclick = () => {
          const un = b.dataset.un;
          const user = db.users.find((u) => u.username === un);
          if (!user) return;
          openModal({
            title: `កំណត់ពាក្យសម្ងាត់ថ្មីសម្រាប់ «${un}»`,
            size: 'sm',
            bodyHtml: `<div class="form-group"><label>ពាក្យសម្ងាត់ថ្មី (យ៉ាងតិច 6 តួអក្សរ)</label><input type="password" id="rp-pw" placeholder="បញ្ចូលពាក្យសម្ងាត់ថ្មី" /></div>`,
            footerHtml: `<button type="button" class="btn btn-outline" id="rp-cancel">បោះបង់</button><button type="button" class="btn btn-primary" id="rp-save">រក្សាទុក</button>`,
            onOpen: () => {
              document.getElementById('rp-cancel').onclick = closeModal;
              document.getElementById('rp-save').onclick = () => {
                const pw = document.getElementById('rp-pw').value;
                if (pw.length < 6) { showToast('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច 6 តួអក្សរ!', 'warning'); return; }
                user.passwordHash = D.sha256(pw);
                saveDB();
                logActivity(`Admin បានប្តូរពាក្យសម្ងាត់ឱ្យ User៖ ${un}`);
                closeModal();
                showToast(`បានប្តូរពាក្យសម្ងាត់សម្រាប់ «${un}»!`, 'success');
              };
            }
          });
        };
      });
      body.querySelectorAll('.usr-del').forEach((b) => {
        b.onclick = () => {
          const un = b.dataset.un;
          confirmAction('លុបគណនី', `តើអ្នកចង់លុបគណនី «${un}» មែនទេ?`, () => {
            db.users = db.users.filter((u) => u.username !== un);
            saveDB();
            logActivity(`Admin បានលុបគណនី User៖ ${un}`);
            renderSettings(el); hydrateIcons(el);
          });
        };
      });
    }

    if (state.settingsTab === 'backup') {
      body.innerHTML = `
        <div class="card mb-3">
          <div class="card-header">
            <h3>ធ្វើសមកាលកម្មទិន្នន័យគ្រប់ឧបករណ៍ (Firebase Cloud Sync)</h3>
            <span id="fb-sync-status-label" class="badge badge-muted">កំពុងពិនិត្យ...</span>
          </div>
          <div class="card-body">
            <div class="text-secondary mb-2" style="font-size:0.86rem">
              Database URL: <code style="word-break:break-all">${D.escapeHtml(window.TQCFirebase ? window.TQCFirebase.config.databaseURL : '-')}</code>
            </div>
            <div class="flex gap-2 flex-wrap mb-2">
              <button type="button" class="btn btn-primary btn-sm" id="fb-push-btn">
                <span data-icon="upload"></span><span>ផ្ទុកទិន្នន័យឡើង Cloud ឥឡូវ</span>
              </button>
              <button type="button" class="btn btn-outline btn-sm" id="fb-pull-btn">
                <span data-icon="download"></span><span>ទាញទិន្នន័យពី Cloud ឥឡូវ</span>
              </button>
            </div>
            <div id="fb-rules-tip" class="alert alert-warning mb-0 ${window.TQCFirebase && window.TQCFirebase.getStatus().status === 'permission_denied' ? '' : 'hidden'}" style="font-size:0.82rem">
              <strong>Firebase Rules មិនទាន់អនុញ្ញាតឱ្យអាន/សរសេរ៖</strong> សូមចូលទៅ Firebase Console → Realtime Database → Rules ហើយកំណត់ <code>".read": true, ".write": true</code> រួចចុច <strong>Publish</strong>។
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3>បម្រុងទុក និងស្ដារទិន្នន័យ (Backup & Restore)</h3></div>
          <div class="card-body">
            <div class="alert alert-info">
              ទិន្នន័យទាំងអស់ត្រូវបានរក្សាទុកដោយស្វ័យប្រវត្តិក្នុង Browser (Offline-safe)។ សូមទាញយកឯកសារបម្រុងទុក (.JSON) ជាប្រចាំ ដើម្បីការពារការបាត់បង់ទិន្នន័យ ឬផ្ទេរទៅកុំព្យូទ័រ/ទូរសព្ទផ្សេង។
            </div>
            <div class="flex gap-2 flex-wrap mb-4">
              <button type="button" class="btn btn-primary" id="bk-export">
                <span data-icon="download"></span><span>ទាញយកទិន្នន័យទាំងអស់ (.JSON)</span>
              </button>
              <button type="button" class="btn btn-outline" id="bk-import">
                <span data-icon="upload"></span><span>ស្ដារទិន្នន័យពី .JSON</span>
              </button>
              <button type="button" class="btn btn-outline" id="bk-csv-papers">
                <span data-icon="download"></span><span>នាំចេញបញ្ជីវិញ្ញាសា (.CSV)</span>
              </button>
            </div>
            <hr style="border:none;border-top:1px solid var(--border);margin:18px 0" />
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div class="font-bold text-danger">កំណត់ឡើងវិញទៅទិន្នន័យគំរូដើម</div>
                <div class="text-muted" style="font-size:0.82rem">សកម្មភាពនេះនឹងជំនួសវិញ្ញាសា និងសំណួរបច្ចុប្បន្នដោយទិន្នន័យគំរូ (រក្សាគណនី admin ដដែល)។</div>
              </div>
              <button type="button" class="btn btn-soft-danger" id="bk-reset">កំណត់ឡើងវិញ</button>
            </div>
          </div>
        </div>
      `;

      if (window.TQCFirebase) {
        const fbSt = window.TQCFirebase.getStatus();
        updateSyncPill(fbSt.status, fbSt);
      }
      const fbPush = body.querySelector('#fb-push-btn');
      if (fbPush) {
        fbPush.onclick = async () => {
          if (!window.TQCFirebase) return;
          const ok = await window.TQCFirebase.pushNow(db);
          if (ok) showToast('បានផ្ទុកទិន្នន័យឡើង Firebase Cloud រួចរាល់!', 'success');
          else showToast('មិនអាចផ្ទុកឡើង Cloud បានទេ! សូមពិនិត្យអ៊ីនធឺណិត ឬ Firebase Rules។', 'error');
        };
      }
      const fbPull = body.querySelector('#fb-pull-btn');
      if (fbPull) {
        fbPull.onclick = async () => {
          if (!window.TQCFirebase) return;
          const ok = await window.TQCFirebase.pullOnce();
          if (ok) showToast('បានទាញទិន្នន័យចុងក្រោយពី Cloud រួចរាល់!', 'success');
          else showToast('មិនអាចទាញទិន្នន័យពី Cloud បានទេ!', 'error');
        };
      }

      body.querySelector('#bk-export').onclick = () => {
        const filename = `TQC-Backup-${new Date().toISOString().slice(0, 10)}.json`;
        D.downloadBlob(JSON.stringify(db, null, 2), filename, 'application/json');
        logActivity('បានទាញយកឯកសារបម្រុងទុក JSON');
        showToast('បានទាញយកឯកសារបម្រុងទុករួចរាល់!', 'success');
      };
      body.querySelector('#bk-import').onclick = () => document.getElementById('hidden-json-import').click();
      body.querySelector('#bk-csv-papers').onclick = () => {
        const rows = [['កូដ', 'ចំណងជើង', 'មុខវិជ្ជា', 'ប្រឡង', 'ខែ', 'កាលបរិច្ឆេទ', 'រយៈពេល(នាទី)', 'សំណួរ', 'ពិន្ទុសរុប', 'ស្ថានភាព']];
        db.papers.forEach((p) => {
          const subj = getSubject(p.subjectId);
          const st = getPaperStats(p);
          rows.push([p.code, p.title, subj ? subj.name : '', p.session, p.month, p.examDate, p.duration, st.totalQuestions, st.totalPoints, p.status]);
        });
        D.exportCsv(rows, `TQC-Papers-${new Date().toISOString().slice(0, 10)}.csv`);
        showToast('បានទាញយកបញ្ជីវិញ្ញាសា CSV!', 'success');
      };
      body.querySelector('#bk-reset').onclick = () => {
        confirmAction('កំណត់ទិន្នន័យឡើងវិញ', 'តើអ្នកពិតជាចង់កំណត់ប្រព័ន្ធទៅទិន្នន័យគំរូដើមមែនទេ?', () => {
          const oldUsers = db.users;
          db = D.createSeedData();
          db.users = oldUsers;
          saveDB();
          logActivity('បានកំណត់ទិន្នន័យទៅគំរូដើមឡើងវិញ');
          showToast('បានកំណត់ឡើងវិញរួចរាល់!', 'success');
          navigate('dashboard');
        });
      };
    }

    if (state.settingsTab === 'logs') {
      body.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3>កំណត់ហេតុសកម្មភាពប្រព័ន្ធ (${db.logs.length})</h3>
            ${isSuperAdmin() ? `<button type="button" class="btn btn-ghost btn-xs text-danger" id="logs-clear">សម្អាតកំណត់ហេតុ</button>` : ''}
          </div>
          <div class="card-body">
            <div class="log-list">
              ${db.logs.map((l) => `
                <div class="log-item">
                  <div>
                    <span class="badge badge-muted">${D.escapeHtml(l.user)}</span>
                    <span style="margin-left:6px">${D.escapeHtml(l.action)}</span>
                  </div>
                  <span class="text-muted" style="font-size:0.76rem;white-space:nowrap">${new Date(l.time).toLocaleString('km-KH')}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
      const lc = body.querySelector('#logs-clear');
      if (lc) lc.onclick = () => { db.logs = []; saveDB(); renderSettings(el); hydrateIcons(el); };
    }
  }

  /* ==========================================================================
     VIEW 9: ABOUT SYSTEM (អំពីប្រព័ន្ធ)
     ========================================================================== */
  function renderAbout(el) {
    setTopbar('អំពីប្រព័ន្ធ', 'ព័ត៌មានអ្នកបង្កើត និងគោលបំណងនៃប្រព័ន្ធ TQC');

    el.innerHTML = `
      <div class="hero-banner" style="margin-bottom:20px">
        <div class="flex items-center gap-3">
          <div style="width:62px;height:62px;border-radius:16px;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.3);display:flex;align-items:center;justify-content:center;flex-shrink:0">
            <span data-icon="award" style="width:30px;height:30px"></span>
          </div>
          <div>
            <h3 style="margin:0 0 4px">ប្រព័ន្ធគ្រប់គ្រងវិញ្ញាសាប្រឡងតេស្ត (TQC)</h3>
            <p style="margin:0">Test Question Collection • វិទ្យាល័យ ប៊ុនរ៉ានី ហ៊ុនសែន ចន្ទ្រា</p>
          </div>
        </div>
      </div>

      <div class="dashboard-grid">
        <div class="card">
          <div class="card-header">
            <h3>ព័ត៌មានអ្នកបង្កើតប្រព័ន្ធ</h3>
            <span class="badge badge-primary">អ្នកអភិវឌ្ឍ</span>
          </div>
          <div class="card-body">
            <div class="flex items-center gap-3 mb-3" style="padding-bottom:16px;border-bottom:1px solid var(--border)">
              <div style="width:58px;height:58px;border-radius:16px;background:linear-gradient(135deg,#1d4ed8,#0ea5e9);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:1.35rem;flex-shrink:0">
                អ
              </div>
              <div>
                <div class="font-bold" style="font-size:1.15rem">លោក អ៊ឹម សុខ</div>
                <div class="text-secondary" style="font-size:0.9rem">គ្រូបង្រៀននៅវិទ្យាល័យ ប៊ុនរ៉ានី ហ៊ុនសែន ចន្ទ្រា ខេត្តស្វាយរៀង</div>
              </div>
            </div>

            <div class="flex-col gap-2">
              <div class="log-item items-center">
                <div class="flex items-center gap-2">
                  <span class="text-primary" data-icon="user"></span>
                  <span class="font-semibold">អ្នកបង្កើតប្រព័ន្ធ៖</span>
                </div>
                <span class="font-bold">លោក អ៊ឹម សុខ</span>
              </div>
              <div class="log-item items-center">
                <div class="flex items-center gap-2">
                  <span class="text-primary" data-icon="book"></span>
                  <span class="font-semibold">ស្ថាប័ន / ទីតាំង៖</span>
                </div>
                <span class="text-right">វិទ្យាល័យ ប៊ុនរ៉ានី ហ៊ុនសែន ចន្ទ្រា ខេត្តស្វាយរៀង</span>
              </div>
              <div class="log-item items-center">
                <div class="flex items-center gap-2">
                  <span class="text-primary" data-icon="phone"></span>
                  <span class="font-semibold">ទូរសព្ទទំនាក់ទំនង៖</span>
                </div>
                <a href="tel:0976111120" class="btn btn-soft-primary btn-sm" style="text-decoration:none">
                  <span data-icon="phone"></span><span>0976111120</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3>គោលបំណងនៃប្រព័ន្ធ</h3>
            <span class="badge badge-success">TQC System</span>
          </div>
          <div class="card-body">
            <div class="alert alert-info mb-3" style="font-size:0.96rem;line-height:1.85">
              ប្រព័ន្ធនេះបង្កើតឡើងក្នុងគោលបំណង ជួយសម្រួលដល់លោកគ្រូ អ្នកគ្រូ ក្នុងការបង្កើតវិញ្ញាសា ងាយក្នុងការគ្រប់គ្រងវិញ្ញាសា និងយកមកប្រើប្រាស់ឡើងវិញ។
            </div>
            <div class="flex-col gap-2" style="font-size:0.88rem;color:var(--text-secondary)">
              <div class="flex items-center gap-2"><span class="text-success" data-icon="check"></span><span>ងាយស្រួលបង្កើត និងរៀបចំវិញ្ញាសាប្រឡងតាមមុខវិជ្ជា និងកម្រិតថ្នាក់ (ទី៧–១២)</span></div>
              <div class="flex items-center gap-2"><span class="text-success" data-icon="check"></span><span>រក្សាទុកសំណួរក្នុងឃ្លាំងសំណួរ ដើម្បីយកមកប្រើប្រាស់ឡើងវិញបានរហ័ស</span></div>
              <div class="flex items-center gap-2"><span class="text-success" data-icon="check"></span><span>បោះពុម្ពក្រដាស A4 ជា PDF និង Word តាមទម្រង់ស្តង់ដារបស់សាលា</span></div>
              <div class="flex items-center gap-2"><span class="text-success" data-icon="check"></span><span>ដំណើរការបានទាំងលើកុំព្យូទ័រ និងទូរសព្ទដៃ</span></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     GLOBAL EVENT WIRING & BOOTSTRAP
     ========================================================================== */
  function init() {
    hydrateIcons(document);
    applyTheme(db.settings.theme || 'light');
    applyDynamicPageStyle();

    // Login Password visibility toggle
    document.getElementById('toggle-login-pwd').onclick = () => {
      const inp = document.getElementById('login-password');
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      document.querySelector('#toggle-login-pwd [data-icon]').innerHTML = D.icon(showing ? 'eye' : 'eyeOff');
    };

    // Login Submit
    document.getElementById('login-form').onsubmit = (e) => {
      e.preventDefault();
      const un = document.getElementById('login-username').value.trim().toLowerCase();
      const pw = document.getElementById('login-password').value;
      const remember = document.getElementById('login-remember').checked;
      const errEl = document.getElementById('login-error');

      const user = db.users.find((u) => u.username.toLowerCase() === un);
      if (!user || D.sha256(pw) !== user.passwordHash) {
        errEl.textContent = 'ឈ្មោះអ្នកប្រើប្រាស់ ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ!';
        errEl.classList.remove('hidden');
        return;
      }

      errEl.classList.add('hidden');
      document.getElementById('login-password').value = '';
      saveSession({ username: user.username, displayName: user.displayName, role: user.role }, remember);
      logActivity(`បានចូលប្រព័ន្ធ (${user.username})`);
      updateAuthVisibility();
      navigate('dashboard');
      showToast(`សូមស្វាគមន៍ ${user.displayName || user.username}!`, 'success');
    };

    // Guest login
    document.getElementById('guest-login-btn').onclick = () => {
      saveSession({ username: 'guest', displayName: 'អ្នកមើលទូទៅ', role: 'guest' }, false);
      updateAuthVisibility();
      navigate('papers');
    };

    // Switch Guest -> Admin Login
    document.getElementById('topbar-switch-admin-btn').onclick = () => {
      saveSession(null);
      updateAuthVisibility();
    };

    // Logout
    document.getElementById('logout-btn').onclick = () => {
      logActivity('បានចាកចេញពីប្រព័ន្ធ');
      saveSession(null);
      updateAuthVisibility();
    };

    // Navigation items (sidebar & mobile bottom nav)
    document.querySelectorAll('.nav-item, .bottom-nav-item').forEach((btn) => {
      btn.onclick = () => navigate(btn.dataset.view);
    });

    // Mobile drawer toggle
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    document.getElementById('open-sidebar-btn').onclick = () => {
      sidebar.classList.add('open');
      overlay.classList.add('show');
    };
    const closeDrawer = () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('show');
    };
    document.getElementById('close-sidebar-btn').onclick = closeDrawer;
    overlay.onclick = closeDrawer;

    // Theme buttons
    document.getElementById('sidebar-theme-btn').onclick = toggleTheme;
    document.getElementById('topbar-theme-btn').onclick = toggleTheme;

    // Topbar New Paper
    document.getElementById('topbar-new-paper-btn').onclick = openNewPaperModal;

    // Modal close
    document.getElementById('modal-close-btn').onclick = closeModal;
    document.getElementById('modal-backdrop').onclick = closeModal;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.getElementById('modal-root').classList.contains('hidden')) {
        closeModal();
      }
    });

    // Hidden JSON import
    document.getElementById('hidden-json-import').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !Array.isArray(parsed.papers) || !Array.isArray(parsed.subjects)) {
            throw new Error('ទម្រង់ឯកសារមិនត្រឹមត្រូវ');
          }
          confirmAction('ស្ដារទិន្នន័យ', `រកឃើញ ${parsed.subjects.length} មុខវិជ្ជា និង ${parsed.papers.length} វិញ្ញាសា។ តើអ្នកចង់ជំនួសទិន្នន័យបច្ចុប្បន្នមែនទេ?`, () => {
            db = parsed;
            saveDB();
            applyTheme(db.settings.theme || 'light');
            logActivity('បានស្ដារទិន្នន័យពីឯកសារ JSON');
            showToast('បានស្ដារទិន្នន័យជោគជ័យ!', 'success');
            navigate('dashboard');
          });
        } catch (err) {
          showToast('ឯកសារ JSON មិនត្រឹមត្រូវ ឬខូចទ្រង់ទ្រាយ!', 'error');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    };

    // Initial render
    updateAuthVisibility();
    if (session) navigate('dashboard');

    // Initialize Firebase Realtime Database Sync across all devices
    if (window.TQCFirebase) {
      window.TQCFirebase.init({
        getLocalData: () => db,
        onStatusChange: (st, info) => {
          updateSyncPill(st, info);
          const tip = document.getElementById('fb-rules-tip');
          if (tip) tip.classList.toggle('hidden', st !== 'permission_denied');
        },
        onRemoteData: (rawVal, isInitial) => {
          const normalized = window.TQCFirebase.normalizeFromCloud(rawVal, D.createSeedData);
          applyMigrations(normalized);

          // Save locally without echoing back to Firebase
          isApplyingRemote = true;
          db = normalized;
          saveDB(db);
          isApplyingRemote = false;

          applyTheme(db.settings.theme || 'light');
          const instLabel = document.getElementById('login-institution-label');
          if (instLabel) instLabel.textContent = db.settings.orgLine2 || db.settings.orgLine1;

          if (!session) return;

          // If current logged-in user was deleted remotely, log them out cleanly
          if (session.role !== 'guest' && !db.users.some((u) => u.username === session.username)) {
            showToast('គណនីរបស់អ្នកត្រូវបានលុបដោយ Admin!', 'warning');
            saveSession(null);
            updateAuthVisibility();
            return;
          }

          // Guard active builder view if paper was approved or deleted by Admin remotely
          if (state.view === 'builder' && state.editingPaperId) {
            const cur = getPaper(state.editingPaperId);
            if (!cur) {
              showToast('វិញ្ញាសានេះត្រូវបានលុបពីឧបករណ៍ផ្សេង!', 'warning');
              navigate('papers');
              return;
            }
            if (!canEditPaper(cur)) {
              showToast(getPaperEditBlockReason(cur), 'warning');
              navigate('papers');
              return;
            }
            // Don't interrupt active typing inside builder on unrelated cloud updates
            const ae = document.activeElement;
            if (!isInitial && ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) {
              updateNavBadges();
              return;
            }
          }

          // Don't wipe form fields if user is actively typing inside a modal
          const modalOpen = !document.getElementById('modal-root').classList.contains('hidden');
          if (modalOpen) {
            updateNavBadges();
            return;
          }

          renderCurrentView();
        }
      });
    } else {
      updateSyncPill('offline');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
