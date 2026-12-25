/* Local storage for Home Board.
   IndexedDB when the iPad allows it, otherwise localStorage, otherwise memory.
   Photos live in their own object store so the board JSON stays small. */
(function (root) {
  "use strict";

  var DB_NAME = "homeboard";
  var STORE = "kv";
  var PHOTOS = "photos";
  var KEY = "root";
  var driver = "memory";
  var memory = null;
  var memoryPhotos = {};
  var dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req;
      var timer;
      if (!root.indexedDB) {
        reject(new Error("no-idb"));
        return;
      }
      try {
        req = root.indexedDB.open(DB_NAME, 2);
      } catch (err) {
        reject(err);
        return;
      }
      timer = setTimeout(function () {
        reject(new Error("idb-timeout"));
      }, 2500);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS);
      };
      req.onsuccess = function () {
        clearTimeout(timer);
        resolve(req.result);
      };
      req.onerror = function () {
        clearTimeout(timer);
        reject(req.error || new Error("idb"));
      };
    });
    dbPromise.catch(function () {
      dbPromise = null;
    });
    return dbPromise;
  }

  function readLocal() {
    try {
      var raw = root.localStorage.getItem("homeboard-root");
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function writeLocal(data) {
    try {
      root.localStorage.setItem("homeboard-root", JSON.stringify(data));
      return true;
    } catch (err) {
      memory = data;
      return false;
    }
  }

  function newer(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
  }

  function readIdb(db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, "readonly");
      var req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error || new Error("read")); };
    });
  }

  function writeIdb(db, data) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(data, KEY);
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { reject(tx.error || new Error("write")); };
    });
  }

  function load() {
    var local = readLocal();
    if (!root.indexedDB) {
      driver = local ? "localStorage" : "memory";
      return Promise.resolve(local || memory);
    }
    return openDb().then(function (db) {
      driver = "IndexedDB";
      return readIdb(db);
    }).then(function (stored) {
      return newer(stored, local);
    }).catch(function () {
      driver = local ? "localStorage" : "memory";
      return local || memory;
    });
  }

  function save(data) {
    if (data) data.updatedAt = Date.now();
    var localOk = writeLocal(data);
    if (!(driver === "IndexedDB" && root.indexedDB)) {
      driver = localOk ? "localStorage" : "memory";
      return Promise.resolve(localOk);
    }
    return openDb().then(function (db) {
      return writeIdb(db, data);
    }).catch(function () {
      driver = localOk ? "localStorage" : "memory";
      return localOk;
    });
  }

  function photoPut(id, blob) {
    if (!id) return Promise.reject(new Error("photo-id"));
    if (!root.indexedDB) {
      memoryPhotos[id] = blob;
      return Promise.resolve(true);
    }
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTOS, "readwrite");
        tx.objectStore(PHOTOS).put(blob, id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error("photo-write")); };
      });
    }).catch(function () {
      memoryPhotos[id] = blob;
      return true;
    });
  }

  function photoGet(id) {
    if (!id) return Promise.resolve(null);
    if (!root.indexedDB) return Promise.resolve(memoryPhotos[id] || null);
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTOS, "readonly");
        var req = tx.objectStore(PHOTOS).get(id);
        req.onsuccess = function () { resolve(req.result || memoryPhotos[id] || null); };
        req.onerror = function () { reject(req.error || new Error("photo-read")); };
      });
    }).catch(function () {
      return memoryPhotos[id] || null;
    });
  }

  function photoDelete(id) {
    delete memoryPhotos[id];
    if (!root.indexedDB) return Promise.resolve(true);
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTOS, "readwrite");
        tx.objectStore(PHOTOS).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error("photo-delete")); };
      });
    }).catch(function () { return true; });
  }

  function photoClear() {
    memoryPhotos = {};
    if (!root.indexedDB) return Promise.resolve(true);
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTOS, "readwrite");
        tx.objectStore(PHOTOS).clear();
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error("photo-clear")); };
      });
    }).catch(function () { return true; });
  }

  root.HomeBoardDB = {
    load: load,
    save: save,
    driver: function () { return driver; },
    photoPut: photoPut,
    photoGet: photoGet,
    photoDelete: photoDelete,
    photoClear: photoClear
  };
})(typeof self !== "undefined" ? self : this);
