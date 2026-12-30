const { contextBridge, ipcRenderer } = require('electron');
const names = ['start', 'refresh', 'edition', 'save', 'addFeed', 'open', 'discussion', 'exploited', 'newRepos', 'mailConnect', 'mailInbox', 'mailRead', 'mailDisconnect', 'whatsappDisconnect'];
contextBridge.exposeInMainWorld('app', Object.fromEntries(names.map((n) => [n, async (arg) => {
  const r = await ipcRenderer.invoke(n, arg);
  if (r.error) throw new Error(r.error);
  return r.ok;
}])));
