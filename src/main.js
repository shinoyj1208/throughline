const { app, BrowserWindow, ipcMain, shell, session, safeStorage, nativeTheme, dialog, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { LINES, SOURCES } = require('./engine/sources');
const { build } = require('./engine/analyse');
const news = require('./engine/fetch');
const mail = require('./engine/mail');

const KEEP_MS = 7 * 864e5;
const PAGE = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;
// The only websites the app may embed, each with its own separate sign-in storage.
const EMBEDS = {
  'persist:whatsapp': { start: 'https://web.whatsapp.com/', hosts: /(^|\.)whatsapp\.(com|net)$/ },
  'persist:outlook': { start: 'https://outlook.live.com/mail/0/?nlp=1', hosts: /(^|\.)(live\.com|office\.com|microsoft\.com|microsoftonline\.com|office365\.com|cloud\.microsoft)$/ },
};

const DEFAULTS = {
  theme: 'system', hidden: [], off: [], feeds: [], watch: [], saved: [], read: [], lastSeen: 0,
  dock: { mail: true, whatsapp: true }, widths: { mail: 300, whatsapp: 400 }, whatsapp: false,
};

let win;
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
  return { ...build(items, now), lines: LINES, sources: [...SOURCES, ...settings.feeds], status: cache.status, updated: cache.updated };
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
    return edition();
  })().finally(() => { refreshing = null; });
  return refreshing;
}

function mailAccount() {
  const a = load('mail.json', null);
  if (!a) return null;
  if (a.kind === 'outlook') return a;
  return { ...a, pass: safeStorage.decryptString(Buffer.from(a.secret, 'base64')) };
}

const calls = {
  start: () => ({ settings, edition: edition(), mail: (({ secret, ...a } = {}) => (a.kind ? a : null))(load('mail.json', {}) || {}) }),
  refresh,
  edition,
  save: (patch) => {
    for (const k of Object.keys(DEFAULTS)) if (patch && k in patch) settings[k] = patch[k];
    settings.read = settings.read.slice(-3000);
    save('settings.json', settings);
    nativeTheme.themeSource = ['light', 'dark'].includes(settings.theme) ? settings.theme : 'system';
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
  discussion: news.discussion,
  exploited: news.exploited,
  newRepos: news.newRepos,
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

function bar() {
  const dark = nativeTheme.shouldUseDarkColors;
  return { color: dark ? '#0e1116' : '#ffffff', symbolColor: dark ? '#f2f4f7' : '#10131a', height: 55 };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 920, minWidth: 900, minHeight: 600, show: false,
    title: 'Throughline', icon: path.join(__dirname, 'ui', 'icon.png'),
    backgroundColor: bar().color, titleBarStyle: 'hidden', titleBarOverlay: bar(),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, webviewTag: true },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

if (process.env.THROUGHLINE_DATA) app.setPath('userData', process.env.THROUGHLINE_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('app.throughline.desktop');
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    const stored = load('settings.json', {});
    settings = { ...structuredClone(DEFAULTS), ...stored };
    cache = load('stories.json', { items: [], status: {}, updated: 0 });
    nativeTheme.themeSource = settings.theme;
    nativeTheme.on('updated', () => { if (win && !win.isDestroyed()) win.setTitleBarOverlay(bar()); });
    if (app.isPackaged) Menu.setApplicationMenu(null);
    setUpEmbeds();
    createWindow();
  });
}
