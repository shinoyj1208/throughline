const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

// The mailbox is always opened read-only: nothing here can send, delete or mark a message.
async function withInbox(account, work) {
  if (!account) throw new Error('No mail account is connected.');
  const client = new ImapFlow({
    host: account.host, port: account.port, secure: account.secure ?? true, logger: false,
    auth: { user: account.user, pass: account.pass }, connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 30000,
  });
  client.on('error', () => {});
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try { return await work(client); } finally { lock.release(); }
  } catch (err) {
    throw new Error(explain(err, account));
  } finally {
    client.close();
  }
}

function explain(err, account) {
  if (err.authenticationFailed) {
    return /gmail|yahoo|me\.com/.test(account.host)
      ? 'The sign-in was refused. This provider needs an app password, not your normal password.'
      : 'The sign-in was refused. Check the address and password.';
  }
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(err.code)) return `Could not find the mail server ${account.host}. Check the name and your connection.`;
  if (['ECONNREFUSED', 'ETIMEDOUT', 'ETIMEOUT', 'CONNECT_TIMEOUT', 'GREETING_TIMEOUT'].includes(err.code)) return `The mail server ${account.host} did not answer.`;
  return err.message || 'Mail could not be read.';
}

const person = (list) => list?.[0]?.name || list?.[0]?.address || 'Unknown sender';

const inbox = (account, limit = 40) => withInbox(account, async (client) => {
  const total = client.mailbox.exists;
  const unread = ((await client.search({ seen: false }, { uid: true })) || []).length;
  const rows = [];
  if (total) {
    for await (const m of client.fetch(`${Math.max(1, total - limit + 1)}:*`, { uid: true, envelope: true, flags: true, internalDate: true })) {
      rows.push({
        uid: m.uid, from: person(m.envelope.from), subject: m.envelope.subject || '(no subject)',
        time: +new Date(m.internalDate || m.envelope.date), unread: !m.flags.has('\\Seen'), messageId: m.envelope.messageId || null,
      });
    }
  }
  return { unread, messages: rows.sort((a, b) => b.time - a.time) };
});

const message = (account, uid) => withInbox(account, async (client) => {
  const m = await client.fetchOne(String(+uid), { source: { maxLength: 4e6 } }, { uid: true });
  if (!m) throw new Error('That message is no longer in the inbox.');
  const p = await simpleParser(m.source, { skipImageLinks: true });
  return {
    from: p.from?.text || '', to: p.to?.text || '', subject: p.subject || '(no subject)', time: +p.date || null,
    text: (p.text || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 60000), attachments: p.attachments.map((a) => a.filename).filter(Boolean),
  };
});

module.exports = { inbox, message };
