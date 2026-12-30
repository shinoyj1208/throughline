const { contextBridge, ipcRenderer } = require('electron');
const names = ['article', 'glance', 'findCity', 'setCity', 'setCalendar', 'aiReady', 'aiKey', 'aiAsk', 'aiEnd', 'start', 'refresh', 'edition', 'save', 'addFeed', 'open', 'counts', 'mailConnect', 'mailInbox', 'mailRead', 'mailDisconnect', 'whatsappDisconnect'];
contextBridge.exposeInMainWorld('app', Object.fromEntries(names.map((n) => [n, async (arg) => {
  const r = await ipcRenderer.invoke(n, arg);
  if (r.error) throw new Error(r.error);
  return r.ok;
}])));
contextBridge.exposeInMainWorld('onPush', (fn) => ipcRenderer.on('push', (_e, name, data) => fn(name, data)));
