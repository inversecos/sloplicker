/* In-page stand-in for the chrome.* extension APIs, used only by the tests.
 * It lets the real service worker and the real content script run together in
 * one ordinary page: messages are routed between "roles" and storage is an
 * in-memory object that fires onChanged like the real thing.
 */
(function () {
  'use strict';
  const store = {};
  const storageListeners = [];
  const listeners = { background: [], content: [], offscreen: [] };
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

  const storage = {
    local: {
      get(keys) {
        const out = {};
        const list = keys == null ? Object.keys(store) : typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
        for (const k of list) if (k in store) out[k] = clone(store[k]);
        return Promise.resolve(out);
      },
      set(obj) {
        const changes = {};
        for (const k of Object.keys(obj)) {
          changes[k] = { oldValue: clone(store[k]), newValue: clone(obj[k]) };
          store[k] = clone(obj[k]);
        }
        return Promise.resolve().then(() => { for (const fn of storageListeners.slice()) fn(changes, 'local'); });
      },
      clear() {
        const changes = {};
        for (const k of Object.keys(store)) { changes[k] = { oldValue: clone(store[k]) }; delete store[k]; }
        return Promise.resolve().then(() => { for (const fn of storageListeners.slice()) fn(changes, 'local'); });
      },
      getBytesInUse() { return Promise.resolve(JSON.stringify(store).length); }
    },
    onChanged: {
      addListener(fn) { storageListeners.push(fn); },
      removeListener(fn) { const i = storageListeners.indexOf(fn); if (i >= 0) storageListeners.splice(i, 1); }
    }
  };

  function dispatch(roles, msg) {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        const fns = [];
        for (const r of roles) for (const fn of listeners[r]) fns.push(fn);
        if (!fns.length) return reject(new Error('Could not establish connection. Receiving end does not exist.'));
        let done = false, pending = false;
        for (const fn of fns) {
          const r = fn(clone(msg), { id: 'test' }, (resp) => { if (!done) { done = true; resolve(clone(resp)); } });
          if (r === true) pending = true;
        }
        if (!done && !pending) resolve(undefined);
      }, 0);
    });
  }

  const cache = {};
  function make(role) {
    return {
      runtime: {
        id: 'sf-test',
        getManifest() { return { version: '0.0.0-test' }; },
        sendMessage(msg) { return dispatch(msg && msg.target === 'offscreen' ? ['offscreen'] : ['background'], msg); },
        onMessage: {
          addListener(fn) { listeners[role].push(fn); },
          removeListener(fn) { const i = listeners[role].indexOf(fn); if (i >= 0) listeners[role].splice(i, 1); }
        },
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} }
      },
      storage,
      tabs: {
        query() { return Promise.resolve([{ id: 1, url: 'https://x.com/home' }]); },
        sendMessage(id, msg) { return dispatch(['content'], msg); }
      },
      permissions: { contains() { return Promise.resolve(true); } },
      scripting: { executeScript() { return Promise.resolve(); }, insertCSS() { return Promise.resolve(); } }
    };
  }

  globalThis.__sfChrome = function (role) { return cache[role] || (cache[role] = make(role)); };
  globalThis.__sfStore = store;
})();
