const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { extract } = require('../src/engine/article');
const { eventsBetween, calendarUrl, sky } = require('../src/engine/glance');
const { connect, checkKey, Talk } = require('../src/engine/ai');

const para = 'This is a long enough sentence about a kernel release that people will want to read. '.repeat(4);
const page = (extra = '') => `<html><head>${extra}</head><body><nav>Menu Home</nav><article><h1>T</h1><p>${para}</p><h2>Why</h2><p>${para}<script>bad()</script><b>bold</b></p><ul><li>One &lt;b&gt;</li></ul><p>${para}</p></article><footer>Cookies</footer></body></html>`;
test('article: text only, no menus or scripts, subscriber pages left alone', () => {
  const b = extract(page());
  const all = b.map((x) => x.text).join(' ');
  assert.ok(b.some((x) => x.t === 'h' && x.text === 'Why'));
  assert.ok(b.some((x) => x.t === 'li' && x.text === 'One <b>'));
  assert.doesNotMatch(all, /bad\(\)|Menu|Cookies/);
  assert.equal(extract(page('<script type="application/ld+json">{"isAccessibleForFree": false}</script>')), null);
  assert.equal(extract('<html><body><p>Short.</p></body></html>'), null);
});

const cal = (...ev) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${ev.map((e) => `BEGIN:VEVENT\r\n${e.join('\r\n')}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;
const day = (d) => [Date.UTC(2026, 11, d), Date.UTC(2026, 11, d + 1)];
test('calendar: repeats, moved, skipped, cancelled, time zones', () => {
  const ics = cal(
    ['UID:a', 'SUMMARY:Stand-up', 'DTSTART;TZID=Europe/Paris:20240101T100000', 'DTEND;TZID=Europe/Paris:20240101T101500', 'RRULE:FREQ=DAILY', 'EXDATE;TZID=Europe/Paris:20261230T100000'],
    ['UID:a', 'SUMMARY:Stand-up late', 'RECURRENCE-ID;TZID=Europe/Paris:20261231T100000', 'DTSTART;TZID=Europe/Paris:20261231T150000', 'DTEND;TZID=Europe/Paris:20261231T151500'],
    ['UID:b', 'SUMMARY:Gone', 'STATUS:CANCELLED', 'DTSTART:20261229T120000Z', 'DTEND:20261229T130000Z'],
    ['UID:c', 'SUMMARY:Call', 'DTSTART:20261229T160000Z', 'DURATION:PT30M']);
  const on = (d) => eventsBetween(ics, ...day(d)).map((e) => [e.title, new Date(e.start).toISOString().slice(11, 16), (e.end - e.start) / 6e4]);
  assert.deepEqual(on(29), [['Stand-up', '09:00', 15], ['Call', '16:00', 30]]);
  assert.deepEqual(on(30), []);
  assert.deepEqual(on(31), [['Stand-up late', '14:00', 15]]);
});
test('calendar: a zone defined by the file itself, as Outlook does', () => {
  const ics = `BEGIN:VCALENDAR\r\nBEGIN:VTIMEZONE\r\nTZID:India Standard Time\r\nBEGIN:STANDARD\r\nDTSTART:16010101T000000\r\nTZOFFSETFROM:+0530\r\nTZOFFSETTO:+0530\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:x\r\nSUMMARY:Sync\r\nDTSTART;TZID=India Standard Time:20261229T150000\r\nDTEND;TZID=India Standard Time:20261229T160000\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  assert.equal(new Date(eventsBetween(ics, ...day(29))[0].start).toISOString(), '2026-12-29T09:30:00.000Z');
});
test('calendar links and weather words', () => {
  assert.equal(calendarUrl('webcal://e.test/a.ics'), 'https://e.test/a.ics');
  assert.throws(() => calendarUrl('http://e.test/a.ics'), /https/);
  assert.throws(() => eventsBetween('<html>', 0, 1), /not a calendar/);
  assert.deepEqual([0, 3, 45, 61, 73, 95].map(sky), ['clear', 'cloudy', 'fog', 'rain', 'snow', 'thunderstorms']);
});

// A stand-in for the AI service.
function fakeAi() {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (d) => { data += d; });
    req.on('end', () => {
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (![req.headers['x-api-key'], req.headers.authorization].some((h) => /^(Bearer )?good$/.test(h))) return send(401, { type: 'error', error: { type: 'authentication_error', message: 'no' } });
      if (req.method === 'GET') return send(200, { type: 'model', id: 'claude-opus-5-6' });
      const body = JSON.parse(data);
      bodies.push(body);
      const refuse = JSON.stringify(body.messages.at(-1)).includes('REFUSE');
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, o) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
      ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      if (!refuse) {
        ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
        ev('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'sig' } });
        ev('content_block_stop', { index: 0 });
        ev('content_block_start', { index: 1, content_block: { type: 'text', text: '' } });
        for (const t of ['One.\n', 'Two.']) ev('content_block_delta', { index: 1, delta: { type: 'text_delta', text: t } });
        ev('content_block_stop', { index: 1 });
      }
      ev('message_delta', { delta: { stop_reason: refuse ? 'refusal' : 'end_turn' }, usage: { output_tokens: 5 } });
      ev('message_stop', {});
      res.end();
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, bodies, url: `http://127.0.0.1:${server.address().port}` })));
}
test('ai: streams, keeps the conversation whole, survives a refusal and a bad key', async () => {
  const { server, bodies, url } = await fakeAi();
  try {
    await checkKey('good', url);
    await assert.rejects(checkKey('bad', url), /not accepted/);
    const talk = new Talk(connect('good', url), { title: 'T', summary: 'S' }, [{ t: 'p', text: 'Body text' }]);
    let got = '';
    await talk.ask(null, (t) => { got += t; });
    assert.equal(got, 'One.\nTwo.');
    await assert.rejects(talk.ask('REFUSE this', () => {}), /declined/);
    await talk.ask('Why?', () => {});
    const last = bodies.at(-1);
    assert.deepEqual(last.messages.map((m) => m.role), ['user', 'assistant', 'user']);
    assert.match(last.messages[0].content, /Body text/);
    assert.equal(last.messages[1].content[0].signature, 'sig');
    assert.equal(last.messages[2].content, 'Why?');
    assert.deepEqual([last.model, last.fallbacks, last.stream], ['claude-opus-5-6', 'default', true]);
  } finally { server.close(); }
});
