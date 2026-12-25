/* Shared-board sync. Uses the Node/hosted API when it answers, otherwise stays local.
   No optional chaining, nullish coalescing, or replaceAll. */
(function (root) {
  "use strict";

  var pollTimer = null;
  var source = null;
  var revision = 0;
  var dirty = false;
  var pushing = false;
  var enabled = false;
  var applying = false;

  function xhr(method, url, body, done) {
    var req = new XMLHttpRequest();
    req.open(method, url, true);
    req.setRequestHeader("Accept", "application/json");
    if (body) req.setRequestHeader("Content-Type", "application/json");
    req.onreadystatechange = function () {
      var parsed = null;
      if (req.readyState !== 4) return;
      try { parsed = req.responseText ? JSON.parse(req.responseText) : null; } catch (err) { parsed = null; }
      done(req.status, parsed);
    };
    req.onerror = function () { done(0, null); };
    req.send(body ? JSON.stringify(body) : null);
  }

  function keepLocalUi(local, remote) {
    var keep = local && local.settings ? local.settings : {};
    if (!remote.settings) remote.settings = {};
    remote.settings.section = keep.section || remote.settings.section;
    remote.settings.view = keep.view || remote.settings.view;
    remote.settings.personFilter = keep.personFilter || remote.settings.personFilter;
    remote.settings.activeListId = keep.activeListId || remote.settings.activeListId;
    remote.settings.taskView = keep.taskView || remote.settings.taskView;
    remote.settings.installDismissed = keep.installDismissed;
    remote.settings.sampleDismissed = keep.sampleDismissed;
    return remote;
  }

  function start(options) {
    options = options || {};
    xhr("GET", "/api/state", null, function (status, payload) {
      if (status !== 200 || !payload || !payload.data) {
        enabled = false;
        if (options.onStatus) options.onStatus({ shared: false });
        return;
      }
      enabled = true;
      revision = payload.revision || 0;
      if (options.onRemote) options.onRemote(payload.data, { initial: true, revision: revision });
      if (options.onStatus) options.onStatus({ shared: true, revision: revision });
      startPoll(options);
      startEvents(options);
    });
  }

  function startPoll(options) {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () { pull(options); }, 3000);
  }

  function startEvents(options) {
    if (!root.EventSource) return;
    try {
      source = new EventSource("/api/events");
      source.onmessage = function () { pull(options); };
      source.addEventListener("ping", function () {});
    } catch (err) {
      source = null;
    }
  }

  function pull(options) {
    if (!enabled || dirty || pushing || applying) return;
    xhr("GET", "/api/state", null, function (status, payload) {
      if (status !== 200 || !payload || !payload.data) return;
      if ((payload.revision || 0) <= revision) return;
      revision = payload.revision || revision;
      applying = true;
      if (options.onRemote) options.onRemote(payload.data, { initial: false, revision: revision });
      applying = false;
    });
  }

  function push(data, options) {
    options = options || {};
    if (!enabled || !data) return;
    dirty = true;
    if (pushing) return;
    pushing = true;
    xhr("PUT", "/api/state", { revision: revision, data: data }, function (status, payload) {
      pushing = false;
      if (status === 200 && payload) {
        revision = payload.revision || revision;
        dirty = false;
        if (options.onStatus) options.onStatus({ shared: true, revision: revision });
        return;
      }
      if (status === 409 && payload && payload.data) {
        revision = payload.revision || revision;
        dirty = false;
        applying = true;
        if (options.onRemote) options.onRemote(payload.data, { initial: false, revision: revision, conflict: true });
        applying = false;
        return;
      }
      dirty = true;
    });
  }

  root.HomeBoardSync = {
    start: start,
    push: push,
    pull: pull,
    keepLocalUi: keepLocalUi,
    enabled: function () { return enabled; },
    revision: function () { return revision; },
    markClean: function () { dirty = false; }
  };
})(typeof self !== "undefined" ? self : this);
