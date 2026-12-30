import { $, $$, esc, state, keep, stamp, say } from './core.js';

const PROVIDERS = {
  gmail: { name: 'Gmail', host: 'imap.gmail.com', help: 'https://myaccount.google.com/apppasswords' },
  yahoo: { name: 'Yahoo Mail', host: 'imap.mail.yahoo.com', help: 'https://login.yahoo.com/account/security' },
  icloud: { name: 'iCloud Mail', host: 'imap.mail.me.com', help: 'https://account.apple.com' },
  outlook: { name: 'Outlook or Hotmail' },
  other: { name: 'Another provider' },
};
const OUTLOOK = 'https://outlook.live.com/mail/0/?nlp=1';
const body = (id) => $(`#${id} .body`);
const count = { mail: 0, whatsapp: 0 };
let provider = 'gmail', box = null, failed = '', timer = null, reading = false;

export function show(id) {
  $('#side').classList.toggle('open', !!id);
  $$('.drawer').forEach((d) => d.classList.toggle('on', d.id === id));
}
function head(id, title, buttons = []) {
  const el = $(`#${id} .head`);
  el.innerHTML = `<h2>${title}</h2>${buttons.map(([name], i) => `<button data-i="${i}">${name}</button>`).join('')}<button data-close>Close</button>`;
  $$('[data-i]', el).forEach((b) => { b.onclick = buttons[+b.dataset.i][1]; });
  $('[data-close]', el).onclick = () => show(null);
}
function setCount(id, n) {
  if (count[id] !== n) { count[id] = n; app.counts({ ...count }).catch((e) => console.error(e)); }
  cards();
}

/* The two small cards */
function cards() {
  const title = (id, name) => `<h2>${name}${count[id] ? `<b aria-label="${count[id]} unread">${count[id] > 99 ? '99+' : count[id]}</b>` : ''}</h2>`;
  const m = $('#card-mail'), w = $('#card-whatsapp');
  const open = (name) => `<div class="row"><button class="quiet">${name}</button></div>`;
  if (!state.mail) m.innerHTML = `${title('mail', 'Mail')}<p class="soft">Your inbox, beside the news.</p>${open('Connect')}`;
  else if (state.mail.kind === 'outlook') m.innerHTML = `${title('mail', 'Mail')}<p class="soft">Outlook is ready.</p>${open('Open')}`;
  else if (!box) m.innerHTML = `${title('mail', 'Mail')}<p class="${failed ? 'err' : 'soft'}">${esc(failed || 'Reading your inbox')}</p>`;
  else m.innerHTML = title('mail', 'Mail') + (box.messages.slice(0, 4).map((x) => `<button class="peek" data-uid="${+x.uid}"><span>${esc(x.from)}</span><span>${esc(x.subject)}</span></button>`).join('') || '<p class="soft">Your inbox is empty.</p>');
  w.innerHTML = title('whatsapp', 'WhatsApp') + (!state.settings.whatsapp ? `<p class="soft">Your chats, beside the news.</p>${open('Connect')}`
    : `<p class="soft">${count.whatsapp ? `${count.whatsapp} unread ${count.whatsapp === 1 ? 'chat' : 'chats'}` : 'Open to see your chats.'}</p>${open('Open')}`);
}
$('#card-mail').onclick = (e) => {
  show('mail');
  const p = e.target.closest('[data-uid]');
  if (p) read(box.messages.find((x) => x.uid === +p.dataset.uid));
};
$('#card-whatsapp').onclick = () => show('whatsapp');

/* Websites shown in a drawer */
function embed(id, partition, src) {
  const el = body(id), v = document.createElement('webview');
  v.setAttribute('partition', partition);
  v.setAttribute('src', src);
  v.setAttribute('allowpopups', '');
  v.addEventListener('dom-ready', () => { v.ready = true; fit(v); });
  v.addEventListener('page-title-updated', (e) => setCount(id, +(e.title.match(/\((\d+)\)/)?.[1] || 0)));
  v.addEventListener('did-fail-load', (e) => {
    if (!e.isMainFrame || e.errorCode === -3) return;
    el.innerHTML = '<div class="setup"><p>This page could not be reached. Check your connection.</p><button class="dark">Try again</button></div>';
    $('button', el).onclick = () => embed(id, partition, src);
  });
  new ResizeObserver(() => fit(v)).observe(v);
  el.replaceChildren(v);
}
// These sites are made for wide windows, so scale them to suit the drawer.
function fit(v) { if (v.ready && v.isConnected && v.offsetWidth) v.setZoomFactor(Math.max(0.6, Math.min(1, v.offsetWidth / 720))); }

export function whatsapp() {
  cards();
  if (state.settings.whatsapp) {
    head('whatsapp', 'WhatsApp', [['Disconnect', async () => {
      body('whatsapp').replaceChildren();
      try { await app.whatsappDisconnect(); } catch (e) { console.error(e); }
      keep({ whatsapp: false }); setCount('whatsapp', 0); whatsapp(); show(null);
    }]]);
    return embed('whatsapp', 'persist:whatsapp', 'https://web.whatsapp.com/');
  }
  head('whatsapp', 'WhatsApp');
  body('whatsapp').innerHTML = `<div class="setup"><h3>Link your phone</h3><p>On your phone, open WhatsApp, then Linked devices, then Link a device. Scan the code that appears here.</p>
    <button class="dark">Show the code</button><p class="soft">This is the official WhatsApp Web. Throughline does not read your chats.</p></div>`;
  $('button', body('whatsapp')).onclick = () => { keep({ whatsapp: true }); whatsapp(); };
}

