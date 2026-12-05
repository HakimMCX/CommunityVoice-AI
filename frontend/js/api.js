/*
 * Talks to the CommunityVoice AI API.
 * The API address and key come from config.json, written by scripts/deploy.ps1.
 * The API key is NOT a secret. It only allows basic rate limiting.
 *
 * Every call resolves to an object:
 *   { ok: true,  data: {...} }                      success or off_topic
 *   { ok: false, error: { en: "...", ms: "..." } }   friendly error, never raw AWS text
 */
(function () {
  "use strict";

  var configPromise = null;
  var TIMEOUT_MS = 35000;

  function loadConfig() {
    if (!configPromise) {
      configPromise = fetch("config.json", { cache: "no-store" })
        .then(function (res) {
          if (!res.ok) throw new Error("config");
          return res.json();
        })
        .then(function (cfg) {
          if (!cfg || !cfg.apiUrl || !cfg.apiKey) throw new Error("config");
          return cfg;
        })
        .catch(function (err) {
          configPromise = null; // allow a retry later
          throw err;
        });
    }
    return configPromise;
  }

  /** Message in both languages from the dictionary, so it follows the language toggle. */
  function localError(key) {
    return { key: key };
  }

  /** Turn an HTTP failure into a friendly message. */
  function errorFromResponse(status, body) {
    // Errors from our Lambda already have friendly bilingual text.
    if (body && body.status === "error" && body.message_en && body.message_ms) {
      return { en: body.message_en, ms: body.message_ms };
    }
    // Errors produced by API Gateway itself (no Lambda involved).
    var message = body && typeof body.message === "string" ? body.message.toLowerCase() : "";
    if (status === 429) return localError(message.indexOf("limit exceeded") !== -1 ? "err.quota" : "err.busy");
    if (status === 403) return localError("err.forbidden");
    if (status === 504) return localError("err.timeout");
    return localError("err.generic");
  }

  function post(path, payload) {
    return loadConfig()
      .catch(function () {
        return Promise.reject({ handled: true, error: localError("err.config") });
      })
      .then(function (cfg) {
        var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, TIMEOUT_MS) : null;

        return fetch(cfg.apiUrl.replace(/\/$/, "") + path, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": cfg.apiKey },
          body: JSON.stringify(payload),
          signal: controller ? controller.signal : undefined
        })
          .then(function (res) {
            if (timer) clearTimeout(timer);
            return res.text().then(function (text) {
              var body = null;
              try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
              if (res.ok && body && (body.status === "ok" || body.status === "off_topic")) {
                return { ok: true, data: body };
              }
              return { ok: false, error: errorFromResponse(res.status, body) };
            });
          })
          .catch(function (err) {
            if (timer) clearTimeout(timer);
            if (err && err.name === "AbortError") return { ok: false, error: localError("err.timeout") };
            return { ok: false, error: localError("err.network") };
          });
      })
      .catch(function (err) {
        if (err && err.handled) return { ok: false, error: err.error };
        return { ok: false, error: localError("err.generic") };
      });
  }

  /** Text of an error in the current interface language. */
  function errorText(error) {
    if (!error) return window.CV.t("err.generic");
    if (error.key) return window.CV.t(error.key);
    return window.CV.lang() === "ms" ? error.ms : error.en;
  }

  window.CV = window.CV || {};
  window.CV.api = {
    analyze: function (payload) { return post("/analyze", payload); },
    generate: function (payload) { return post("/generate", payload); },
    analyzeImage: function (payload) { return post("/analyze-image", payload); },
    errorText: errorText
  };
})();
