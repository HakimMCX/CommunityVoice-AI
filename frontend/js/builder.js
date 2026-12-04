/*
 * Report Builder page logic.
 *
 * Flow:
 *   1. User describes the issue  -> POST /analyze  (category, missing info, questions, emergency)
 *   2. Immediately                -> POST /generate (first draft of the BM + EN report)
 *   3. User answers questions     -> "Update Report" -> POST /generate again with the answers
 *
 * Safety: AI text is always inserted with textContent (never innerHTML).
 */
(function () {
  "use strict";

  var t = function (key, vars) { return window.CV.t(key, vars); };
  var api = window.CV.api;

  var CATEGORY_IDS = ["roads", "rubbish", "streetlights", "drains", "other"];
  var MIN_DESCRIPTION = 10;
  var MAX_DESCRIPTION = 1500;

  // ---- Page state (kept only in memory; nothing is saved) ---------------
  var state = {
    request: null,        // { description, location, date_noticed, category_hint }
    categoryId: null,     // final category (AI suggestion, user can correct)
    questions: {},        // key -> { en, ms }
    labels: {},           // key -> { en, ms, importance }
    missingKeys: [],      // details still missing (from the latest server answer)
    answers: {},          // key -> answer text
    skipped: {},          // key -> true
    transcript: [],       // [{ key, answer, skipped }]
    report: null,         // latest /generate result
    emergency: false,
    emergencyText: null,  // { en, ms }
    tab: null,            // "ms" | "en" | "both"
    busy: false
  };

  var statusMessages = {}; // element id -> { type, text: function }

  // ---- Small helpers ----------------------------------------------------
  function $(id) { return document.getElementById(id); }

  function pick(obj, base) {
    // Pick the field for the current language, e.g. pick(item, "label") -> item.label_ms
    return window.CV.lang() === "ms" ? obj[base + "_ms"] : obj[base + "_en"];
  }

  function setStatus(id, type, textFn) {
    var el = $(id);
    if (!textFn) {
      delete statusMessages[id];
      el.textContent = "";
      el.className = "status";
      return;
    }
    statusMessages[id] = { type: type, text: textFn };
    el.className = "status " + type;
    el.textContent = textFn();
  }

  function refreshStatuses() {
    Object.keys(statusMessages).forEach(function (id) {
      var msg = statusMessages[id];
      $(id).textContent = msg.text();
    });
  }

  function announce(text) {
    var live = $("live-status");
    live.textContent = "";
    window.setTimeout(function () { live.textContent = text; }, 50);
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  /** Add text to a node, highlighting [placeholders] the user still has to fill in. */
  function appendWithPlaceholders(node, text) {
    String(text).split(/(\[[^\]\n]{1,80}\])/).forEach(function (part, i) {
      if (!part) return;
      node.appendChild(i % 2 === 1 ? el("mark", "placeholder", part) : document.createTextNode(part));
    });
  }

  function setBusy(isBusy, button) {
    state.busy = isBusy;
    ["generate-btn", "update-btn", "skip-btn"].forEach(function (id) { $(id).disabled = isBusy; });
    var answerBtn = document.querySelector("#assistant-form button[type=submit]");
    if (answerBtn) answerBtn.disabled = isBusy;
    document.querySelectorAll(".spinner").forEach(function (s) { s.parentNode.removeChild(s); });
    if (isBusy && button) {
      var spinner = el("span", "spinner");
      spinner.setAttribute("aria-hidden", "true");
      button.insertBefore(spinner, button.firstChild);
    }
    $("report").setAttribute("aria-busy", isBusy ? "true" : "false");
  }

  // ---- Category chips ---------------------------------------------------
  function renderChips(containerId, name, values, selected) {
    var container = $(containerId);
    clear(container);
    values.forEach(function (value) {
      var id = name + "-" + (value || "unsure");
      var wrap = el("div", "chip");
      var input = document.createElement("input");
      input.type = "radio";
      input.name = name;
      input.id = id;
      input.value = value;
      input.checked = value === selected;
      var label = el("label", null, t(value ? "cat." + value : "cat.unsure"));
      label.setAttribute("for", id);
      wrap.appendChild(input);
      wrap.appendChild(label);
      container.appendChild(wrap);
    });
  }

  function selectedValue(name) {
    var checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : "";
  }

  // ---- Step 1: describe -------------------------------------------------
  function updateCounter() {
    var length = $("description").value.length;
    var counter = $("desc-count");
    counter.textContent = t("builder.counter", { n: length });
    counter.classList.toggle("over", length > MAX_DESCRIPTION);
  }

  function resetForNewReport() {
    state.categoryId = null;
    state.questions = {};
    state.labels = {};
    state.missingKeys = [];
    state.answers = {};
    state.skipped = {};
    state.transcript = [];
    state.report = null;
    state.emergency = false;
    state.emergencyText = null;
    state.tab = null;
    $("step2").hidden = true;
    $("report").hidden = true;
    $("empty-state").hidden = false;
    $("emergency-banner").hidden = true;
    $("checklist-details").open = false;
    setStatus("update-status", null, null);
    setStatus("action-status", null, null);
  }

  function onSubmitDescription(event) {
    event.preventDefault();
    if (state.busy) return;

    var description = $("description").value.trim();
    if (!description) {
      setStatus("form-status", "error", function () { return t("builder.needDesc"); });
      $("description").focus();
      return;
    }
    if (description.length < MIN_DESCRIPTION) {
      setStatus("form-status", "error", function () { return t("builder.tooShort"); });
      $("description").focus();
      return;
    }
    if (description.length > MAX_DESCRIPTION) {
      setStatus("form-status", "error", function () { return t("builder.tooLong"); });
      $("description").focus();
      return;
    }

    resetForNewReport();
    state.request = {
      description: description,
      category_hint: selectedValue("hint"),
      location: $("location").value.trim(),
      date_noticed: $("date-noticed").value
    };

    setBusy(true, $("generate-btn"));
    setStatus("form-status", "info", function () { return t("builder.analyzing"); });

    api.analyze(state.request).then(function (result) {
      if (!result.ok) {
        setBusy(false);
        setStatus("form-status", "error", function () { return api.errorText(result.error); });
        return;
      }
      if (result.data.status === "off_topic") {
        setBusy(false);
        showOffTopic(result.data, "form-status");
        return;
      }
      applyAnalysis(result.data);
      setStatus("form-status", "info", function () { return t("builder.writing"); });
      return requestReport("form-status", "builder.ready", $("generate-btn"));
    });
  }

  function showOffTopic(data, statusId) {
    setStatus(statusId, "warn", function () { return pick(data, "message"); });
    announce(pick(data, "message"));
  }

  // ---- After /analyze ---------------------------------------------------
  function applyAnalysis(data) {
    state.categoryId = data.category.id;

    (data.follow_up_questions || []).forEach(function (q) {
      state.questions[q.key] = { en: q.question_en, ms: q.question_ms };
    });
    (data.missing_info || []).forEach(function (item) {
      state.labels[item.key] = { en: item.label_en, ms: item.label_ms, importance: item.importance };
      if (!state.questions[item.key]) state.questions[item.key] = { en: item.label_en, ms: item.label_ms };
    });
    state.missingKeys = (data.missing_info || []).map(function (item) { return item.key; });

    setEmergency(data.emergency);
    $("step2").hidden = false;
    renderStep2();
  }

  function setEmergency(emergency) {
    if (!emergency || !emergency.is_emergency) return;
    state.emergency = true;
    state.emergencyText = { en: emergency.message_en, ms: emergency.message_ms };
    renderEmergency();
    var banner = $("emergency-banner");
    banner.scrollIntoView({ block: "start" });
    banner.focus({ preventScroll: true });
  }

  function renderEmergency() {
    var banner = $("emergency-banner");
    if (!state.emergency) { banner.hidden = true; return; }
    $("emergency-text").textContent = window.CV.lang() === "ms" ? state.emergencyText.ms : state.emergencyText.en;
    banner.hidden = false;
  }

  // ---- Step 2: category, assistant, checklist ----------------------------
  function renderStep2() {
    renderChips("final-chips", "final-category", CATEGORY_IDS, state.categoryId);
    renderAssistant();
    renderChecklist();
  }

  function nextQuestionKey() {
    for (var i = 0; i < state.missingKeys.length; i++) {
      var key = state.missingKeys[i];
      if (!state.answers[key] && !state.skipped[key]) return key;
    }
    return null;
  }

  function questionText(key) {
    var q = state.questions[key];
    if (!q) return key;
    return window.CV.lang() === "ms" ? q.ms : q.en;
  }

  function renderAssistant() {
    var log = $("chat-log");
    clear(log);
    state.transcript.forEach(function (entry) {
      var ai = el("li", "chat-ai");
      ai.appendChild(el("span", "chat-who", t("step2.who.ai")));
      ai.appendChild(document.createTextNode(questionText(entry.key)));
      log.appendChild(ai);

      var user = el("li", "chat-user");
      user.appendChild(el("span", "chat-who", t("step2.who.you")));
      user.appendChild(document.createTextNode(entry.skipped ? t("step2.skipped") : entry.answer));
      log.appendChild(user);
    });

    var key = nextQuestionKey();
    var form = $("assistant-form");
    var done = $("assistant-done");
    if (key) {
      form.hidden = false;
      done.hidden = true;
      $("assistant-question").textContent = questionText(key);
      form.setAttribute("data-key", key);
    } else {
      form.hidden = true;
      done.hidden = false;
      done.textContent = state.missingKeys.length === 0 ? t("step2.allComplete") : t("step2.assistantDone");
    }
  }

  function onAssistantAnswer(event) {
    event.preventDefault();
    if (state.busy) return;
    var key = $("assistant-form").getAttribute("data-key");
    var input = $("assistant-input");
    var answer = input.value.trim();
    if (!key) return;
    if (!answer) { input.focus(); return; }
    state.answers[key] = answer;
    state.transcript.push({ key: key, answer: answer });
    input.value = "";
    renderAssistant();
    renderChecklist();
    focusAssistant();
  }

  function onAssistantSkip() {
    if (state.busy) return;
    var key = $("assistant-form").getAttribute("data-key");
    if (!key) return;
    state.skipped[key] = true;
    state.transcript.push({ key: key, skipped: true });
    $("assistant-input").value = "";
    renderAssistant();
    focusAssistant();
  }

  function focusAssistant() {
    if (!$("assistant-form").hidden) $("assistant-input").focus();
    else $("update-btn").focus();
  }

  function renderChecklist() {
    var container = $("checklist");
    clear(container);
    state.missingKeys.forEach(function (key) {
      var info = state.labels[key] || { en: key, ms: key, importance: "low" };
      var item = el("div", "checklist-item" + (state.answers[key] ? " done" : ""));
      var label = el("label", null, window.CV.lang() === "ms" ? info.ms : info.en);
      label.setAttribute("for", "check-" + key);
      var badge = el("span", "importance importance-" + info.importance, t("importance." + info.importance));
      label.appendChild(badge);

      var input = document.createElement("input");
      input.type = "text";
      input.id = "check-" + key;
      input.maxLength = 300;
      input.autocomplete = "off";
      input.value = state.answers[key] || "";
      input.addEventListener("input", function () {
        var value = input.value.trim();
        if (value) state.answers[key] = value; else delete state.answers[key];
        item.classList.toggle("done", Boolean(value));
      });
      input.addEventListener("change", renderAssistant);

      item.appendChild(label);
      item.appendChild(input);
      container.appendChild(item);
    });
  }

  function onUpdateReport() {
    if (state.busy || !state.request) return;
    var hasAnswer = Object.keys(state.answers).some(function (k) { return state.answers[k]; });
    var categoryChanged = selectedValue("final-category") && selectedValue("final-category") !== (state.report && state.report.category.id);
    if (!hasAnswer && !categoryChanged) {
      setStatus("update-status", "warn", function () { return t("step2.noAnswers"); });
      return;
    }
    setStatus("update-status", "info", function () { return t("builder.writing"); });
    requestReport("update-status", "builder.updated", $("update-btn"));
  }

  // ---- /generate ----------------------------------------------------------
  function buildAnswers() {
    return Object.keys(state.answers)
      .filter(function (key) { return state.answers[key]; })
      .map(function (key) {
        return { key: key, question: (state.questions[key] || {}).en || key, answer: state.answers[key] };
      });
  }

  function requestReport(statusId, doneKey, button) {
    state.categoryId = selectedValue("final-category") || state.categoryId;
    setBusy(true, button);
    var payload = {
      description: state.request.description,
      category_id: state.categoryId,
      location: state.request.location,
      date_noticed: state.request.date_noticed,
      answers: buildAnswers()
    };
    return api.generate(payload).then(function (result) {
      setBusy(false);
      if (!result.ok) {
        setStatus(statusId, "error", function () { return api.errorText(result.error); });
        return;
      }
      if (result.data.status === "off_topic") {
        showOffTopic(result.data, statusId);
        return;
      }
      state.report = result.data;
      state.missingKeys = (result.data.missing_info || []).map(function (item) { return item.key; });
      (result.data.missing_info || []).forEach(function (item) {
        state.labels[item.key] = { en: item.label_en, ms: item.label_ms, importance: item.importance };
        if (!state.questions[item.key]) state.questions[item.key] = { en: item.label_en, ms: item.label_ms };
      });
      setEmergency(result.data.emergency);
      if (!state.tab) state.tab = window.CV.lang() === "ms" ? "ms" : "en";

      renderStep2();
      renderReport();

      var message = function () {
        return t(doneKey, {
          score: state.report.completeness_score,
          status: t("status." + state.report.readiness_code)
        });
      };
      setStatus(statusId, "info", message);
      announce(message());
    });
  }

  // ---- Right card: the report --------------------------------------------
  function reportFor(lang) {
    return lang === "ms" ? state.report.report_ms : state.report.report_en;
  }

  function reportText(tab) {
    function one(lang) { var r = reportFor(lang); return r.subject + "\n\n" + r.body; }
    if (tab === "both") return one("ms") + "\n\n----------\n\n" + one("en");
    return one(tab);
  }

  function reportSubject(tab) {
    if (tab === "both") return state.report.report_ms.subject + " / " + state.report.report_en.subject;
    return reportFor(tab).subject;
  }

  function renderReport() {
    var r = state.report;
    if (!r) return;
    $("empty-state").hidden = true;
    $("report").hidden = false;

    // Readiness checker (score is calculated by the backend code, not the AI)
    var score = Math.max(0, Math.min(100, Number(r.completeness_score) || 0));
    $("score").textContent = score + "%";
    $("progress").setAttribute("aria-valuenow", String(score));
    $("progress").setAttribute("aria-valuetext", score + "%");
    $("progress-bar").style.width = score + "%";
    var badge = $("status-badge");
    badge.className = "badge badge-" + r.readiness_code;
    badge.textContent = t("status." + r.readiness_code);
    $("clarity").textContent = (r.improvement_suggestions || []).length ? t("report.clarityImprove") : t("report.clarityGood");

    var missingList = $("missing-list");
    clear(missingList);
    if ((r.missing_info || []).length === 0) {
      missingList.appendChild(el("li", null, t("report.nothingMissing")));
    } else {
      r.missing_info.forEach(function (item) { missingList.appendChild(el("li", null, pick(item, "label"))); });
    }

    renderTabs();

    $("report-category").textContent = pick(r.category, "label");

    var channels = $("channels");
    clear(channels);
    (r.suggested_channels || []).forEach(function (c) {
      var li = el("li");
      li.appendChild(el("strong", null, pick(c, "name")));
      li.appendChild(document.createTextNode(": " + pick(c, "reason")));
      channels.appendChild(li);
    });
    $("verify-note").textContent = pick(r, "verification_note");

    var suggestions = $("suggestions");
    clear(suggestions);
    if ((r.improvement_suggestions || []).length === 0) {
      suggestions.appendChild(el("li", null, t("report.noSuggestions")));
    } else {
      r.improvement_suggestions.forEach(function (s) {
        suggestions.appendChild(el("li", null, window.CV.lang() === "ms" ? s.ms : s.en));
      });
    }

    updateShareLinks();
  }

  function renderTabs() {
    document.querySelectorAll("[role=tab]").forEach(function (tab) {
      var selected = tab.getAttribute("data-tab") === state.tab;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
    });
    $("report-panel").setAttribute("aria-labelledby", "tab-" + state.tab);

    var panel = $("report-panel");
    clear(panel);
    var langs = state.tab === "both" ? ["ms", "en"] : [state.tab];
    langs.forEach(function (lang) {
      var r = reportFor(lang);
      var letter = el("article", "letter");
      letter.setAttribute("lang", lang);
      letter.appendChild(el("span", "letter-lang", t(lang === "ms" ? "report.langMs" : "report.langEn")));
      var subject = el("h3", "letter-subject");
      appendWithPlaceholders(subject, r.subject);
      var body = el("div", "letter-body");
      appendWithPlaceholders(body, r.body);
      letter.appendChild(subject);
      letter.appendChild(body);
      panel.appendChild(letter);
    });
  }

  function selectTab(tab, focus) {
    state.tab = tab;
    renderTabs();
    updateShareLinks();
    if (focus) $("tab-" + tab).focus();
  }

  function onTabKeydown(event) {
    var order = ["ms", "en", "both"];
    var index = order.indexOf(state.tab);
    if (event.key === "ArrowRight") index = (index + 1) % order.length;
    else if (event.key === "ArrowLeft") index = (index + order.length - 1) % order.length;
    else if (event.key === "Home") index = 0;
    else if (event.key === "End") index = order.length - 1;
    else return;
    event.preventDefault();
    selectTab(order[index], true);
  }

  function updateShareLinks() {
    if (!state.report) return;
    var text = reportText(state.tab);
    $("whatsapp-link").href = "https://wa.me/?text=" + encodeURIComponent(text);
    $("email-link").href = "mailto:?subject=" + encodeURIComponent(reportSubject(state.tab)) +
      "&body=" + encodeURIComponent(text);
  }

  // ---- Actions ------------------------------------------------------------
  /** Copy text to the clipboard, then call callback(true/false). */
  function copyText(text, callback) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        function () { callback(true); },
        function () { callback(fallbackCopy(text)); }
      );
    } else {
      callback(fallbackCopy(text));
    }
  }

  function onCopy() {
    if (!state.report) return;
    copyText(reportText(state.tab), function (ok) {
      if (ok) setStatus("action-status", "info", function () { return t("report.copied"); });
      else setStatus("action-status", "error", function () { return t("report.copyFailed"); });
    });
  }

  // Many email apps cut off very long mailto: links (about 2000 characters).
  var MAILTO_LIMIT = 1800;

  function onEmailClick(event) {
    if (!state.report) { event.preventDefault(); return; }
    if ($("email-link").href.length <= MAILTO_LIMIT) return; // short enough: open normally

    // Long report: copy the full text first, then open a short email to paste into.
    event.preventDefault();
    var shortLink = "mailto:?subject=" + encodeURIComponent(reportSubject(state.tab)) +
      "&body=" + encodeURIComponent(t("report.emailPaste"));
    copyText(reportText(state.tab), function (ok) {
      if (ok) setStatus("action-status", "info", function () { return t("report.emailCopied"); });
      else setStatus("action-status", "error", function () { return t("report.copyFailed"); });
      window.location.href = shortLink;
    });
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  /** Today's date written out in the letter's own language, e.g. "5 Disember 2026". */
  function letterDate(lang) {
    var options = { day: "numeric", month: "long", year: "numeric" };
    try {
      return new Date().toLocaleDateString(lang === "ms" ? "ms-MY" : "en-GB", options);
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  /** For paper: each [placeholder] becomes a blank line to write on, with a small label. */
  function appendForPrint(node, text) {
    String(text).split(/(\[[^\]\n]{1,80}\])/).forEach(function (part, i) {
      if (!part) return;
      if (i % 2 === 0) { node.appendChild(document.createTextNode(part)); return; }
      var blank = el("span", "print-blank");
      blank.setAttribute("aria-hidden", "true");
      node.appendChild(blank);
      node.appendChild(el("span", "print-hint", "(" + part.slice(1, -1) + ")"));
    });
  }

  /** Builds the printable letter(s). One page per language. */
  function fillPrintArea() {
    var area = $("print-area");
    clear(area);
    if (!state.report) return;
    var langs = state.tab === "both" ? ["ms", "en"] : [state.tab];
    langs.forEach(function (lang) {
      var r = reportFor(lang);
      var page = el("section", "print-letter");
      page.setAttribute("lang", lang);
      page.appendChild(el("p", "print-date", window.CV.tIn(lang, "print.date", { date: letterDate(lang) })));
      var subject = el("h1", "print-subject");
      appendForPrint(subject, r.subject);
      page.appendChild(subject);
      var body = el("div", "print-body");
      appendForPrint(body, r.body);
      page.appendChild(body);
      area.appendChild(page);
    });
  }

  function onPrint() {
    if (!state.report) return;
    fillPrintArea();
    window.print();
  }

  // ---- Language change: redraw everything that came from JavaScript ------
  function onLanguageChange() {
    updateCounter();
    renderChips("hint-chips", "hint", [""].concat(CATEGORY_IDS), selectedValue("hint"));
    if (!$("step2").hidden) {
      var current = selectedValue("final-category") || state.categoryId;
      state.categoryId = current;
      renderStep2();
    }
    renderEmergency();
    if (state.report) renderReport();
    refreshStatuses();
  }

  // ---- Start --------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", function () {
    renderChips("hint-chips", "hint", [""].concat(CATEGORY_IDS), "");
    updateCounter();

    var now = new Date();
    var today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    $("date-noticed").max = today;

    $("description").addEventListener("input", updateCounter);
    $("describe-form").addEventListener("submit", onSubmitDescription);
    $("assistant-form").addEventListener("submit", onAssistantAnswer);
    $("skip-btn").addEventListener("click", onAssistantSkip);
    $("update-btn").addEventListener("click", onUpdateReport);
    $("copy-btn").addEventListener("click", onCopy);
    $("pdf-btn").addEventListener("click", onPrint);
    $("email-link").addEventListener("click", onEmailClick);
    window.addEventListener("beforeprint", fillPrintArea);

    document.querySelectorAll("[role=tab]").forEach(function (tab) {
      tab.addEventListener("click", function () { selectTab(tab.getAttribute("data-tab"), false); });
      tab.addEventListener("keydown", onTabKeydown);
    });

    document.addEventListener("cv:langchange", onLanguageChange);
    loadExampleFromUrl();
  });

  // ---- Examples page: builder.html?example=roads ---------------------------
  // Fills the form only. The user still chooses Generate Report (no automatic AI call).
  var EXAMPLE_IDS = ["rubbish", "roads", "streetlights"];

  function loadExampleFromUrl() {
    var id = null;
    try { id = new URLSearchParams(window.location.search).get("example"); } catch (e) { id = null; }
    if (EXAMPLE_IDS.indexOf(id) === -1) return;

    $("description").value = t("ex." + id + ".desc");
    $("location").value = t("ex." + id + ".location");
    renderChips("hint-chips", "hint", [""].concat(CATEGORY_IDS), id);
    updateCounter();
    setStatus("form-status", "info", function () { return t("builder.exampleLoaded"); });

    // Remove ?example=... so refreshing the page does not reload the example over the user's edits.
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    $("description").focus();
  }
})();
