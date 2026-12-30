const { app, BrowserWindow, ipcMain, shell, session, safeStorage, nativeTheme, dialog, Menu, Tray, Notification, nativeImage, powerMonitor } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { LINES, SOURCES } = require('./engine/sources');
const { build } = require('./engine/analyse');
const news = require('./engine/fetch');
const mail = require('./engine/mail');
const daily = require('./engine/daily');
const glance = require('./engine/glance');
const { readArticle } = require('./engine/article');
const ai = require('./engine/ai');

const KEEP_MS = 7 * 864e5;
const PAGE = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;
// The only websites the app may embed, each with its own separate sign-in storage.
const EMBEDS = {
  'persist:whatsapp': { start: 'https://web.whatsapp.com/', hosts: /(^|\.)whatsapp\.(com|net)$/ },
  'persist:outlook': { start: 'https://outlook.live.com/mail/0/?nlp=1', hosts: /(^|\.)(live\.com|office\.com|microsoft\.com|microsoftonline\.com|office365\.com|cloud\.microsoft)$/ },
};

const DEFAULTS = {
  theme: 'system', hidden: [], off: [], feeds: [], saved: [], read: [], whatsapp: false,
  follow: [], alerts: true, recap: true, recapAt: '08:00', background: true, atLogin: false,
  city: null, look: 'retro', folded: [],
};

let win;
let tray;
let quitting = false;
let log; // what has already been announced: { alerted, lastRecap, toldTray }
let counts = { mail: 0, whatsapp: 0 };
const file = (name) => path.join(app.getPath('userData'), name);
function load(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}
function save(name, data) {
  const tmp = file(name + '.tmp');
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file(name));
}
function openWeb(url) {
  const safe = news.webUrl(url || '');
  if (safe) shell.openExternal(safe);
}

let settings;
let cache;
let refreshing = null;

const allSources = () => [...SOURCES, ...settings.feeds].filter((s) => !settings.off.includes(s.id));

function edition() {
  const on = new Set(allSources().map((s) => s.id));
  const now = Date.now();
  const items = cache.items.filter((i) => on.has(i.source) && now - i.time < KEEP_MS);
  const built = build(items, now);
  for (const s of built.stories) s.follow = daily.mentions(`${s.title} ${s.summary}`, settings.follow);
  return { ...built, lines: LINES, sources: [...SOURCES, ...settings.feeds], status: cache.status, updated: cache.updated };
}

function refresh() {
  refreshing ??= (async () => {
    const { items, status } = await news.readAll(allSources());
    const byId = new Map(cache.items.map((i) => [i.id, i]));
    items.forEach((i) => byId.set(i.id, i));
    const now = Date.now();
    const gotSome = Object.values(status).some((s) => s.ok);
    cache = { items: [...byId.values()].filter((i) => now - i.time < KEEP_MS), status, updated: gotSome ? now : cache.updated };
    save('stories.json', cache);
    const ed = edition();
    announce(ed.stories);
    return ed;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

function mailAccount() {
  const a = load('mail.json', null);
  if (!a) return null;
  if (a.kind === 'outlook') return a;
  return { ...a, pass: safeStorage.decryptString(Buffer.from(a.secret, 'base64')) };
}

const push = (name, data) => { if (win && !win.isDestroyed()) win.webContents.send('push', name, data); };
function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/* Notifications */
const shown = new Set(); // keeps each one alive until it is clicked or closed
function notify(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'ui', 'icon.png') });
  shown.add(n);
  n.on('click', () => { shown.delete(n); showWindow(); onClick?.(); });
  n.on('close', () => shown.delete(n));
  n.show();
}
const saveLog = () => save('announced.json', log);
function markAlerted(stories) {
  log.alerted = [...new Set([...log.alerted, ...stories.flatMap((s) => s.reports.map((r) => r.id))])].slice(-2000);
  saveLog();
}
function announce(stories) {
  const found = daily.alertsFor(stories, { follow: settings.follow, alerted: log.alerted });
  if (!found.length) return;
  markAlerted(found);
  // One notification at a time, and none while the news is already in front of you.
  if (!settings.alerts || win?.isFocused()) return;
  const [top] = found;
  notify(daily.mentions(top.title, settings.follow)[0], found.length > 1 ? `${top.title} (and ${found.length - 1} more)` : top.title, () => push('open', top.id));
}
let checking = false;
async function checkRecap() {
  if (checking || !daily.recapDue({ ...settings, lastRecap: log.lastRecap })) return;
  checking = true;
  try {
    push('edition', await refresh());
    log.lastRecap = daily.dayOf(Date.now());
    saveLog();
    push('recap-ready');
    notify('Your recap is ready', 'The news in seven short stories.', () => push('recap'));
  } catch (err) { console.error(err); } finally { checking = false; }
}
function skipRecapToday() {
  if (daily.recapPassed(Date.now(), settings.recapAt) >= 0) { log.lastRecap = daily.dayOf(Date.now()); saveLog(); }
}

