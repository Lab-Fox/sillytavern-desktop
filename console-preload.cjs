// The bridge of the console in the SillyTavern window (stconsole.js, console.html). Our own local page.
const { contextBridge, ipcRenderer } = require('electron');
const on = channel => cb => ipcRenderer.on(channel, (_e, ...args) => cb(...args));

contextBridge.exposeInMainWorld('bar', { i18n: () => ipcRenderer.sendSync('i18n-dict') }); // (i18n-dom.js asks this name)
contextBridge.exposeInMainWorld('stConsole', {
    state: () => ipcRenderer.invoke('st-console:state'),
    act: (what, data) => ipcRenderer.send('st-console:act', what, data),
    onLines: on('server-log'),
    onLook: on('st-console:look'),
    onFind: on('st-console:find'),
});
