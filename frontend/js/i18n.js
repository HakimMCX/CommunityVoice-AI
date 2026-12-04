/*
 * Bilingual interface (Feature 5).
 * - Every visible text has a key. HTML elements use data-i18n="key".
 * - Default language: English. The choice is remembered in localStorage.
 * - Other scripts call CV.t("key") and listen for the "cv:langchange" event.
 */
(function () {
  "use strict";

  var STORAGE_KEY = "cv_lang";

  var DICT = {
    en: {
      "skip": "Skip to main content",
      "disclaimer": "CommunityVoice AI helps you prepare your report. It does not submit anything to the authorities.",
      "nav.label": "Main navigation",
      "nav.home": "Home",
      "nav.builder": "Report Builder",
      "nav.examples": "Examples",
      "nav.how": "How It Works",
      "lang.label": "Language",
      "theme.label": "Display mode",
      "theme.light": "Light",
      "theme.dark": "Dark",
      "footer.bedrock": "Built with Amazon Bedrock",
      "footer.bedrockText": "Reports are drafted by an AI model on Amazon Bedrock. Always check the result.",
      "footer.privacyTitle": "Privacy notice",
      "footer.privacy": "Your text is sent to Amazon Bedrock only to prepare your report. It is not stored on our server and is not written to logs. AI processing may take place in AWS Regions outside Malaysia. Please do not enter IC numbers, phone numbers or other sensitive personal details.",
      "footer.disclaimerTitle": "Disclaimer",
      "footer.disclaimer": "CommunityVoice AI only prepares complaint reports. It never submits reports or contacts any authority or organisation. AI output can contain mistakes, so check every detail. Reporting channels are general suggestions only. Please verify with the relevant authority.",

      "home.title": "CommunityVoice AI - Turn your community concern into a clear complaint report",
      "home.heroTitle": "Turn your community concern into a clear complaint report.",
      "home.heroText": "Describe a problem in your area in your own words, in Bahasa Melayu or English. CommunityVoice AI helps you add missing details and prepares a clear, polite complaint report in both languages, ready for you to review.",
      "home.cta": "Start a Report",
      "home.howTitle": "How it works",
      "home.step1Title": "Describe the Issue",
      "home.step1Text": "Write what you saw, for example a pothole, rubbish that was not collected or a broken streetlight.",
      "home.step2Title": "Complete Missing Information",
      "home.step2Text": "The assistant asks short questions about details that are missing, such as the street name or how long the problem has existed.",
      "home.step3Title": "Review and Prepare Your Report",
      "home.step3Text": "Check the report in Bahasa Melayu and English, then copy, download or share it yourself.",
      "home.catsTitle": "What can you report?",
      "home.catRoads": "Roads and potholes",
      "home.catRoadsText": "Potholes, damaged road surfaces and broken road features.",
      "home.catRubbish": "Uncollected rubbish",
      "home.catRubbishText": "Missed collections, overflowing bins and illegal dumping.",
      "home.catLights": "Streetlights",
      "home.catLightsText": "Streetlights that are broken, flickering or always off.",
      "home.catDrains": "Drains and flooding",
      "home.catDrainsText": "Blocked or damaged drains and flooding after rain.",
      "home.catOther": "Other community issues",
      "home.catOtherText": "Damaged public facilities and other shared community problems.",
      "home.exTitle": "Before and after",
      "home.exBefore": "Before: what a resident might type",
      "home.exAfter": "After: a clear report (illustration)",
      "home.exSubject": "Complaint: Large Pothole Endangering Motorcyclists at [Street name / location]",
      "home.exBody": "To Whom It May Concern,\n\nI would like to report a road safety issue in my area.\n\nDescription of the issue: There is a large pothole on the road in front of my house at [Street name / location]. The pothole has been there for a long time.\n\nImpact on the community: The pothole is dangerous for motorcyclists who use this road.\n\nRequest: I respectfully request the relevant authority to inspect the location and consider suitable repair work.\n\nThank you for your attention.\n\nYours faithfully,\n[Your name]",
      "home.exNote": "This is an example for illustration. Your own report is written only from the details you give. Missing details stay as placeholders in [square brackets].",
      "home.impactTitle": "Impact",
      "home.impactLabel": "Estimated time saved per report:",
      "home.impactValue": "[X] minutes",
      "home.impactNote": "Estimate to be confirmed by the team.",

      "builder.title": "Report Builder - CommunityVoice AI",
      "builder.heading": "Report Builder",
      "builder.intro": "Describe the issue, answer a few short questions, then review your report in Bahasa Melayu and English.",
      "builder.step1": "1. Describe the issue",
      "builder.categoryLegend": "Category (optional)",
      "builder.categoryHelp": "Choose one if you know it. The AI will also suggest a category.",
      "cat.unsure": "Not sure",
      "cat.roads": "Roads and potholes",
      "cat.rubbish": "Uncollected rubbish",
      "cat.streetlights": "Streetlights",
      "cat.drains": "Drains and flooding",
      "cat.other": "Other community issues",
      "builder.descLabel": "Describe the problem",
      "builder.descHelp": "Use your own words. Do not include IC numbers, phone numbers or other sensitive personal details.",
      "builder.descPlaceholder": "Example: There is a big pothole on the road in front of my house. It has been there a long time and is dangerous for motorcyclists.",
      "builder.counter": "{n} / 1500 characters",
      "builder.locationLabel": "Location (optional)",
      "builder.locationHelp": "Street name, taman, landmark or area.",
      "builder.dateLabel": "Date noticed (optional)",
      "builder.generate": "Generate Report",
      "builder.analyzing": "Checking your description...",
      "builder.writing": "Writing your report...",
      "builder.ready": "Your report is ready. Completeness: {score}%. Status: {status}.",
      "builder.updated": "Your report has been updated. Completeness: {score}%. Status: {status}.",
      "builder.needDesc": "Please describe the issue first.",
      "builder.tooShort": "Please add a little more detail (at least a few words).",
      "builder.tooLong": "Your description is longer than 1500 characters. Please shorten it.",

      "step2.heading": "2. Missing information",
      "step2.categoryTitle": "Suggested category",
      "step2.categoryHelp": "This is an AI suggestion. If it is wrong, choose the correct category below.",
      "step2.categoryLegend": "Correct the category",
      "step2.assistantTitle": "Follow-up assistant",
      "step2.assistantIntro": "Answer one question at a time. If you do not know, choose Skip. Never guess.",
      "step2.answerLabel": "Your answer",
      "step2.answer": "Answer",
      "step2.skip": "Skip",
      "step2.assistantDone": "No more questions. Choose Update Report to add your answers to the report.",
      "step2.allComplete": "All the main details are provided.",
      "step2.who.ai": "Assistant",
      "step2.who.you": "You",
      "step2.skipped": "(Skipped)",
      "examples.title": "Examples - CommunityVoice AI",
      "examples.heading": "Examples",
      "how.title": "How It Works - CommunityVoice AI",
      "how.heading": "How It Works",
      "soon.text": "This page will be added in the next phase of the project. You can already prepare a report in the Report Builder.",
      "soon.cta": "Go to Report Builder",
      "examples.intro": "Try one of these examples. Choose \"Use this example\" to load it into the Report Builder. You can change the text before you generate the report.",
      "examples.fictional": "These examples are made up for demonstration. The place names are fictional.",
      "examples.use": "Use this example",
      "examples.locationLabel": "Location:",
      "examples.noLocation": "Not given (the assistant will ask for it)",
      "ex.rubbish.desc": "Rubbish at the public bins beside Jalan Cempaka has not been collected for more than a week. It is overflowing onto the road, smells bad and attracts flies and rats.",
      "ex.rubbish.location": "Jalan Cempaka, Taman Seri Murni",
      "ex.roads.desc": "There is a big pothole on the road in front of my house. It has been there a long time and is dangerous for motorcyclists.",
      "ex.roads.location": "",
      "ex.streetlights.desc": "Three streetlights on Lorong Melati 2 have been off for the past two weeks. The area is very dark at night and residents feel unsafe walking there.",
      "ex.streetlights.location": "Lorong Melati 2, Taman Seri Murni",
      "builder.exampleLoaded": "Example loaded. Check the details, then choose Generate Report.",
      "step2.checklistSummary": "Show the missing information checklist",
      "step2.checklistHelp": "You can also fill in any missing detail here.",
      "step2.update": "Update Report",
      "step2.noAnswers": "Please answer at least one question before updating the report.",
      "importance.high": "Important",
      "importance.medium": "Helpful",
      "importance.low": "Optional",

      "report.heading": "Your report",
      "report.empty": "Your report will appear here after you describe the issue and choose Generate Report.",
      "report.completeness": "Completeness",
      "report.progressLabel": "Report completeness",
      "report.readiness": "Readiness",
      "report.guidance": "This status is guidance only. It does not guarantee that an authority will accept the complaint.",
      "report.clarity": "Clarity",
      "report.clarityGood": "Clear and complete",
      "report.clarityImprove": "Can be improved (see suggestions below)",
      "report.stillMissing": "Still missing",
      "report.nothingMissing": "No main details are missing.",
      "status.needs_info": "Needs More Information",
      "status.almost": "Almost Ready",
      "status.ready": "Ready to Review",
      "report.tabsLabel": "Report language",
      "report.tabMs": "BM",
      "report.tabEn": "EN",
      "report.tabBoth": "Both",
      "report.langMs": "Bahasa Melayu",
      "report.langEn": "English",
      "report.placeholderHint": "Text in [square brackets] is missing information. Replace it before you use the report.",
      "report.category": "Suggested category",
      "report.channels": "Possible reporting channels",
      "report.channelsIntro": "These are general types of channels, not confirmed contacts.",
      "report.channelsHow": "To find the right channel, check the official website of your local council or visit its office, and ask which department handles this type of issue. Use only contact details you find from official sources.",
      "report.emailCopied": "The report is long, so it was copied. Paste it into the email that opens.",
      "report.emailPaste": "(Paste your report here.)",
      "report.suggestions": "Suggestions for improvement",
      "report.noSuggestions": "No suggestions. Please still review the report carefully.",
      "report.actions": "Use your report",
      "report.copy": "Copy Report",
      "report.copied": "Report copied.",
      "report.copyFailed": "Could not copy automatically. Please select the text and copy it.",
      "report.pdf": "Download PDF",
      "report.pdfHelp": "Download PDF opens the print window. Choose \"Save as PDF\" as the printer.",
      "report.whatsapp": "Share to WhatsApp",
      "report.email": "Email",
      "report.newWindow": "(opens in a new window)",
      "report.notSent": "Nothing is sent to any authority. You decide where to send your report.",
      "print.date": "Date: {date}",

      "err.network": "We could not reach the service. Please check your internet connection and try again.",
      "err.config": "The website is not set up correctly (missing configuration). Please try again later.",
      "err.busy": "Too many requests right now. Please wait a moment and try again.",
      "err.quota": "Today's usage limit has been reached. Please try again tomorrow.",
      "err.forbidden": "The service refused the request. Please refresh the page and try again.",
      "err.timeout": "The AI took too long to answer. Please try again.",
      "err.generic": "Something went wrong. Please try again."
    },

    ms: {
      "skip": "Langkau ke kandungan utama",
      "disclaimer": "CommunityVoice AI membantu anda menyediakan laporan. Ia tidak menghantar apa-apa kepada pihak berkuasa.",
      "nav.label": "Navigasi utama",
      "nav.home": "Utama",
      "nav.builder": "Penyedia Laporan",
      "nav.examples": "Contoh",
      "nav.how": "Cara Ia Berfungsi",
      "lang.label": "Bahasa",
      "theme.label": "Mod paparan",
      "theme.light": "Cerah",
      "theme.dark": "Gelap",
      "footer.bedrock": "Dibina dengan Amazon Bedrock",
      "footer.bedrockText": "Laporan dirangka oleh model AI di Amazon Bedrock. Sentiasa semak hasilnya.",
      "footer.privacyTitle": "Notis privasi",
      "footer.privacy": "Teks anda dihantar kepada Amazon Bedrock hanya untuk menyediakan laporan anda. Ia tidak disimpan di pelayan kami dan tidak ditulis ke dalam log. Pemprosesan AI mungkin berlaku di Rantau AWS di luar Malaysia. Sila jangan masukkan nombor IC, nombor telefon atau butiran peribadi sensitif yang lain.",
      "footer.disclaimerTitle": "Penafian",
      "footer.disclaimer": "CommunityVoice AI hanya menyediakan laporan aduan. Ia tidak sekali-kali menghantar laporan atau menghubungi mana-mana pihak berkuasa atau organisasi. Hasil AI mungkin mengandungi kesilapan, jadi semak setiap butiran. Saluran laporan hanyalah cadangan umum. Sila sahkan dengan pihak berkuasa yang berkaitan.",

      "home.title": "CommunityVoice AI - Jadikan kebimbangan komuniti anda laporan aduan yang jelas",
      "home.heroTitle": "Jadikan kebimbangan komuniti anda laporan aduan yang jelas.",
      "home.heroText": "Huraikan masalah di kawasan anda dengan perkataan anda sendiri, dalam Bahasa Melayu atau Bahasa Inggeris. CommunityVoice AI membantu anda menambah butiran yang tiada dan menyediakan laporan aduan yang jelas dan sopan dalam kedua-dua bahasa, sedia untuk anda semak.",
      "home.cta": "Mula Laporan",
      "home.howTitle": "Cara ia berfungsi",
      "home.step1Title": "Huraikan Isu",
      "home.step1Text": "Tulis apa yang anda lihat, contohnya lubang jalan, sampah yang tidak dikutip atau lampu jalan yang rosak.",
      "home.step2Title": "Lengkapkan Maklumat yang Tiada",
      "home.step2Text": "Pembantu akan bertanya soalan ringkas tentang butiran yang tiada, seperti nama jalan atau berapa lama masalah itu wujud.",
      "home.step3Title": "Semak dan Sediakan Laporan Anda",
      "home.step3Text": "Semak laporan dalam Bahasa Melayu dan Bahasa Inggeris, kemudian salin, muat turun atau kongsi sendiri.",
      "home.catsTitle": "Apa yang boleh anda laporkan?",
      "home.catRoads": "Jalan dan lubang",
      "home.catRoadsText": "Lubang jalan, permukaan jalan rosak dan kemudahan jalan yang rosak.",
      "home.catRubbish": "Sampah tidak dikutip",
      "home.catRubbishText": "Kutipan tertinggal, tong sampah melimpah dan pembuangan haram.",
      "home.catLights": "Lampu jalan",
      "home.catLightsText": "Lampu jalan yang rosak, berkelip atau sentiasa padam.",
      "home.catDrains": "Longkang dan banjir",
      "home.catDrainsText": "Longkang tersumbat atau rosak dan banjir selepas hujan.",
      "home.catOther": "Isu komuniti lain",
      "home.catOtherText": "Kemudahan awam yang rosak dan masalah komuniti bersama yang lain.",
      "home.exTitle": "Sebelum dan selepas",
      "home.exBefore": "Sebelum: apa yang mungkin ditulis oleh penduduk",
      "home.exAfter": "Selepas: laporan yang jelas (ilustrasi)",
      "home.exSubject": "Aduan: Lubang Besar di Jalan yang Membahayakan Penunggang Motosikal di [Nama jalan / lokasi]",
      "home.exBody": "Kepada Pihak Berkenaan,\n\nSaya ingin melaporkan satu isu keselamatan jalan raya di kawasan saya.\n\nKeterangan isu: Terdapat sebuah lubang besar di jalan hadapan rumah saya di [Nama jalan / lokasi]. Lubang tersebut telah wujud sejak sekian lama.\n\nKesan kepada komuniti: Lubang tersebut membahayakan penunggang motosikal yang menggunakan jalan ini.\n\nPermohonan: Saya dengan hormatnya memohon pihak berkuasa yang berkaitan untuk memeriksa lokasi tersebut dan mempertimbangkan kerja-kerja pembaikan yang sesuai.\n\nSekian, terima kasih.\n\nYang benar,\n[Nama anda]",
      "home.exNote": "Ini contoh untuk ilustrasi. Laporan anda sendiri ditulis hanya berdasarkan butiran yang anda berikan. Butiran yang tiada kekal sebagai ruang kosong dalam [kurungan siku].",
      "home.impactTitle": "Impak",
      "home.impactLabel": "Anggaran masa dijimatkan bagi setiap laporan:",
      "home.impactValue": "[X] minit",
      "home.impactNote": "Anggaran akan disahkan oleh pasukan.",

      "builder.title": "Penyedia Laporan - CommunityVoice AI",
      "builder.heading": "Penyedia Laporan",
      "builder.intro": "Huraikan isu, jawab beberapa soalan ringkas, kemudian semak laporan anda dalam Bahasa Melayu dan Bahasa Inggeris.",
      "builder.step1": "1. Huraikan isu",
      "builder.categoryLegend": "Kategori (pilihan)",
      "builder.categoryHelp": "Pilih satu jika anda tahu. AI juga akan mencadangkan kategori.",
      "cat.unsure": "Tidak pasti",
      "cat.roads": "Jalan dan lubang",
      "cat.rubbish": "Sampah tidak dikutip",
      "cat.streetlights": "Lampu jalan",
      "cat.drains": "Longkang dan banjir",
      "cat.other": "Isu komuniti lain",
      "builder.descLabel": "Huraikan masalah",
      "builder.descHelp": "Gunakan perkataan anda sendiri. Jangan masukkan nombor IC, nombor telefon atau butiran peribadi sensitif yang lain.",
      "builder.descPlaceholder": "Contoh: Jalan depan rumah ada lubang besar, dah lama, bahaya untuk motosikal.",
      "builder.counter": "{n} / 1500 aksara",
      "builder.locationLabel": "Lokasi (pilihan)",
      "builder.locationHelp": "Nama jalan, taman, mercu tanda atau kawasan.",
      "builder.dateLabel": "Tarikh perasan (pilihan)",
      "builder.generate": "Jana Laporan",
      "builder.analyzing": "Sedang menyemak huraian anda...",
      "builder.writing": "Sedang menulis laporan anda...",
      "builder.ready": "Laporan anda sudah sedia. Kelengkapan: {score}%. Status: {status}.",
      "builder.updated": "Laporan anda telah dikemas kini. Kelengkapan: {score}%. Status: {status}.",
      "builder.needDesc": "Sila huraikan isu tersebut terlebih dahulu.",
      "builder.tooShort": "Sila tambah sedikit lagi butiran (sekurang-kurangnya beberapa perkataan).",
      "builder.tooLong": "Huraian anda melebihi 1500 aksara. Sila pendekkan.",

      "step2.heading": "2. Maklumat yang tiada",
      "step2.categoryTitle": "Kategori dicadangkan",
      "step2.categoryHelp": "Ini cadangan AI. Jika salah, pilih kategori yang betul di bawah.",
      "step2.categoryLegend": "Betulkan kategori",
      "step2.assistantTitle": "Pembantu susulan",
      "step2.assistantIntro": "Jawab satu soalan pada satu masa. Jika anda tidak tahu, pilih Langkau. Jangan meneka.",
      "step2.answerLabel": "Jawapan anda",
      "step2.answer": "Jawab",
      "step2.skip": "Langkau",
      "step2.assistantDone": "Tiada soalan lagi. Pilih Kemas Kini Laporan untuk menambah jawapan anda ke dalam laporan.",
      "step2.allComplete": "Semua butiran utama telah diberikan.",
      "step2.who.ai": "Pembantu",
      "step2.who.you": "Anda",
      "step2.skipped": "(Dilangkau)",
      "examples.title": "Contoh - CommunityVoice AI",
      "examples.heading": "Contoh",
      "how.title": "Cara Ia Berfungsi - CommunityVoice AI",
      "how.heading": "Cara Ia Berfungsi",
      "soon.text": "Halaman ini akan ditambah dalam fasa projek yang seterusnya. Anda sudah boleh menyediakan laporan di Penyedia Laporan.",
      "soon.cta": "Pergi ke Penyedia Laporan",
      "examples.intro": "Cuba salah satu contoh ini. Pilih \"Guna contoh ini\" untuk memuatkannya ke Penyedia Laporan. Anda boleh mengubah teks sebelum menjana laporan.",
      "examples.fictional": "Contoh ini direka untuk demonstrasi sahaja. Nama tempat adalah rekaan.",
      "examples.use": "Guna contoh ini",
      "examples.locationLabel": "Lokasi:",
      "examples.noLocation": "Tidak dinyatakan (pembantu akan bertanya)",
      "ex.rubbish.desc": "Sampah di tong sampah awam tepi Jalan Cempaka tidak dikutip lebih seminggu. Sampah melimpah ke jalan, berbau busuk dan menarik lalat serta tikus.",
      "ex.rubbish.location": "Jalan Cempaka, Taman Seri Murni",
      "ex.roads.desc": "Jalan depan rumah ada lubang besar, dah lama, bahaya untuk motosikal.",
      "ex.roads.location": "",
      "ex.streetlights.desc": "Tiga lampu jalan di Lorong Melati 2 padam sejak dua minggu lalu. Kawasan itu sangat gelap pada waktu malam dan penduduk berasa tidak selamat berjalan kaki di situ.",
      "ex.streetlights.location": "Lorong Melati 2, Taman Seri Murni",
      "builder.exampleLoaded": "Contoh telah dimuatkan. Semak butiran, kemudian pilih Jana Laporan.",
      "step2.checklistSummary": "Tunjukkan senarai semak maklumat yang tiada",
      "step2.checklistHelp": "Anda juga boleh mengisi mana-mana butiran yang tiada di sini.",
      "step2.update": "Kemas Kini Laporan",
      "step2.noAnswers": "Sila jawab sekurang-kurangnya satu soalan sebelum mengemas kini laporan.",
      "importance.high": "Penting",
      "importance.medium": "Membantu",
      "importance.low": "Pilihan",

      "report.heading": "Laporan anda",
      "report.empty": "Laporan anda akan dipaparkan di sini selepas anda menghuraikan isu dan memilih Jana Laporan.",
      "report.completeness": "Kelengkapan",
      "report.progressLabel": "Kelengkapan laporan",
      "report.readiness": "Kesediaan",
      "report.guidance": "Status ini hanyalah panduan. Ia tidak menjamin bahawa pihak berkuasa akan menerima aduan tersebut.",
      "report.clarity": "Kejelasan",
      "report.clarityGood": "Jelas dan lengkap",
      "report.clarityImprove": "Boleh diperbaiki (lihat cadangan di bawah)",
      "report.stillMissing": "Masih tiada",
      "report.nothingMissing": "Tiada butiran utama yang tertinggal.",
      "status.needs_info": "Perlu Maklumat Tambahan",
      "status.almost": "Hampir Sedia",
      "status.ready": "Sedia untuk Disemak",
      "report.tabsLabel": "Bahasa laporan",
      "report.tabMs": "BM",
      "report.tabEn": "EN",
      "report.tabBoth": "Kedua-dua",
      "report.langMs": "Bahasa Melayu",
      "report.langEn": "Bahasa Inggeris",
      "report.placeholderHint": "Teks dalam [kurungan siku] ialah maklumat yang tiada. Gantikannya sebelum anda menggunakan laporan.",
      "report.category": "Kategori dicadangkan",
      "report.channels": "Saluran laporan yang mungkin",
      "report.channelsIntro": "Ini ialah jenis saluran secara umum, bukan hubungan yang disahkan.",
      "report.channelsHow": "Untuk mencari saluran yang betul, semak laman web rasmi pihak berkuasa tempatan anda atau kunjungi pejabatnya, dan tanya jabatan mana yang mengendalikan isu seperti ini. Gunakan hanya butiran hubungan daripada sumber rasmi.",
      "report.emailCopied": "Laporan ini panjang, jadi ia telah disalin. Tampal ke dalam e-mel yang dibuka.",
      "report.emailPaste": "(Tampal laporan anda di sini.)",
      "report.suggestions": "Cadangan penambahbaikan",
      "report.noSuggestions": "Tiada cadangan. Sila tetap semak laporan dengan teliti.",
      "report.actions": "Gunakan laporan anda",
      "report.copy": "Salin Laporan",
      "report.copied": "Laporan telah disalin.",
      "report.copyFailed": "Tidak dapat menyalin secara automatik. Sila pilih teks dan salin.",
      "report.pdf": "Muat Turun PDF",
      "report.pdfHelp": "Muat Turun PDF membuka tetingkap cetak. Pilih \"Save as PDF\" sebagai pencetak.",
      "report.whatsapp": "Kongsi ke WhatsApp",
      "report.email": "E-mel",
      "report.newWindow": "(dibuka dalam tetingkap baharu)",
      "report.notSent": "Tiada apa-apa dihantar kepada mana-mana pihak berkuasa. Anda yang menentukan ke mana laporan dihantar.",
      "print.date": "Tarikh: {date}",

      "err.network": "Kami tidak dapat menghubungi perkhidmatan. Sila semak sambungan internet anda dan cuba lagi.",
      "err.config": "Laman web tidak disediakan dengan betul (konfigurasi tiada). Sila cuba sebentar lagi.",
      "err.busy": "Terlalu banyak permintaan sekarang. Sila tunggu sebentar dan cuba lagi.",
      "err.quota": "Had penggunaan hari ini telah dicapai. Sila cuba lagi esok.",
      "err.forbidden": "Perkhidmatan menolak permintaan. Sila muat semula halaman dan cuba lagi.",
      "err.timeout": "AI mengambil masa terlalu lama. Sila cuba lagi.",
      "err.generic": "Sesuatu telah berlaku. Sila cuba lagi."
    }
  };

  function readSaved() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === "ms" || saved === "en" ? saved : "en";
    } catch (e) {
      return "en";
    }
  }

  var current = readSaved();

  function has(lang, key) {
    return Boolean(DICT[lang]) && Object.prototype.hasOwnProperty.call(DICT[lang], key);
  }

  /** Translate a key into a given language. {name} parts are replaced with values from `vars`.
   *  An empty string is a valid translation (it is not treated as missing). */
  function tIn(lang, key, vars) {
    var text = has(lang, key) ? DICT[lang][key] : has("en", key) ? DICT.en[key] : key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        text = text.split("{" + name + "}").join(String(vars[name]));
      });
    }
    return text;
  }

  /** Translate a key into the current interface language. */
  function t(key, vars) {
    return tIn(current, key, vars);
  }

  /** Fill every element that has data-i18n / data-i18n-placeholder / data-i18n-aria-label. */
  function apply(root) {
    var scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
    });
    scope.querySelectorAll("[data-i18n-aria-label]").forEach(function (el) {
      el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria-label")));
    });
    var titleKey = document.body && document.body.getAttribute("data-title-key");
    if (titleKey) document.title = t(titleKey);
    document.documentElement.lang = current === "ms" ? "ms" : "en";
    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-set-lang") === current ? "true" : "false");
    });
  }

  function setLang(lang) {
    if (lang !== "en" && lang !== "ms") return;
    current = lang;
    try { window.localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* private mode: ignore */ }
    apply();
    document.dispatchEvent(new CustomEvent("cv:langchange", { detail: { lang: lang } }));
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () { setLang(btn.getAttribute("data-set-lang")); });
    });
    apply();
  });

  window.CV = window.CV || {};
  window.CV.t = t;
  window.CV.tIn = tIn;
  window.CV.lang = function () { return current; };
  window.CV.setLang = setLang;
  window.CV.applyI18n = apply;
})();
