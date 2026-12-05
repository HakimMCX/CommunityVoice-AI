/*
 * Photo preparation for Image Analysis (Feature 7). Runs only on the user's device.
 * - Accepts JPG, PNG or WebP up to 10 MB.
 * - Shrinks the photo to at most 1280 px and re-saves it as JPEG. Re-drawing the
 *   picture also drops hidden photo data (EXIF), such as GPS location.
 * - The result is sent once to the API for checking. Nothing is stored.
 */
(function () {
  "use strict";

  var ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
  var MAX_INPUT_BYTES = 10 * 1024 * 1024;
  var MAX_SIDE = 1280;
  var MAX_OUTPUT_BYTES = 2800000; // server limit is 3,000,000

  /** Returns an i18n error key, or null if the file looks fine. */
  function check(file) {
    if (!file) return "photo.badType";
    if (ALLOWED_TYPES.indexOf(file.type) === -1) return "photo.badType";
    if (file.size > MAX_INPUT_BYTES) return "photo.tooBig";
    return null;
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("read")); };
      img.src = url;
    });
  }

  function encode(img, quality) {
    var scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; // PNG transparency becomes white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality).split(",")[1] || "";
  }

  /** Resolves to { base64, format: "jpeg" }. Rejects if the photo cannot be read. */
  function prepare(file) {
    var url = URL.createObjectURL(file);
    return loadImage(url)
      .then(function (img) {
        var base64 = encode(img, 0.85);
        if (base64.length * 0.75 > MAX_OUTPUT_BYTES) base64 = encode(img, 0.65);
        if (!base64 || base64.length * 0.75 > MAX_OUTPUT_BYTES) throw new Error("size");
        return { base64: base64, format: "jpeg" };
      })
      .then(
        function (result) { URL.revokeObjectURL(url); return result; },
        function (err) { URL.revokeObjectURL(url); throw err; }
      );
  }

  window.CV = window.CV || {};
  window.CV.photo = { check: check, prepare: prepare, ACCEPT: ALLOWED_TYPES.join(",") };
})();
