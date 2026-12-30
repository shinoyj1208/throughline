import { $, $$, esc, state, keep, stamp, say, emit } from './core.js';

const PROVIDERS = {
  gmail: { name: 'Gmail', host: 'imap.gmail.com', help: 'https://myaccount.google.com/apppasswords' },
  yahoo: { name: 'Yahoo Mail', host: 'imap.mail.yahoo.com', help: 'https://login.yahoo.com/account/security' },
  icloud: { name: 'iCloud Mail', host: 'imap.mail.me.com', help: 'https://account.apple.com' },
  outlook: { name: 'Outlook or Hotmail' },
  other: { name: 'Another provider' },
};
const parts = (id) => ({ el: $('#' + id), head: $(`#${id} .head`), body: $(`#${id} .body`) });
const badge = (id, n) => { const b = $(`[data-dock=${id}] b`); b.hidden = !n; b.textContent = n > 99 ? '99+' : n; };
let provider = 'gmail', box = null, timer = null, wide = null;

export function layoutDock() {
  for (const id of ['mail', 'whatsapp']) {
    const el = $('#' + id);
    el.hidden = !state.settings.dock[id];
    el.classList.toggle('wide', wide === id);
    el.style.width = `${state.settings.widths[id]}px`;
    $(`[data-dock=${id}]`).setAttribute('aria-pressed', !el.hidden);
  }
  fit();
}
function heading(id, title, extra = '') {
  const { head } = parts(id);
  head.innerHTML = `<h2>${title}</h2><span class="grow"></span>${extra}<button data-wide>${wide === id ? 'Shrink' : 'Enlarge'}</button><button data-hide>Hide</button>`;
  $('[data-wide]', head).onclick = (e) => { wide = wide === id ? null : id; e.target.textContent = wide ? 'Shrink' : 'Enlarge'; layoutDock(); };
  $('[data-hide]', head).onclick = () => toggle(id);
}
function toggle(id) {
  if (wide === id) { wide = null; heading1(id); }
  keep({ dock: { ...state.settings.dock, [id]: !state.settings.dock[id] } });
  layoutDock();
}
const heading1 = (id) => { const b = $(`#${id} [data-wide]`); if (b) b.textContent = 'Enlarge'; };
$$('[data-dock]').forEach((b) => { b.onclick = () => toggle(b.dataset.dock); });

$$('.grip').forEach((g) => {
  g.addEventListener('pointerdown', (e) => {
    const id = g.dataset.grip, el = $('#' + id), start = e.clientX, w = el.offsetWidth;
    g.setPointerCapture(e.pointerId);
    document.body.classList.add('sizing');
    $$('webview').forEach((v) => { v.style.pointerEvents = 'none'; });
    g.onpointermove = (m) => { state.settings.widths[id] = Math.max(240, Math.min(720, w + start - m.clientX)); el.style.width = `${state.settings.widths[id]}px`; };
    g.onpointerup = () => { g.onpointermove = g.onpointerup = null; $$('webview').forEach((v) => { v.style.pointerEvents = ''; }); keep({ widths: { ...state.settings.widths } }); fit(); };
  });
});

/* Websites shown in a panel */
function embed(id, partition, src) {
  const { body } = parts(id);
  body.replaceChildren();
  const v = document.createElement('webview');
  v.setAttribute('partition', partition);
  v.setAttribute('src', src);
  v.setAttribute('allowpopups', '');
  v.addEventListener('dom-ready', () => { v.ready = true; fit(); });
  v.addEventListener('page-title-updated', (e) => badge(id, +(e.title.match(/\((\d+)\)/)?.[1] || 0)));
  v.addEventListener('did-fail-load', (e) => {
    if (!e.isMainFrame || e.errorCode === -3) return;
    body.innerHTML = '<div class="connect"><p>This page could not be reached. Check your connection.</p><button class="solid">Try again</button></div>';
    $('button', body).onclick = () => embed(id, partition, src);
  });
  body.append(v);
}
/** These sites are built for wide windows, so scale them to suit the panel. */
function fit() {
  for (const v of $$('webview')) if (v.ready && v.offsetWidth) v.setZoomFactor(Math.max(0.6, Math.min(1, v.offsetWidth / 760)));
}

/* WhatsApp */
export function whatsapp() {
  const { body } = parts('whatsapp');
  if (state.settings.whatsapp) {
    heading('whatsapp', 'WhatsApp', '<button data-off>Disconnect</button>');
    $('#whatsapp [data-off]').onclick = async () => {
      body.replaceChildren();
      try { await app.whatsappDisconnect(); } catch (e) { console.error(e); }
      keep({ whatsapp: false }); badge('whatsapp', 0); whatsapp();
    };
    return embed('whatsapp', 'persist:whatsapp', 'https://web.whatsapp.com/');
  }
  heading('whatsapp', 'WhatsApp');
  body.innerHTML = `<div class="connect"><h3>Keep your chats beside the news</h3>
    <p>This opens the official WhatsApp Web here. On your phone, go to WhatsApp, Linked devices, Link a device, then scan the code.</p>
    <button class="solid">Connect WhatsApp</button><p class="note">Your chats stay between WhatsApp and this panel. Throughline does not read them.</p></div>`;
  $('button', body).onclick = () => { keep({ whatsapp: true }); whatsapp(); };
}