/* Tray */
function drawTray() {
  if (!tray) return;
  const unread = counts.mail + counts.whatsapp;
  tray.setImage(nativeImage.createFromPath(path.join(__dirname, 'ui', unread ? 'tray-unread.png' : 'tray.png')));
  const lines = [counts.mail && `Mail: ${counts.mail} unread`, counts.whatsapp && `WhatsApp: ${counts.whatsapp} unread`].filter(Boolean);
  tray.setToolTip(['Throughline', ...lines].join('\n'));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Throughline', click: showWindow },
    { label: 'Recap', click: () => { showWindow(); push('recap'); } },
    ...(lines.length ? [{ type: 'separator' }, ...(counts.mail ? [{ label: lines[0], click: () => { showWindow(); push('panel', 'mail'); } }] : []),
      ...(counts.whatsapp ? [{ label: lines.at(-1), click: () => { showWindow(); push('panel', 'whatsapp'); } }] : [])] : []),
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}
const LOGIN = { args: ['--hidden'] };
function applyLogin() {
  // Only the installed app may start with Windows; a development copy would register itself instead.
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settings.atLogin, ...LOGIN });
}

/* Secrets are encrypted by Windows for this user account. */
function lock(name, value) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt this on your account, so it was not saved.');
  save(name, { secret: safeStorage.encryptString(value).toString('base64') });
}
function unlock(name) {
  const data = load(name, null);
  if (!data) return null;
  try { return safeStorage.decryptString(Buffer.from(data.secret, 'base64')); } catch { return null; }
}

/* Weather and calendar */
const seen = { weather: null, weatherAt: 0, ics: null, icsAt: 0, trouble: '' };
async function readGlance() {
  const link = unlock('calendar.json');
  await Promise.all([
    settings.city && Date.now() - seen.weatherAt > 20 * 60000 && glance.weather(settings.city, app.getLocaleCountryCode() === 'US')
      .then((w) => { seen.weather = w; seen.weatherAt = Date.now(); }, (err) => console.error(err.message)),
    link && Date.now() - seen.icsAt > 10 * 60000 && glance.readCalendar(link)
      .then((ics) => { seen.ics = ics; seen.icsAt = Date.now(); seen.trouble = ''; }, (err) => { seen.trouble = err.message; }),
  ]);
  let events = [];
  if (link && seen.ics) try { events = glance.agenda(seen.ics); } catch (err) { seen.trouble = err.message; }
  return {
    weather: settings.city && seen.weather && Date.now() - seen.weatherAt < 3 * 36e5 ? seen.weather : null,
    calendar: !!link, events, trouble: link ? seen.trouble : '',
  };
}

/* Articles and the AI */
const pages = new Map();
function findStory(id) {
  const item = cache.items.find((i) => i.id === id) || settings.saved.find((s) => s.id === id);
  if (!item) throw new Error('That story is no longer here.');
  return item;
}
function article(id) {
  if (!pages.has(id)) {
    const job = readArticle(findStory(id).url).catch(() => { pages.delete(id); return null; });
    pages.set(id, job);
    if (pages.size > 60) pages.delete(pages.keys().next().value);
  }
  return pages.get(id);
}
let talk = null; // { id, chat, short }: the one conversation that is open
let turn = 0; // goes up whenever a conversation ends, so a late start is dropped
function endTalk() { turn += 1; talk?.chat.stop(); talk = null; }

