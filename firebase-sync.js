/* ==========================================================================
   TQC - Firebase Realtime Database Cloud Sync Module
   Keeps all devices (PC, Mobile, Admin, Users) synchronized in real time.
   ========================================================================== */

(function (global) {
  'use strict';

  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBVpTlxaDPgfiPePV1WdNBrEOZQFL1jPNU',
    authDomain: 'ch-tqc.firebaseapp.com',
    databaseURL: 'https://ch-tqc-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'ch-tqc',
    storageBucket: 'ch-tqc.firebasestorage.app',
    messagingSenderId: '41225802599',
    appId: '1:41225802599:web:278bfb0db1e339bd4ad5c2',
    measurementId: 'G-0EY07J6B8Y'
  };

  const DB_PATH = 'tqc_db';
  const CLIENT_ID = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);

  let fbApp = null;
  let fbDb = null;
  let dbRef = null;
  let connRef = null;
  let initialized = false;
  let hasCompletedInitialFetch = false;
  let pushTimer = null;
  let pendingData = null;
  let status = 'connecting'; // 'connecting' | 'connected' | 'syncing' | 'offline' | 'permission_denied' | 'error'
  let lastSyncedAt = null;
  let lastError = '';
  let callbacks = {
    onRemoteData: null,
    onStatusChange: null,
    getLocalData: null
  };

  function setStatus(nextStatus, errMsg = '') {
    status = nextStatus;
    lastError = errMsg || '';
    if (typeof callbacks.onStatusChange === 'function') {
      callbacks.onStatusChange(status, { lastSyncedAt, lastError });
    }
  }

  /* Strip undefined values and clone safely before sending to Firebase */
  function sanitizeForCloud(obj) {
    const clean = JSON.parse(JSON.stringify(obj));
    clean._meta = {
      updatedAt: Date.now(),
      updatedByClient: CLIENT_ID
    };
    return clean;
  }

  /* Firebase converts empty/sparse arrays to null or objects — restore cleanly */
  function toArray(val) {
    if (Array.isArray(val)) return val.filter((x) => x !== null && x !== undefined);
    if (val && typeof val === 'object') {
      return Object.keys(val)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => val[k])
        .filter((x) => x !== null && x !== undefined);
    }
    return [];
  }

  function normalizeFromCloud(raw, seedFactory) {
    const seed = seedFactory();
    const out = {
      subjects: toArray(raw.subjects),
      questionBank: toArray(raw.questionBank),
      papers: toArray(raw.papers),
      users: toArray(raw.users),
      logs: toArray(raw.logs),
      settings: Object.assign({}, seed.settings, raw.settings || {})
    };
    out.settings.margins = Object.assign({}, seed.settings.margins, (raw.settings && raw.settings.margins) || {});
    if (!out.users.length) out.users = seed.users;

    // Normalize nested arrays inside papers and questions
    out.papers = out.papers.map((p) => {
      const paper = Object.assign({}, p);
      paper.sections = toArray(paper.sections).map((sec) => {
        const s = Object.assign({}, sec);
        s.questions = toArray(s.questions).map((q) => normalizeQuestion(q));
        return s;
      });
      return paper;
    });
    out.questionBank = out.questionBank.map((q) => normalizeQuestion(q));
    return out;
  }

  function normalizeQuestion(q) {
    const out = Object.assign({}, q);
    if (out.options !== undefined) out.options = toArray(out.options);
    if (out.pairs !== undefined) out.pairs = toArray(out.pairs);
    return out;
  }

  function pushNow(data) {
    if (!initialized || !dbRef) return Promise.resolve(false);
    if (!hasCompletedInitialFetch) {
      // Queue until we verify whether cloud already has data so we don't overwrite it blindly
      pendingData = data;
      return Promise.resolve(false);
    }
    clearTimeout(pushTimer);
    pushTimer = null;
    pendingData = null;
    setStatus('syncing');
    return dbRef
      .set(sanitizeForCloud(data))
      .then(() => {
        lastSyncedAt = new Date().toISOString();
        setStatus('connected');
        return true;
      })
      .catch((err) => {
        const code = (err && err.code) || '';
        const msg = (err && err.message) || String(err);
        if (code.includes('PERMISSION_DENIED') || msg.toLowerCase().includes('permission_denied')) {
          setStatus('permission_denied', 'Firebase Rules មិនទាន់អនុញ្ញាតឱ្យសរសេរ/អានទេ');
        } else {
          setStatus('offline', msg);
        }
        return false;
      });
  }

  function schedulePush(data, immediate = false) {
    if (!initialized || !dbRef) return;
    pendingData = data;
    if (immediate) {
      pushNow(data);
      return;
    }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      if (pendingData) pushNow(pendingData);
    }, 450);
  }

  function pullOnce() {
    if (!initialized || !dbRef) return Promise.resolve(false);
    setStatus('syncing');
    return dbRef
      .once('value')
      .then((snap) => {
        hasCompletedInitialFetch = true;
        if (snap.exists()) {
          const val = snap.val();
          lastSyncedAt = new Date().toISOString();
          setStatus('connected');
          if (typeof callbacks.onRemoteData === 'function') {
            callbacks.onRemoteData(val, true);
          }
          return true;
        }
        // Cloud empty — seed cloud from local
        if (typeof callbacks.getLocalData === 'function') {
          return pushNow(callbacks.getLocalData());
        }
        setStatus('connected');
        return true;
      })
      .catch((err) => {
        const msg = (err && err.message) || String(err);
        if (msg.toLowerCase().includes('permission_denied')) {
          setStatus('permission_denied', 'Firebase Rules មិនទាន់អនុញ្ញាតឱ្យអាន/សរសេរទេ');
        } else {
          setStatus('offline', msg);
        }
        return false;
      });
  }

  function init(opts = {}) {
    callbacks = Object.assign(callbacks, opts);
    if (!global.firebase || typeof global.firebase.initializeApp !== 'function') {
      setStatus('offline', 'មិនអាចផ្ទុក Firebase SDK បានទេ (គ្មានអ៊ីនធឺណិត)');
      return false;
    }

    try {
      fbApp = global.firebase.apps && global.firebase.apps.length
        ? global.firebase.app()
        : global.firebase.initializeApp(FIREBASE_CONFIG);
      fbDb = global.firebase.database(fbApp);
      dbRef = fbDb.ref(DB_PATH);
      connRef = fbDb.ref('.info/connected');
      initialized = true;
      setStatus('connecting');

      // Monitor real-time connection state
      connRef.on('value', (snap) => {
        const connected = snap.val() === true;
        if (!connected) {
          if (status !== 'permission_denied') setStatus('offline');
        } else if (hasCompletedInitialFetch && status !== 'permission_denied') {
          setStatus('connected');
          // Flush queued offline edits if any
          if (pendingData) pushNow(pendingData);
        }
      });

      // Listen for real-time updates from ALL devices
      dbRef.on(
        'value',
        (snap) => {
          const isInitial = !hasCompletedInitialFetch;
          hasCompletedInitialFetch = true;

          if (!snap.exists()) {
            // Cloud database is empty: seed it with this device's current database
            const localData = pendingData || (typeof callbacks.getLocalData === 'function' ? callbacks.getLocalData() : null);
            if (localData) {
              pushNow(localData);
            } else {
              setStatus('connected');
            }
            return;
          }

          const val = snap.val();
          lastSyncedAt = new Date().toISOString();
          setStatus('connected');

          // Ignore echoes of our own writes (unless it's the initial hydration)
          if (!isInitial && val && val._meta && val._meta.updatedByClient === CLIENT_ID) {
            return;
          }

          if (typeof callbacks.onRemoteData === 'function') {
            callbacks.onRemoteData(val, isInitial);
          }

          // If user made edits before initial fetch completed, don't lose them
          if (isInitial && pendingData) {
            pendingData = null;
          }
        },
        (err) => {
          const msg = (err && err.message) || String(err);
          if (msg.toLowerCase().includes('permission_denied')) {
            setStatus('permission_denied', 'Firebase Rules មិនទាន់អនុញ្ញាតឱ្យអាន/សរសេរទេ');
          } else {
            setStatus('error', msg);
          }
        }
      );

      // Flush pending writes when closing tab
      window.addEventListener('beforeunload', () => {
        if (pendingData && initialized && hasCompletedInitialFetch) {
          try {
            dbRef.set(sanitizeForCloud(pendingData));
          } catch (e) {}
        }
      });

      return true;
    } catch (e) {
      setStatus('error', e.message || String(e));
      return false;
    }
  }

  global.TQCFirebase = {
    config: FIREBASE_CONFIG,
    dbPath: DB_PATH,
    init,
    schedulePush,
    pushNow,
    pullOnce,
    normalizeFromCloud,
    getStatus: () => ({ status, lastSyncedAt, lastError, initialized, hasCompletedInitialFetch })
  };
})(window);