/* Mail */
export function mail() {
  clearInterval(timer);
  badge('mail', 0);
  if (!state.mail) return connectMail();
  heading('mail', 'Mail', `${state.mail.kind === 'imap' ? '<button data-check>Check</button>' : ''}<button data-off>Disconnect</button>`);
  $('#mail [data-off]').onclick = async () => {
    try { await app.mailDisconnect(); state.mail = null; box = null; mail(); } catch (e) { parts('mail').body.innerHTML = `<p class="err connect">${esc(say(e))}</p>`; }
  };
  if (state.mail.kind === 'outlook') return embed('mail', 'persist:outlook', 'https://outlook.live.com/mail/0/?nlp=1');
  $('#mail [data-check]').onclick = check;
  parts('mail').body.innerHTML = '<p class="empty connect">Reading your inbox</p>';
  check();
  timer = setInterval(check, 180000);
}

function connectMail() {
  const { body } = parts('mail');
  heading('mail', 'Mail');
  const p = PROVIDERS[provider];
  body.innerHTML = `<form class="connect"><h3>See your inbox here</h3>
    <label>Provider<select id="mail-kind">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}"${k === provider ? ' selected' : ''}>${v.name}</option>`).join('')}</select></label>
    ${provider === 'outlook' ? '<p>Outlook opens in this panel and you sign in on Microsoft’s own page.</p>' : `
    ${provider === 'other' ? '<label>Mail server (IMAP)<input id="mail-host" required placeholder="imap.example.com"></label>' : ''}
    <label>Email address<input id="mail-user" type="email" required autocomplete="off"></label>
    <label>${p.help ? 'App password' : 'Password'}<input id="mail-pass" type="password" required autocomplete="off"></label>
    ${p.help ? `<p>${p.name} does not accept your normal password here. Make an app password first; your account needs two-step verification on.</p><button type="button" class="link" id="mail-help">Open the ${p.name} password page</button>` : ''}`}
    <button class="solid">Connect mail</button><p class="err" id="mail-err" role="alert" hidden></p>
    ${provider === 'outlook' ? '' : '<p class="note">The password is encrypted by Windows on this PC. The inbox is opened read-only: Throughline cannot send, delete or mark messages.</p>'}</form>`;
  $('#mail-kind').onchange = (e) => { provider = e.target.value; connectMail(); };
  if ($('#mail-help')) $('#mail-help').onclick = () => app.open(p.help);
  $('form', body).onsubmit = async (e) => {
    e.preventDefault();
    const go = $('.solid', body), err = $('#mail-err');
    go.disabled = true; go.textContent = 'Connecting'; err.hidden = true;
    try {
      state.mail = await app.mailConnect(provider === 'outlook' ? { kind: 'outlook' } : { host: p.host || $('#mail-host').value, user: $('#mail-user').value, pass: $('#mail-pass').value });
      mail();
    } catch (x) { err.textContent = say(x); err.hidden = false; go.disabled = false; go.textContent = 'Connect mail'; }
  };
}

let reading = false;
async function check() {
  const { body } = parts('mail');
  try {
    box = await app.mailInbox();
    badge('mail', box.unread);
    if (!reading) list();
  } catch (e) {
    if (!box && !reading) body.innerHTML = `<p class="err connect">${esc(say(e))}</p>`;
    else console.error(e);
  }
}
function list() {
  const { body } = parts('mail');
  reading = false;
  body.innerHTML = box.messages.map((m) => `<button class="msg${m.unread ? ' un' : ''}" data-uid="${+m.uid}"><span>${esc(m.from)}</span><time>${stamp(m.time)}</time><span class="sub">${esc(m.subject)}</span></button>`).join('') || '<p class="empty connect">Your inbox is empty.</p>';
  $$('.msg', body).forEach((b) => { b.onclick = () => read(box.messages.find((m) => m.uid === +b.dataset.uid)); });
}
async function read(m) {
  const { body } = parts('mail');
  reading = true;
  const gmail = /gmail/.test(state.mail.host) && m.messageId;
  body.innerHTML = `<div class="letter"><div class="row"><button class="line" id="mail-back">Back to inbox</button>${gmail ? '<button class="line" id="mail-web">Reply in Gmail</button>' : ''}</div><h3>${esc(m.subject)}</h3><p class="note" id="mail-who">${esc(m.from)}, ${stamp(m.time)}</p><pre>Opening</pre></div>`;
  const pre = $('pre', body);
  $('#mail-back').onclick = list;
  if (gmail) $('#mail-web').onclick = () => app.open(`https://mail.google.com/mail/u/${encodeURIComponent(state.mail.user)}/#search/rfc822msgid%3A${encodeURIComponent(m.messageId.replace(/[<>]/g, ''))}`);
  try {
    const full = await app.mailRead(m.uid);
    if (!pre.isConnected) return;
    $('#mail-who').textContent = `${full.from}, ${new Date(m.time).toLocaleString()}${full.attachments.length ? `. Attached: ${full.attachments.join(', ')}` : ''}`;
    pre.textContent = full.text || 'This message has no text.';
  } catch (e) { pre.textContent = say(e); }
}
