// Deleting everything the extension keeps in this browser.
declare var PRR_DATA: {
  deleteAll(): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEEP = root.PRR_KEEP;

  // Everything this extension keeps in the browser. Nothing on GitHub and nothing the helper saved is touched.
  function deleteAll() {
    return KEEP.locked(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
      await deleteOldDatabase();
    });
  }

  // earlier versions saved data in a database of their own
  function deleteOldDatabase() {
    if (!root.indexedDB) return Promise.resolve();
    return new Promise<void>((done, failed) => {
      const request = root.indexedDB.deleteDatabase('prr');
      request.onsuccess = () => done();
      request.onerror = () => failed(request.error);
    });
  }

  root.PRR_DATA = { deleteAll };
})(self);