const calls = {
  article,
  glance: readGlance,
  findCity: (name) => glance.findCity(String(name).slice(0, 80)),
  setCity: (c) => { settings.city = c ? { name: String(c.name), lat: +c.lat, lon: +c.lon } : null; seen.weather = null; seen.weatherAt = 0; save('settings.json', settings); return settings.city; },
  setCalendar: async (link) => {
    if (link === null) fs.rmSync(file('calendar.json'), { force: true });
    else {
      const url = glance.calendarUrl(link);
      const ics = await glance.readCalendar(url);
      glance.agenda(ics); // complains now if it cannot be understood
      lock('calendar.json', url);
    }
    Object.assign(seen, { ics: null, icsAt: 0, trouble: '' });
  },
  aiReady: () => !!unlock('ai.json'),
  aiKey: async (key) => {
    endTalk();
    if (key === null) return fs.rmSync(file('ai.json'), { force: true });
    await ai.checkKey(String(key).trim());
    lock('ai.json', String(key).trim());
  },
  aiAsk: async ({ id, question }) => {
    const key = unlock('ai.json');
    if (!key) throw new Error('Add your AI key in Settings first.');
    if (talk?.id !== id) {
      endTalk();
      const mine = turn, blocks = await article(id);
      if (mine !== turn) return { stopped: true }; // the story was closed meanwhile
      talk = { id, chat: new ai.Talk(ai.connect(key), findStory(id), blocks), short: !blocks };
    }
    const { chat, short } = talk;
    return { ...await chat.ask(question ? String(question).slice(0, 2000) : null, (text) => push('ai', { id, text })), short };
  },
  aiEnd: endTalk,
  start: () => ({ settings, edition: edition(), mail: (({ secret, ...a } = {}) => (a.kind ? a : null))(load('mail.json', {}) || {}) }),
  refresh,
  edition,
  save: (patch) => {
    const had = { ...settings };
    for (const k of Object.keys(DEFAULTS)) if (patch && k in patch) settings[k] = patch[k];
    settings.follow = daily.cleanFollow(settings.follow);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.recapAt)) settings.recapAt = had.recapAt;
    // Changing these must not set off a notification about something that is already past.
    if ((settings.recap && !had.recap) || settings.recapAt !== had.recapAt) { log.lastRecap = null; skipRecapToday(); }
    if (settings.follow.join() !== had.follow.join()) markAlerted(daily.alertsFor(edition().stories, { follow: settings.follow, alerted: log.alerted }));
    if (settings.atLogin !== had.atLogin) applyLogin();
    if (!['retro', 'modern'].includes(settings.look)) settings.look = had.look;
    settings.folded = ['mail', 'whatsapp'].filter((id) => settings.folded?.includes?.(id));
    settings.read = settings.read.slice(-3000);
    save('settings.json', settings);
    applyTheme();
    if (win && !win.isDestroyed()) win.setTitleBarOverlay(bar());
  },
  addFeed: async ({ url, line }) => {
    const safe = news.webUrl(/^https?:/i.test(url) ? url : `https://${url}`);
    if (!safe) throw new Error('That is not a web address.');
    if (!LINES.some((l) => l.id === line)) throw new Error('Choose a line for this feed.');
    const source = { id: 'feed-' + Buffer.from(safe).toString('base64url').slice(-24), name: new URL(safe).hostname.replace(/^www\./, ''), kind: 'rss', url: safe, line, fixed: true, custom: true };
    if ([...SOURCES, ...settings.feeds].some((s) => s.url === safe)) throw new Error('That feed is already on the map.');
    const rows = await news.readSource(source).catch(() => { throw new Error('No RSS or Atom feed was found at that address.'); });
    if (!rows.length) throw new Error('That feed has no dated stories.');
    settings.feeds.push(source);
    save('settings.json', settings);
    return refresh();
  },
  open: openWeb,
  counts: (c) => { counts = { mail: Math.max(0, +c.mail || 0), whatsapp: Math.max(0, +c.whatsapp || 0) }; drawTray(); },
  mailConnect: async (a) => {
    if (a.kind === 'outlook') { save('mail.json', { kind: 'outlook' }); return { kind: 'outlook' }; }
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt the password on this account, so it was not saved.');
    const account = { kind: 'imap', host: String(a.host).trim(), port: +a.port || 993, user: String(a.user).trim(), pass: String(a.pass) };
    // App passwords are shown in groups of four; the spaces are not part of them.
    if (/gmail|yahoo|me\.com/.test(account.host)) account.pass = account.pass.replace(/\s/g, '');
    await mail.inbox(account, 1);
    const { pass, ...rest } = account;
    save('mail.json', { ...rest, secret: safeStorage.encryptString(pass).toString('base64') });
    return rest;
  },
  mailInbox: () => mail.inbox(mailAccount()),
  mailRead: (uid) => mail.message(mailAccount(), uid),
  mailDisconnect: async () => {
    fs.rmSync(file('mail.json'), { force: true });
    await session.fromPartition('persist:outlook').clearStorageData();
  },
  whatsappDisconnect: async () => {
    await session.fromPartition('persist:whatsapp').clearStorageData();
  },
};