export function mail() {
  clearInterval(timer);
  box = null; failed = ''; reading = false; setCount('mail', 0);
  if (!state.mail) return connect();
  head('mail', 'Mail', [['Disconnect', async () => {
    try { await app.mailDisconnect(); state.mail = null; mail(); show(null); } catch (e) { body('mail').innerHTML = `<p class="err setup">${esc(say(e))}</p>`; }
  }]]);
  if (state.mail.kind === 'outlook') return embed('mail', 'persist:outlook', OUTLOOK);
  body('mail').innerHTML = '<p class="soft setup">Reading your inbox</p>';
  check();
  timer = setInterval(check, 180000);
}
function connect() {
  const el = body('mail'), p = PROVIDERS[provider];
  head('mail', 'Mail');
  el.innerHTML = `<form class="setup"><label>Provider<select id="mail-kind">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}"${k === provider ? ' selected' : ''}>${v.name}</option>`).join('')}</select></label>
    ${provider === 'outlook' ? '<p class="soft">You sign in on Microsoft’s own page.</p>' : `
    ${provider === 'other' ? '<label>Mail server (IMAP)<input id="mail-host" required placeholder="imap.example.com"></label>' : ''}
    <label>Email address<input id="mail-user" type="email" required autocomplete="off"></label>
    <label>${p.help ? 'App password' : 'Password'}<input id="mail-pass" type="password" required autocomplete="off"></label>
    ${p.help ? `<p class="soft">${p.name} needs an app password here, not your normal one. <button type="button" class="link" id="mail-help"><u>Get one</u></button></p>` : ''}`}
    <button class="dark">Connect</button><p class="err" id="mail-err" role="alert" hidden></p>
    ${provider === 'outlook' ? '' : '<p class="soft">Windows encrypts the password on this PC. Throughline can only read your inbox, never send or delete.</p>'}</form>`;
  $('#mail-kind').onchange = (e) => { provider = e.target.value; connect(); };
  if ($('#mail-help')) $('#mail-help').onclick = () => app.open(p.help);
  $('form', el).onsubmit = async (e) => {
    e.preventDefault();
    const go = $('.dark', el), err = $('#mail-err');
    go.disabled = true; go.textContent = 'Connecting'; err.hidden = true;
    try {
      state.mail = await app.mailConnect(provider === 'outlook' ? { kind: 'outlook' } : { host: p.host || $('#mail-host').value, user: $('#mail-user').value, pass: $('#mail-pass').value });
      mail();
    } catch (x) { err.textContent = say(x); err.hidden = false; go.disabled = false; go.textContent = 'Connect'; }
  };
}
async function check() {
  try {
    box = await app.mailInbox();
    failed = '';
    setCount('mail', box.unread);
    if (!reading) inbox();
  } catch (e) {
    failed = say(e);
    if (!box) { cards(); body('mail').innerHTML = `<p class="err setup">${esc(failed)}</p>`; }
  }
}
function inbox() {
  reading = false;
  const el = body('mail');
  el.innerHTML = box.messages.map((m) => `<button class="msg${m.unread ? ' un' : ''}" data-uid="${+m.uid}"><span>${esc(m.from)}</span><time>${stamp(m.time)}</time><span class="sub">${esc(m.subject)}</span></button>`).join('') || '<p class="soft setup">Your inbox is empty.</p>';
  $$('.msg', el).forEach((b) => { b.onclick = () => read(box.messages.find((m) => m.uid === +b.dataset.uid)); });
}
async function read(m) {
  reading = true;
  const el = body('mail'), gmail = /gmail/.test(state.mail.host) && m.messageId;
  el.innerHTML = `<div class="letter"><div class="row"><button class="quiet" id="mail-back">Inbox</button>${gmail ? '<button class="quiet" id="mail-web">Reply in Gmail</button>' : ''}</div><h3>${esc(m.subject)}</h3><p class="soft" id="mail-who">${esc(m.from)}, ${stamp(m.time)}</p><pre>Opening</pre></div>`;
  const pre = $('pre', el);
  $('#mail-back').onclick = inbox;
  if (gmail) $('#mail-web').onclick = () => app.open(`https://mail.google.com/mail/u/${encodeURIComponent(state.mail.user)}/#search/rfc822msgid%3A${encodeURIComponent(m.messageId.replace(/[<>]/g, ''))}`);
  try {
    const full = await app.mailRead(m.uid);
    if (!pre.isConnected) return;
    if (full.attachments.length) $('#mail-who').textContent += `. Attached: ${full.attachments.join(', ')}`;
    pre.textContent = full.text || 'This message has no text.';
  } catch (e) { pre.textContent = say(e); }
}
