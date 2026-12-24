// Keeps the game the same on every phone, using Firebase. Does nothing until config.js is filled in.
const H = window.Homestead, cfg = window.HOMESTEAD_FIREBASE;

if (cfg) start();

async function start() {
  let fb;
  try { fb = await import('./firebase.js'); }
  catch (e) { return fail('Could not load the sharing code. Your changes are kept on this phone.', () => location.reload()); }

  const app = fb.initializeApp(cfg);
  const auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  const db = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() })
  });
  if (cfg.emulator && location.hostname === 'localhost') { // automated tests only
    fb.connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    fb.connectFirestoreEmulator(db, 'localhost', 8080);
  }
  const main = fb.doc(db, 'homes', 'main'), months = fb.collection(db, 'homes', 'main', 'history');
  let stops = [], user = null;
  const waiting = { main: false, history: false };

  // ---- Turning game pieces into documents, and back ----
  // One document holds the homestead; history has one document per month.
  function documents(keys, value) {
    const home = {}, history = {};
    for (const key of keys) {
      const path = key.split('/');
      let at = home;
      if (path[0] === 'history') { at = history[path[1]] = history[path[1]] || {}; path.splice(0, 2); }
      while (path.length > 1) { const p = path.shift(); at = at[p] = at[p] || {}; }
      at[path[0]] = value(key);
    }
    return { home, history };
  }
  function piecesOfHome(data) {
    const f = {};
    for (const [k, v] of Object.entries(data)) {
      if (k === 'jobs') for (const [id, j] of Object.entries(v)) for (const [a, b] of Object.entries(j)) f[`jobs/${id}/${a}`] = b;
      else if (v && typeof v === 'object') for (const [a, b] of Object.entries(v)) f[`${k}/${a}`] = b;
      else f[k] = v;
    }
    return f;
  }
  function piecesOfHistory(snap) {
    const f = {};
    snap.forEach(d => { for (const [id, e] of Object.entries(d.data())) f[`history/${d.id}/${id}`] = e; });
    return f;
  }

  // ---- Sending ----
  function push() {
    const now = H.flat(H.state), was = H.base, keys = H.changed(was, now);
    H.base = now;
    if (!keys.length) return;
    const { home, history } = documents(keys, k =>
      now[k] === undefined ? fb.deleteField()
        : H.COUNTERS.includes(k) && typeof was[k] === 'number' ? fb.increment(now[k] - was[k])
          : now[k]);
    const kept = new Set(Object.keys(now).filter(k => k.startsWith('jobs/')).map(k => k.split('/')[1]));
    for (const id of Object.keys(home.jobs || {})) if (!kept.has(id)) home.jobs[id] = fb.deleteField();
    const batch = fb.writeBatch(db);
    if (Object.keys(home).length) batch.set(main, home, { merge: true });
    for (const [m, entries] of Object.entries(history)) batch.set(fb.doc(months, m), entries, { merge: true });
    batch.commit().catch(problem);
  }

  // ---- Receiving ----
  function receive(part, pieces) {
    const isHistory = k => k.startsWith('history/'), f = {};
    for (const [k, v] of Object.entries(H.flat(H.state))) if (isHistory(k) !== (part === 'history')) f[k] = v;
    Object.assign(f, pieces);
    const news = H.changed(H.flat(H.state), f).length > 0;
    H.base = f;
    if (news) H.replace(f);
  }
  function note(part, snap) {
    waiting[part] = snap.metadata.hasPendingWrites;
    const w = waiting.main || waiting.history, off = snap.metadata.fromCache;
    if (w !== H.waiting || off !== H.offline) { H.waiting = w; H.offline = off; H.refresh(); }
  }
  function listen() {
    localStorage.setItem(H.LINK, cfg.projectId);
    H.push = push;
    const base = localStorage.getItem(H.BASE);
    if (base) { H.base = JSON.parse(base); }
    push(); // anything done before we were connected
    localStorage.removeItem(H.BASE);
    const live = { includeMetadataChanges: true };
    stops = [
      fb.onSnapshot(main, live, s => {
        if (s.exists()) { receive('main', piecesOfHome(s.data())); note('main', s); }
      }, problem),
      fb.onSnapshot(months, live, s => {
        if (!(s.empty && s.metadata.fromCache)) receive('history', piecesOfHistory(s));
        note('history', s);
      }, problem)
    ];
    set('on');
  }
  function unlisten() { stops.forEach(f => f()); stops = []; H.push = null; }

  // ---- Joining ----
  async function connect() {
    unlisten();
    if (localStorage.getItem(H.LINK) === cfg.projectId) return listen();
    set('starting');
    try {
      const home = await fb.getDocFromServer(main);
      if (!home.exists()) return set('empty');
      await join(home);
    } catch (e) { problem(e); }
  }
  async function join(home) {
    const history = await fb.getDocsFromServer(months);
    localStorage.setItem(H.OLD, JSON.stringify(H.state));
    localStorage.removeItem(H.BASE);
    H.base = { ...piecesOfHome(home.data()), ...piecesOfHistory(history) };
    H.replace(H.base);
    listen();
    H.toast('This phone now shows the shared homestead. Choose who is playing on Home.');
  }
  H.share = async () => {
    set('starting');
    try {
      const all = H.flat(H.state);
      const { home, history } = documents(Object.keys(all), k => all[k]);
      const created = await fb.runTransaction(db, async t => {
        if ((await t.get(main)).exists()) return false; // the other phone got there first
        t.set(main, home);
        for (const [m, entries] of Object.entries(history)) t.set(fb.doc(months, m), entries);
        return true;
      });
      if (!created) return connect();
      localStorage.removeItem(H.BASE);
      H.base = all;
      listen();
      H.toast('Your homestead is shared. Now sign in on the other phone.');
    } catch (e) { problem(e); }
  };
  H.retry = connect;
  H.signOut = () => fb.signOut(auth);
  H.signIn = async (email, password) => {
    set('starting');
    try { await fb.signInWithEmailAndPassword(auth, email, password); }
    catch (e) {
      set('signedout', e.code === 'auth/network-request-failed' ? 'No connection. Try again when you are online.'
        : e.code === 'auth/too-many-requests' ? 'Too many tries. Wait a few minutes.'
          : /credential|password|user|email/.test(e.code) ? 'That email or password is not right.' : 'Could not sign in: ' + e.code);
    }
  };
  function problem(e) {
    console.error(e);
    unlisten();
    fail(e.code === 'permission-denied' ? 'This login is not allowed to open the homestead. Check the rules in Firebase.'
      : e.code === 'unavailable' ? 'No connection. Try again when you are online.'
        : e.code === 'resource-exhausted' ? 'Firebase\'s free daily limit has been reached. It resets overnight.'
          : 'Sharing has stopped: ' + (e.code || e.message), connect);
  }

  fb.onAuthStateChanged(auth, u => {
    user = u;
    if (user) connect(); else { unlisten(); set('signedout'); }
  });
}

function set(status, problem = '') { H.status = status; H.problem = problem; H.refresh(); }
function fail(message, retry) { H.retry = retry; set('problem', message); }
