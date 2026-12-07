// Small, safe bridge for the "connect to server" page. The GrowInch web app itself gets nothing extra,
// except the focus fix below.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('growinch', {
  testServer: (url) => ipcRenderer.invoke('growinch:test', url),
  saveServer: (url) => ipcRenderer.invoke('growinch:save', url),
  retry: () => ipcRenderer.invoke('growinch:retry'),
});

// Electron on Windows: after a native confirm()/alert()/prompt() box closes, the page keeps no
// keyboard focus, so text boxes can't be clicked or typed into until the window is re-activated.
// Wrap those dialogs so the window is re-focused right after each one.
contextBridge.exposeInMainWorld('__growinchDesktop', {
  refocus: () => ipcRenderer.send('growinch:refocus'),
  // Signed-in user's role (or null after logout): the menu bar is shown only for super admins.
  setUserRole: (role) => ipcRenderer.send('growinch:role', typeof role === 'string' ? role : null),
});
webFrame.executeJavaScript(`(function () {
  if (window.__growinchDialogFix) return;
  window.__growinchDialogFix = true;
  ['alert', 'confirm', 'prompt'].forEach(function (name) {
    var original = window[name];
    window[name] = function () {
      var result = original.apply(window, arguments);
      try { window.__growinchDesktop && window.__growinchDesktop.refocus(); } catch (e) {}
      return result;
    };
  });
})();`);
