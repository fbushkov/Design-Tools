const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dt', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  showAnalysis: (filename) => ipcRenderer.invoke('analysis:show', filename),
  pickFolder: () => ipcRenderer.invoke('dialog:folder'),
  loadBase: () => ipcRenderer.invoke('base:load'),
  bookPage: (id, page, chapter, firstPage) => ipcRenderer.invoke('book:page', id, page, chapter, firstPage),
  readAnalysis: (name) => ipcRenderer.invoke('analysis:read', name),
  saveAnalysis: (name, content, overwrite, opts) => ipcRenderer.invoke('analysis:save', name, content, overwrite, opts),
  deleteAnalysis: (name) => ipcRenderer.invoke('analysis:delete', name),
  analysisMeta: (name, patch) => ipcRenderer.invoke('analysis:meta', name, patch),
  ai: {
    config: () => ipcRenderer.invoke('ai:config'),
    save: (provider, key) => ipcRenderer.invoke('ai:save', provider, key),
    remove: (id) => ipcRenderer.invoke('ai:remove', id),
    setActive: (id) => ipcRenderer.invoke('ai:active', id),
    test: (id) => ipcRenderer.invoke('ai:test', id),
    plan: (ctx) => ipcRenderer.invoke('ai:plan', ctx),
    match: (ctx) => ipcRenderer.invoke('ai:match', ctx),
    cancel: () => ipcRenderer.invoke('ai:cancel'),
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onState: (fn) => {
      const h = (_e, s) => fn(s);
      ipcRenderer.on('update:state', h);
      return () => ipcRenderer.removeListener('update:state', h);
    },
  },
  pull: () => ipcRenderer.invoke('git:pull'),
  pushAnalyses: (msg) => ipcRenderer.invoke('git:push-analyses', msg),
  setup: (dir, branch) => ipcRenderer.invoke('git:setup', dir, branch),
  open: (p) => ipcRenderer.invoke('shell:open', p),
  log: { tail: () => ipcRenderer.invoke('log:tail'), open: () => ipcRenderer.invoke('log:open') },
});
