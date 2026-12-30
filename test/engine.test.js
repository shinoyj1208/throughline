const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { cluster, classify, toStory, rising, build, HOUR } = require('../src/engine/analyse');
const { parseFeed, plain, shorten, webUrl } = require('../src/engine/fetch');
const mail = require('../src/engine/mail');

const now = Date.UTC(2026, 11, 29, 12);
const item = (id, source, title, h = 1, more = {}) => ({ id, source, title, summary: '', url: `https://${source}.test/${id}`, time: now - h * HOUR, line: 'industry', also: null, ...more });
const filler = Array.from({ length: 30 }, (_, i) => item('f' + i, 'x', `Unrelated${i} subject${i} matter${i} number${i}`, 3));

test('reports of one event merge, different events stay apart', () => {
  const groups = cluster([...filler,
    item('a', 'verge', 'Postgres 19 released with faster vacuum'),
    item('b', 'ars', 'Faster vacuum arrives as Postgres 19 is released'),
    item('c', 'wired', 'Kernel maintainers debate Rust drivers')]);
  const of = (id) => groups.find((g) => g.some((i) => i.id === id)).map((i) => i.id).sort();
  assert.deepEqual(of('a'), ['a', 'b']);
  assert.deepEqual(of('c'), ['c']);
});

test('the same link merges whatever the headline', () => {
  const g = cluster([item('a', 'hn', 'Completely different words', 1, { url: 'https://e.test/p/1?utm=x' }), item('b', 'ars', 'Nothing alike here', 1, { url: 'https://www.e.test/p/1/' })]);
  assert.equal(g.length, 1);
});

test('classification: keywords route, fixed sources stay, a second line needs a headline signal', () => {
  const s = { line: 'industry', kind: 'rss' };
  assert.equal(classify({ title: 'Ransomware gang exploits zero-day vulnerability' }, s).line, 'security');
  assert.equal(classify({ title: 'A quiet afternoon' }, s).line, 'industry');
  const w = classify({ title: 'Parliament votes on OpenAI chatbot rules' }, { line: 'world', kind: 'rss', fixed: true });
  assert.deepEqual(w, { line: 'world', also: 'ai' });
});

test('more outlets and newer stories rank higher', () => {
  const one = toStory([item('a', 'ars', 'T', 2)], now);
  assert.ok(toStory([item('a', 'ars', 'T', 2), item('b', 'verge', 'T', 2)], now).rank > one.rank);
  assert.ok(one.rank > toStory([item('a', 'ars', 'T', 60)], now).rank);
});

test('one publisher, or a link site, is not extra coverage', () => {
  const n = (...src) => toStory(src.map((s, i) => item('i' + i, s, 'T')), now).outlets.length;
  assert.equal(n('guardian-world', 'guardian-business'), 1);
  assert.equal(n('hn', 'lobsters'), 1);
  assert.equal(n('hn', 'verge'), 1);
  assert.equal(n('guardian-world', 'bbc-world'), 2);
});

test('rising compares today with the earlier daily average, tech only', () => {
  const r = rising([item('a', 'x', 'Zig compiler'), item('b', 'x', 'Zig wins'), item('c', 'x', 'Zig again', 50), item('d', 'x', 'Football final', 1, { line: 'sport' }), item('e', 'x', 'Football cup', 1, { line: 'sport' })], now, (i) => i.line);
  assert.deepEqual(r.map((x) => x.term), ['zig']);
  assert.equal(r[0].now, 2);
});

test('build handles nothing', () => assert.deepEqual(build([], now), { stories: [], rising: [] }));

