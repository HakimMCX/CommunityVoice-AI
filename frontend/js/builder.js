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
    busy: false,
    savedId: null,        // id in Report History, after "Save to History"
    photoFile: null,      // the chosen photo (stays on this device until analysed)
    photoUrl: null,       // preview address for the chosen photo
    photo: null,          // latest /analyze-image result
    photoBusy: false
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
    ["generate-btn", "update-btn", "skip-btn", "save-btn"].forEach(function (id) { $(id).disabled = isBusy; });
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
    state.savedId = null;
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
    return personalize(lang === "ms" ? state.report.report_ms : state.report.report_en, lang);
  }

  // ---- Letter details (this browser only) ---------------------------------
  // Typed details replace the [blanks] in the letter. They are never sent to
  // AWS or the AI, never saved in Report History, and are lost when the page closes.
  var letterDetails = {};
  var EMAIL_BLANK = { en: "[Your email address]", ms: "[Alamat e-mel anda]" };

  function cleanDetail(value) {
    return String(value || "").replace(/[\[\]\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
  }

  function hasDetails() {
    return Object.keys(letterDetails).some(function (key) { return letterDetails[key]; });
  }

  /** Same layout as backend/letter.py: the whole letter as plain text. */
  function letterToText(letter) {
    return [
      letter.sender.join("\n"),
      letter.date,
      letter.recipient.join("\n"),
      letter.salutation,
      letter.subject_line
    ].concat(letter.paragraphs, [
      letter.closing[0],
      letter.closing[1] + "\n\n\n" + letter.signature.join("\n")
    ]).join("\n\n");
  }

  /** Returns the report with the typed letter details filled in (or the report unchanged). */
  function personalize(report, lang) {
    var original = report && report.letter;
    if (!hasDetails() || !original || !Array.isArray(original.sender) || original.sender.length < 4 ||
        !Array.isArray(original.recipient) || original.recipient.length < 5) {
      return report;
    }
    var d = letterDetails;
    var senderFilled = Boolean(d.name || d.address || d.city);
    var recipientFilled = Boolean(d.position || d.office || d.officeAddress || d.officeCity);

    var sender = [d.name || original.sender[0], d.address || original.sender[1], d.city || original.sender[2]];
    if (d.email) sender.push(d.email);
    else if (!senderFilled) sender.push(original.sender[3]); // optional line: dropped once you fill your details

    var recipient = [];
    if (d.officer) recipient.push(d.officer);
    else if (!recipientFilled) recipient.push(original.recipient[0]); // "if known": dropped when not given
    recipient.push(d.position || original.recipient[1], d.office || original.recipient[2],
      d.officeAddress || original.recipient[3], d.officeCity || original.recipient[4]);

    var paragraphs = original.paragraphs.map(function (text) {
      return d.email ? text.split(EMAIL_BLANK[lang]).join(d.email) : text;
    });
    var signature = original.signature.slice();
    if (d.name && signature.length) signature[signature.length - 1] = d.name;

    var letter = {
      sender: sender, date: original.date, recipient: recipient,
      salutation: original.salutation, subject_line: original.subject_line,
      paragraphs: paragraphs, closing: original.closing.slice(), signature: signature
    };
    return { subject: report.subject, body: letterToText(letter), letter: letter };
  }

  function onLetterDetailsInput(event) {
    var input = event.target;
    var field = input.getAttribute("data-field");
    if (!field) return;
    letterDetails[field] = cleanDetail(input.value);
    if (state.report) {
      renderTabs();
      updateShareLinks();
    }
  }

  function onLetterDetailsClear() {
    letterDetails = {};
    document.querySelectorAll(".ld-input").forEach(function (input) { input.value = ""; });
    if (state.report) {
      renderTabs();
      updateShareLinks();
    }
    $("ld-name").focus();
  }

  /** Plain text of the full letter(s), used by Copy and Email. The body already contains the subject line. */
  function reportText(tab) {
    function one(lang) { return reportFor(lang).body; }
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
      var article = el("article", "letter");
      article.setAttribute("lang", lang);
      article.appendChild(el("span", "letter-lang", t(lang === "ms" ? "report.langMs" : "report.langEn")));
      renderLetter(article, reportFor(lang), appendWithPlaceholders);
      panel.appendChild(article);
    });
  }

  /**
   * Draws a formal letter: sender, date, recipient, salutation, subject line,
   * paragraphs, closing and signature. `add` decides how [placeholders] look
   * (highlighted on screen, blank lines on paper).
   */
  function renderLetter(container, report, add) {
    var letter = report.letter;
    if (!letter || !Array.isArray(letter.paragraphs)) {
      var plain = el("div", "lt");
      add(plain, report.body || "");
      container.appendChild(plain);
      return;
    }
    function part(tag, className, text) {
      var node = el(tag, "lt " + className);
      add(node, text);
      container.appendChild(node);
    }
    part("div", "lt-address", letter.sender.join("\n"));
    part("div", "lt-date", letter.date);
    part("div", "lt-address", letter.recipient.join("\n"));
    part("p", "lt-salutation", letter.salutation);
    part("p", "lt-subject", letter.subject_line);
    letter.paragraphs.forEach(function (text) { part("p", "lt-para", text); });
    part("p", "lt-closing", letter.closing[0]);
    part("p", "lt-closing", letter.closing[1]);
    part("div", "lt-signature", letter.signature.join("\n"));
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
      var page = el("section", "print-letter");
      page.setAttribute("lang", lang);
      renderLetter(page, reportFor(lang), appendForPrint);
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
    if (state.photo) renderPhotoResult();
    if (state.photoUrl) $("photo-preview").alt = t("photo.previewAlt");
    renderHistory();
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

    // Feature 7: photo
    $("photo-input").addEventListener("change", onPhotoChosen);
    $("photo-analyze-btn").addEventListener("click", onPhotoAnalyze);
    $("photo-remove-btn").addEventListener("click", onPhotoRemove);

    // Feature 9: history (this browser only)
    $("save-btn").addEventListener("click", onSaveHistory);

    // Letter details (this browser only)
    document.querySelectorAll(".ld-input").forEach(function (input) {
      input.addEventListener("input", onLetterDetailsInput);
    });
    $("ld-clear").addEventListener("click", onLetterDetailsClear);
    $("view-history").addEventListener("click", function () { $("history-details").open = true; });
    $("history-clear").addEventListener("click", onClearHistory);
    renderHistory();

    document.addEventListener("cv:langchange", onLanguageChange);
    loadExampleFromUrl();
  });

  // ---- Feature 7: Image Analysis ------------------------------------------
  // The photo is shrunk on this device (photo.js), sent once to /analyze-image,
  // and never stored. AI observations are shown separately from the user's own
  // text. They only go into the description when the user chooses to add them.
  function onPhotoChosen() {
    onPhotoRemove(true);
    var file = $("photo-input").files[0];
    if (!file) return;
    var problem = window.CV.photo.check(file);
    if (problem) {
      $("photo-input").value = "";
      setStatus("photo-status", "error", function () { return t(problem); });
      return;
    }
    state.photoFile = file;
    state.photoUrl = URL.createObjectURL(file);
    var preview = $("photo-preview");
    preview.src = state.photoUrl;
    preview.alt = t("photo.previewAlt");
    preview.hidden = false;
    $("photo-analyze-btn").disabled = false;
    $("photo-remove-btn").hidden = false;
  }

  /** keepInput = true when a new file was just chosen (do not clear the file box). */
  function onPhotoRemove(keepInput) {
    if (state.photoUrl) URL.revokeObjectURL(state.photoUrl);
    state.photoFile = null;
    state.photoUrl = null;
    state.photo = null;
    if (keepInput !== true) $("photo-input").value = "";
    var preview = $("photo-preview");
    preview.removeAttribute("src");
    preview.hidden = true;
    $("photo-analyze-btn").disabled = true;
    $("photo-remove-btn").hidden = true;
    $("photo-result").hidden = true;
    clear($("photo-result"));
    setStatus("photo-status", null, null);
  }

  function setPhotoBusy(isBusy) {
    state.photoBusy = isBusy;
    var button = $("photo-analyze-btn");
    button.disabled = isBusy || !state.photoFile;
    $("photo-remove-btn").disabled = isBusy;
    var spinner = button.querySelector(".spinner");
    if (isBusy && !spinner) {
      spinner = el("span", "spinner");
      spinner.setAttribute("aria-hidden", "true");
      button.insertBefore(spinner, button.firstChild);
    } else if (!isBusy && spinner) {
      button.removeChild(spinner);
    }
  }

  function onPhotoAnalyze() {
    if (state.photoBusy || !state.photoFile) return;
    var file = state.photoFile;
    setPhotoBusy(true);
    setStatus("photo-status", "info", function () { return t("photo.preparing"); });

    window.CV.photo.prepare(file)
      .then(function (prepared) {
        setStatus("photo-status", "info", function () { return t("photo.analyzing"); });
        return api.analyzeImage({
          image_base64: prepared.base64,
          image_format: prepared.format,
          category_hint: selectedValue("hint")
        });
      }, function () {
        return { ok: false, error: { key: "photo.readFail" } };
      })
      .then(function (result) {
        setPhotoBusy(false);
        if (state.photoFile !== file) return; // the user removed or changed the photo meanwhile
        if (!result.ok) {
          setStatus("photo-status", "error", function () { return api.errorText(result.error); });
          return;
        }
        if (result.data.status === "off_topic") {
          showOffTopic(result.data, "photo-status");
          return;
        }
        state.photo = result.data;
        renderPhotoResult();
        setEmergency(result.data.emergency);
        // Suggest the category only if the user has not chosen one.
        if (!selectedValue("hint") && result.data.category) {
          renderChips("hint-chips", "hint", [""].concat(CATEGORY_IDS), result.data.category.id);
        }
        setStatus("photo-status", "info", function () { return t("photo.done"); });
        announce(t("photo.done"));
      });
  }

  function textIn(item) {
    return window.CV.lang() === "ms" ? item.ms : item.en;
  }

  function renderPhotoResult() {
    var box = $("photo-result");
    clear(box);
    var data = state.photo;
    if (!data) { box.hidden = true; return; }

    box.appendChild(el("p", "verify-note", pick(data, "note")));

    var category = el("p", "small");
    category.appendChild(el("strong", null, t("photo.category") + " "));
    category.appendChild(document.createTextNode(pick(data.category, "label")));
    box.appendChild(category);

    box.appendChild(el("h3", "photo-heading", t("photo.observations")));
    var seen = el("ul", "plain-list");
    data.observations.forEach(function (item) { seen.appendChild(el("li", null, textIn(item))); });
    box.appendChild(seen);

    if ((data.to_confirm || []).length) {
      box.appendChild(el("h3", "photo-heading", t("photo.toConfirm")));
      var check = el("ul", "plain-list");
      data.to_confirm.forEach(function (item) { check.appendChild(el("li", null, textIn(item))); });
      box.appendChild(check);
    }

    var add = el("button", "btn", t("photo.add"));
    add.type = "button";
    add.addEventListener("click", onPhotoAddToDescription);
    box.appendChild(add);
    box.hidden = false;
  }

  /** Adds the observations to the description, clearly labelled, for the user to check and edit. */
  function onPhotoAddToDescription() {
    if (!state.photo) return;
    var lines = state.photo.observations.map(function (item) { return "- " + textIn(item); });
    var block = t("photo.addHeader") + "\n" + lines.join("\n");
    var current = $("description").value.trim();
    var next = current ? current + "\n\n" + block : block;
    if (next.length > MAX_DESCRIPTION) {
      setStatus("photo-status", "error", function () { return t("photo.noSpace"); });
      return;
    }
    $("description").value = next;
    updateCounter();
    setStatus("photo-status", "info", function () { return t("photo.added"); });
    $("description").focus();
  }

  // ---- Feature 9: Report History (this browser only) ----------------------
  function formatSavedDate(iso) {
    try {
      return new Date(iso).toLocaleString(window.CV.lang() === "ms" ? "ms-MY" : "en-GB", {
        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
      });
    } catch (e) {
      return iso.slice(0, 16).replace("T", " ");
    }
  }

  function renderHistory() {
    var items = window.CV.history.list();
    $("history-summary").textContent = t("history.summary", { n: items.length });
    $("history-empty").hidden = items.length > 0;
    $("history-clear").hidden = items.length === 0;

    var list = $("history-list");
    clear(list);
    items.forEach(function (item) {
      var titleId = "history-title-" + item.id;
      var li = el("li", "history-item");
      var info = el("div", "history-info");
      var title = el("strong", "history-subject", reportForItem(item).subject);
      title.id = titleId;
      info.appendChild(title);

      var meta = el("p", "small muted history-meta");
      meta.appendChild(document.createTextNode(
        t("history.savedOn", { date: formatSavedDate(item.savedAt) }) + " | " +
        (Number(item.report.completeness_score) || 0) + "% "
      ));
      meta.appendChild(el("span", "badge badge-" + item.report.readiness_code, t("status." + item.report.readiness_code)));
      info.appendChild(meta);
      li.appendChild(info);

      var actions = el("div", "btn-row history-actions");
      var open = el("button", "btn", t("history.open"));
      open.type = "button";
      open.setAttribute("aria-describedby", titleId);
      open.addEventListener("click", function () { onOpenHistory(item.id); });
      var remove = el("button", "btn", t("history.delete"));
      remove.type = "button";
      remove.setAttribute("aria-describedby", titleId);
      remove.addEventListener("click", function () { onDeleteHistory(item.id); });
      actions.appendChild(open);
      actions.appendChild(remove);
      li.appendChild(actions);
      list.appendChild(li);
    });
  }

  function reportForItem(item) {
    return window.CV.lang() === "ms" ? item.report.report_ms : item.report.report_en;
  }

  /** Saves only when the user presses the button. Saving again updates the same entry. */
  function onSaveHistory() {
    if (!state.report || state.busy) return;
    var wasSaved = Boolean(state.savedId);
    try {
      state.savedId = window.CV.history.save({
        id: state.savedId,
        request: state.request,
        categoryId: state.categoryId,
        questions: state.questions,
        labels: state.labels,
        answers: state.answers,
        report: state.report
      });
    } catch (e) {
      setStatus("action-status", "error", function () { return t("history.saveFailed"); });
      return;
    }
    setStatus("action-status", "info", function () { return t(wasSaved ? "history.updated" : "history.saved"); });
    renderHistory();
  }

  function onOpenHistory(id) {
    if (state.busy) return;
    var item = window.CV.history.get(id);
    if (!item) { renderHistory(); return; }

    resetForNewReport();
    var request = item.request || {};
    $("description").value = request.description || "";
    $("location").value = request.location || "";
    $("date-noticed").value = request.date_noticed || "";
    renderChips("hint-chips", "hint", [""].concat(CATEGORY_IDS), request.category_hint || "");
    updateCounter();
    setStatus("form-status", null, null);

    state.request = request;
    state.categoryId = item.categoryId || (item.report.category && item.report.category.id) || "other";
    state.questions = item.questions || {};
    state.labels = item.labels || {};
    state.answers = item.answers || {};
    state.report = item.report;
    state.savedId = item.id;
    state.missingKeys = (item.report.missing_info || []).map(function (info) { return info.key; });
    state.tab = window.CV.lang() === "ms" ? "ms" : "en";
    if (item.report.emergency && item.report.emergency.is_emergency) {
      state.emergency = true;
      state.emergencyText = { en: item.report.emergency.message_en, ms: item.report.emergency.message_ms };
      renderEmergency();
    }

    $("step2").hidden = false;
    renderStep2();
    renderReport();
    setStatus("history-status", "info", function () { return t("history.opened"); });
    announce(t("history.opened"));
    $("report-title").scrollIntoView({ block: "start" });
  }

  function onDeleteHistory(id) {
    if (!window.confirm(t("history.confirmDelete"))) return;
    try { window.CV.history.remove(id); } catch (e) { /* storage unavailable */ }
    if (state.savedId === id) state.savedId = null;
    renderHistory();
    setStatus("history-status", "info", function () { return t("history.deleted"); });
  }

  function onClearHistory() {
    if (!window.CV.history.list().length) return;
    if (!window.confirm(t("history.confirmClear"))) return;
    try { window.CV.history.clear(); } catch (e) { /* storage unavailable */ }
    state.savedId = null;
    renderHistory();
    setStatus("history-status", "info", function () { return t("history.cleared"); });
  }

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
