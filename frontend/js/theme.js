/*
 * Light / dark mode.
 * Loaded in <head> WITHOUT "defer" so the saved theme is applied before the
 * page is drawn (no white flash in dark mode).
 * Default: light. The choice is remembered in localStorage on this device only.
 */
(function () {
  "use strict";

  var STORAGE_KEY = "cv_theme";
  var root = document.documentElement;

  function readSaved() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch (e) {
      return "light";
    }
  }

  function updateButtons(theme) {
    document.querySelectorAll("[data-set-theme]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-set-theme") === theme ? "true" : "false");
    });
  }

  function setTheme(theme) {
    if (theme !== "light" && theme !== "dark") return;
    root.setAttribute("data-theme", theme);
    try { window.localStorage.setItem(STORAGE_KEY, theme); } catch (e) { /* private mode: ignore */ }
    updateButtons(theme);
  }

  // Apply immediately, before the page body is drawn.
  root.setAttribute("data-theme", readSaved());

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-set-theme]").forEach(function (btn) {
      btn.addEventListener("click", function () { setTheme(btn.getAttribute("data-set-theme")); });
    });
    updateButtons(root.getAttribute("data-theme"));
  });
})();