test('feeds: RSS, Atom, escaped markup, unsafe links', () => {
  const [r] = parseFeed('<rss><channel><item><title><![CDATA[A &amp; B]]></title><link>https://e.test/1</link><description>&lt;p&gt;Hi &amp;amp; &lt;b&gt;you&lt;/b&gt;.&lt;/p&gt;</description><pubDate>Tue, 29 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>');
  assert.equal(r.title, 'A & B');
  assert.equal(r.summary, 'Hi & you.');
  const [a] = parseFeed('<feed><entry><title>X</title><link rel="self" href="https://e.test/s"/><link rel="alternate" href="https://e.test/2"/><updated>2026-12-29T10:00:00Z</updated></entry></feed>');
  assert.equal(a.url, 'https://e.test/2');
  assert.throws(() => parseFeed('<html><body>no</body></html>'));
  assert.equal(webUrl('javascript:alert(1)'), null);
  assert.equal(webUrl('file:///c:/x'), null);
  assert.equal(plain('a < b &#8217; <i>c</i>'), 'a < b ’ c');
  assert.ok(shorten('word '.repeat(200)).length <= 421);
});

// A very small IMAP server with one unread message, to run the real client against.
function fakeImap(password) {
  const seen = [];
  const raw = 'From: Ada <ada@e.test>\r\nTo: me@e.test\r\nSubject: Build passed\r\nDate: Tue, 29 Dec 2026 10:00:00 +0000\r\nMessage-ID: <m1@e.test>\r\nContent-Type: text/html\r\n\r\n<p>All <b>green</b>.</p><script>bad()</script>\r\n';
  const server = net.createServer((sock) => {
    sock.on('error', () => {});
    sock.write('* OK [CAPABILITY IMAP4rev1] ready\r\n');
    let buf = '';
    sock.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const [tag, ...rest] = line.split(' ');
        const cmd = rest.join(' ');
        seen.push(cmd);
        const ok = (body = '') => sock.write(`${body}${tag} OK done\r\n`);
        if (/^CAPABILITY/i.test(cmd)) ok('* CAPABILITY IMAP4rev1\r\n');
        else if (/^LOGIN/i.test(cmd)) cmd.includes(password) ? ok() : sock.write(`${tag} NO [AUTHENTICATIONFAILED] bad\r\n`);
        else if (/^(LIST|LSUB)/i.test(cmd)) ok('* LIST () "/" INBOX\r\n');
        else if (/^(EXAMINE|SELECT)/i.test(cmd)) ok('* 1 EXISTS\r\n* 0 RECENT\r\n* FLAGS (\\Seen)\r\n* OK [UIDVALIDITY 1] ok\r\n* OK [UIDNEXT 8] ok\r\n');
        else if (/SEARCH/i.test(cmd)) ok('* SEARCH 7\r\n');
        else if (/FETCH/i.test(cmd) && /BODY/i.test(cmd)) ok(`* 1 FETCH (UID 7 BODY[]<0> {${raw.length}}\r\n${raw})\r\n`);
        else if (/FETCH/i.test(cmd)) ok('* 1 FETCH (UID 7 FLAGS () INTERNALDATE "29-Dec-2026 10:00:00 +0000" ENVELOPE ("Tue, 29 Dec 2026 10:00:00 +0000" "Build passed" (("Ada" NIL "ada" "e.test")) NIL NIL NIL NIL NIL NIL "<m1@e.test>"))\r\n');
        else ok();
      }
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, seen, account: { host: '127.0.0.1', port: server.address().port, secure: false, user: 'me' } })));
}

test('mail: lists and reads the inbox, never changes it, explains a refused sign-in', async () => {
  const { server, seen, account } = await fakeImap('right');
  try {
    const box = await mail.inbox({ ...account, pass: 'right' });
    assert.equal(box.unread, 1);
    assert.equal(box.messages[0].from, 'Ada');
    assert.equal(box.messages[0].unread, true);
    const m = await mail.message({ ...account, pass: 'right' }, 7);
    assert.match(m.text, /All green/);
    assert.doesNotMatch(m.text, /bad\(\)/);
    assert.ok(seen.some((c) => /^EXAMINE/i.test(c)));
    assert.ok(!seen.some((c) => /^(SELECT|STORE|UID STORE|EXPUNGE|APPEND)/i.test(c)));
    assert.ok(seen.filter((c) => /BODY/i.test(c)).every((c) => /BODY\.PEEK/i.test(c)));
    await assert.rejects(mail.inbox({ ...account, pass: 'wrong' }), /refused/);
  } finally { server.close(); }
});