for (const [name, fn] of Object.entries(calls)) {
  ipcMain.handle(name, async (event, arg) => {
    if (event.senderFrame?.url.split('#')[0] !== PAGE) throw new Error('Refused');
    try { return { ok: await fn(arg) }; } catch (err) { return { error: err.message || 'Something went wrong' }; }
  });
}

function setUpEmbeds() {
  // WhatsApp Web turns away any browser it does not list by name, so present the Chromium version underneath.
  const ua = session.defaultSession.getUserAgent().replace(/\s(Electron|throughline)\/\S+/gi, '');
  for (const name of Object.keys(EMBEDS)) {
    const s = session.fromPartition(name);
    s.setUserAgent(ua);
    s.setPermissionRequestHandler(async (_wc, permission, done, details) => {
      if (['notifications', 'clipboard-sanitized-write', 'fullscreen', 'persistent-storage'].includes(permission)) return done(true);
      if (permission !== 'media') return done(false);
      const what = (details.mediaTypes || []).includes('video') ? 'camera' : 'microphone';
      const { response } = await dialog.showMessageBox(win, { type: 'question', buttons: ['Allow', 'Block'], defaultId: 1, cancelId: 1, message: `Allow ${name.split(':')[1] === 'whatsapp' ? 'WhatsApp' : 'Outlook'} to use your ${what}?` });
      done(response === 0);
    });
  }
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (event, prefs, params) => {
    const embed = EMBEDS[params.partition];
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, contextIsolation: true, sandbox: true });
    if (!embed || params.src !== embed.start) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => { openWeb(url); return { action: 'deny' }; });
  contents.on('will-navigate', (event, url) => {
    if (contents.getType() !== 'webview') { if (url !== PAGE) event.preventDefault(); return; }
    const embed = Object.entries(EMBEDS).find(([p]) => session.fromPartition(p) === contents.session)?.[1];
    if (!embed || !embed.hosts.test(new URL(url).hostname)) { event.preventDefault(); openWeb(url); }
  });
});

// A newspaper is white paper unless you ask for dark yourself.
function applyTheme() {
  nativeTheme.themeSource = ['light', 'dark'].includes(settings.theme) ? settings.theme : settings.look === 'retro' ? 'light' : 'system';
}
function bar() {
  const dark = nativeTheme.shouldUseDarkColors;
  const paper = settings.look === 'retro' ? ['#141413', '#ffffff'] : ['#121212', '#f3f3f0'];
  return { color: paper[dark ? 0 : 1], symbolColor: dark ? '#f5f5f2' : '#141414', height: 51 };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 920, minWidth: 900, minHeight: 600, show: false,
    title: 'Throughline', icon: path.join(__dirname, 'ui', 'icon.png'),
    backgroundColor: bar().color, titleBarStyle: 'hidden', titleBarOverlay: bar(),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, webviewTag: true },
  });
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  win.on('close', (event) => {
    if (quitting || !settings.background) return;
    event.preventDefault();
    win.hide();
    if (!log.toldTray) {
      log.toldTray = true; saveLog();
      notify('Throughline is still running', 'Find it by the clock. Right-click it to quit.');
    }
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

if (process.env.THROUGHLINE_DATA) app.setPath('userData', process.env.THROUGHLINE_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('app.throughline.desktop');
  app.on('second-instance', showWindow);
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    const stored = load('settings.json', null);
    settings = { ...structuredClone(DEFAULTS), ...stored };
    cache = load('stories.json', { items: [], status: {}, updated: 0 });
    log = { alerted: [], lastRecap: null, toldTray: false, ...load('announced.json', {}) };
    if (!stored) skipRecapToday();
    if (app.isPackaged) settings.atLogin = app.getLoginItemSettings(LOGIN).openAtLogin; // Windows has the last word
    applyTheme();
    nativeTheme.on('updated', () => { if (win && !win.isDestroyed()) win.setTitleBarOverlay(bar()); });
    if (app.isPackaged) Menu.setApplicationMenu(null);
    setUpEmbeds();
    createWindow();
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'tray.png')));
    tray.on('click', showWindow);
    drawTray();
    const update = () => refresh().then((ed) => push('edition', ed), (err) => console.error(err));
    setInterval(update, 10 * 60000);
    setInterval(checkRecap, 20000);
    powerMonitor.on('resume', () => setTimeout(update, 8000)); // give Wi-Fi a moment
  });
}
