/*
 * Report History storage (Feature 9).
 * - Saved ONLY in this browser (localStorage). Never sent to AWS.
 * - Something is saved only when the user chooses "Save to History".
 * - Up to 20 reports; the oldest is removed first.
 */
(function () {
  "use strict";

  var KEY = "cv_history_v1";
  var MAX_ITEMS = 20;

  function isValid(item) {
    return Boolean(
      item && typeof item.id === "string" && typeof item.savedAt === "string" &&
      item.report && item.report.report_en && item.report.report_ms
    );
  }

  function read() {
    try {
      var list = JSON.parse(window.localStorage.getItem(KEY) || "[]");
      return Array.isArray(list) ? list.filter(isValid) : [];
    } catch (e) {
      return [];
    }
  }

  /** Throws if the browser refuses (storage full or turned off). */
  function write(list) {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  }

  function newestFirst(a, b) {
    return a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0;
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  window.CV = window.CV || {};
  window.CV.history = {
    list: function () {
      return read().sort(newestFirst);
    },
    get: function (id) {
      return read().filter(function (item) { return item.id === id; })[0] || null;
    },
    /** Saves a new entry, or replaces the entry with the same id. Returns the id. */
    save: function (entry) {
      var id = entry.id || newId();
      var item = JSON.parse(JSON.stringify(entry)); // plain copy
      item.id = id;
      item.savedAt = new Date().toISOString();
      var list = read().filter(function (old) { return old.id !== id; });
      list.unshift(item);
      write(list.sort(newestFirst).slice(0, MAX_ITEMS));
      return id;
    },
    remove: function (id) {
      write(read().filter(function (item) { return item.id !== id; }));
    },
    clear: function () {
      window.localStorage.removeItem(KEY);
    }
  };
})();
