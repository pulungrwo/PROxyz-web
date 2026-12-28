(() => {
  "use strict";

  const ADMIN_BUILD = "1.5.66";
  const config = window.PROXYZ_ADMIN_CONFIG || {};

  async function checkAdminBuild() {
    try {
      const response = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) return;
      const info = await response.json();
      const latest = String(info?.version || "").trim();
      if (!latest || latest === ADMIN_BUILD) return;
      const next = new URL(window.location.href);
      const normalizedLatest = latest.replace(/[^0-9A-Za-z._-]/g, "");
      // Jangan reload tanpa akhir bila CDN/browser masih menyajikan JS lama.
      // Jika URL sudah meminta build terbaru, cukup hentikan refresh loop.
      if (next.searchParams.get("v") === normalizedLatest) {
        console.warn(`[Admin Web] Build JS ${ADMIN_BUILD} berbeda dari ${latest}, reload paksa dihentikan agar tidak terjadi loop.`);
        return;
      }
      next.searchParams.set("v", normalizedLatest);
      window.location.replace(next.toString());
    } catch (_) {}
  }

  const API = String(config.apiBase || "").replace(/\/$/, "");
  const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
  const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
  const wholeNumber = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
  const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  const dateTimeFmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const $ = id => document.getElementById(id);
  const OTP_STORAGE_KEY = "proxyz_admin_otp_challenge";
  const deepLinkParams = new URLSearchParams(window.location.search);
  const adminDeepLink = {
    view: deepLinkParams.get("view") || "",
    gallery: String(deepLinkParams.get("gallery") || "").trim().toLowerCase(),
    videoJob: String(deepLinkParams.get("videoJob") || "").trim()
  };

  const ADMIN_APP_KEYS = ["kas", "bertunas", "galeri", "risma", "ternak", "kompetisi", "creator", "users"];
  let me = null;
  let offlineWorkspaceMode = false;
  let offlineProfileSavedAt = "";
  let offlineSnapshotFallbacks = new Map();
  let sessionViewInitialized = false;
  let adminSettingsDraftOrder = [];
  let kasSettingsGroups = [];
  let kasReportGroups = [];
  let challengeId = "";
  let challengeExpiresAt = 0;
  let activeView = ["kas", "bertunas", "galeri", "risma", "ternak", "kompetisi", "creator", "users"].includes(adminDeepLink.view) ? adminDeepLink.view : "";
  let deepLinkHandled = false;

  // Kas
  let activeKas = "";
  let activeKasDetail = null;
  let kasRows = [];
  let kasTotal = 0;
  const kasPage = 50;
  let activeEvidenceTx = null;
  let evidenceRows = [];
  let activeKasTab = "transaksi";
  let kasSchedules = [];
  let kasAutomationSettings = null;
  let kasReportData = null;
  let kasCategoryEditing = null;
  let kasScheduleEditing = null;
  let kasManagerData = null;
  let kasEditingTimestamp = 0;
  let kasPendingScrollY = null;
  let kasPendingFocusRef = "";

  // Bertunas
  let activeBertunas = "";
  let btDetail = null;
  let btTransactions = [];
  let btActivities = [];
  let btSchedules = [];
  let btFormState = null;
  let btCropScope = "__all__";
  let btReportData = null;
  let btReportMessage = "";
  let btTunasData = null;
  let btBudgets = [];
  let btManageState = null;
  let activeBtTab = "aktivitas";
  let sessionRecoveryMode = false;

  // Galeri
  let activeGallery = "";

  // Pengguna (khusus Owner)
  let usersDirectory = [];
  let galleryDetail = null;
  let galleryPhotos = [];
  let galleryPhotoTotal = 0;
  const galleryPage = 48;
  let galleryVideoJobs = [];
  let activeGalleryVideoJob = null;
  let galleryVideoSelected = new Set();
  let galleryVideoObjectUrls = [];
  let galleryVideoPollTimer = null;
  let galleryVideoImageLoadToken = 0;
  let galleryVideoUploadBusy = false;
  let galleryVideoProcessingJobId = "";
  let galleryVideoReviewBusy = false;
  let galleryBulkMode = false;
  let galleryBulkSelected = new Set();

  // RISMA
  let rismaDetail = null;
  let rismaGroupCatalog = [];
  let rismaGroupCatalogState = { loading:false, warning:"", live:false };
  let rismaGroupCatalogRequest = 0;
  let activeRismaTab = "rank";
  let rismaCouponType = "ngaji";
  let rismaWeekDraft = [];
  let rismaWeekEditIndex = -1;
  let rismaWeekNewParticipantMode = true;
  let rismaCouponDraft = [];
  let rismaCouponEditIndex = -1;
  let rismaCouponNewParticipantMode = false;
  let rismaTadarusData = null;
  let rismaTadarusDraft = [];
  let rismaTadarusEditIndex = -1;
  let rismaTadarusNewParticipantMode = false;
  let rismaTadarusEditingDate = "";
  let rismaPublicationPreviewKind = "";
  let rismaInvitationLetterNumber = "";
  let rismaInvitationDraftKey = "";
  let rismaShareDraft = null;
  let rismaLogs = [];
  let rismaArchives = [];
  let rismaLogSourceFilter = "all";
  let rismaPendingPublishWeek = 0;

  // Kompetisi
  let activeCompetition = "";
  let competitionDetail = null;
  let competitionRows = [];
  let activeCompetitionTab = "peserta";

  // Creator
  let creatorData = null;
  let creatorTab = "konten";

  // Ternak
  let activeTernak = "";
  let ternakDetail = null;
  let ternakList = [];
  let ternakJenis = [];
  let activeTernakTab = "populasi";
  let ternakSearch = "";

  function setStatus(el, message = "", type = "") {
    if (!el) return;
    el.textContent = message;
    el.className = `status ${type}`.trim();
  }

  const ADMIN_SPLASH_STARTED_AT = Date.now();
  function setAdminSplashStatus(message) {
    const status = $("admin-loading-status");
    if (status && message) status.textContent = message;
  }
  async function finishAdminSplash() {
    const splash = $("admin-loading");
    if (!splash || splash.hidden) return;
    if (window.__PROXYZ_ADMIN_SPLASH_FALLBACK) clearTimeout(window.__PROXYZ_ADMIN_SPLASH_FALLBACK);
    const remaining = Math.max(0, 520 - (Date.now() - ADMIN_SPLASH_STARTED_AT));
    if (remaining) await new Promise(resolve => setTimeout(resolve, remaining));
    setAdminSplashStatus("Ruang kerja siap");
    splash.classList.add("is-leaving");
    await new Promise(resolve => setTimeout(resolve, 360));
    splash.hidden = true;
  }
  async function inspectAdminSessionCookie() {
    try { return await api("/api/auth/session-diagnostics", { timeoutMs: 8000 }); }
    catch (_) { return null; }
  }

  function authHeaders(headers = {}) {
    // Sesi Admin memakai cookie HttpOnly dari api.pulungriswanto.my.id.
    // Token tidak disimpan di localStorage agar tidak dapat dicuri oleh script halaman.
    return { ...headers };
  }

  function isOfflineSnapshotPath(path) {
    const value = String(path || "");
    return value === "/api/me" || /^\/api\/kas\/[a-z0-9_-]+(?:\/|\?|$)/i.test(value) || /^\/api\/risma(?:\/|\?|$)/i.test(value);
  }

  async function readOfflineSnapshot(path) {
    const store = window.PROXYZOfflineStore;
    const userId = String(me?.userId || "");
    if (!store || !userId) return null;
    const saved = await store.getSnapshot(userId, path).catch(() => null);
    if (!saved) return null;
    offlineSnapshotFallbacks.set(path, saved.savedAt || "");
    renderOfflineWorkspaceStatus().catch(() => {});
    return { ...saved.data, __offlineSnapshot: true, __offlineSavedAt: saved.savedAt || "" };
  }

  async function api(path, options = {}) {
    if (!API) throw new Error("Alamat API Admin belum dikonfigurasi.");
    const { timeoutMs = 0, ...requestOptions } = options;
    const method = String(requestOptions.method || "GET").toUpperCase();
    const canUseSnapshot = method === "GET" && isOfflineSnapshotPath(path);
    if (!navigator.onLine && canUseSnapshot && path !== "/api/me") {
      const cached = await readOfflineSnapshot(path);
      if (cached) return cached;
      const error = new Error("Data ini belum pernah disiapkan untuk offline. Sambungkan internet lalu tekan Siapkan data.");
      error.code = "ADMIN_OFFLINE_SNAPSHOT_MISSING";
      throw error;
    }
    if (!navigator.onLine && method !== "GET") {
      const error = new Error("Perubahan belum dikirim. Fitur penyimpanan offline sedang disiapkan; sambungkan internet sebelum menyimpan agar tidak ada catatan yang hilang.");
      error.code = "ADMIN_OFFLINE_WRITE_BLOCKED";
      throw error;
    }
    const headers = authHeaders({ "Content-Type": "application/json", ...(requestOptions.headers || {}) });
    const controller = Number(timeoutMs) > 0 ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), Number(timeoutMs)) : null;
    let response;
    try {
      response = await fetch(`${API}${path}`, {
        ...requestOptions,
        ...(controller && !requestOptions.signal ? { signal: controller.signal } : {}),
        headers,
        credentials: "include",
        cache: "no-store"
      });
    } catch (cause) {
      if (canUseSnapshot && path !== "/api/me") {
        const cached = await readOfflineSnapshot(path);
        if (cached) return cached;
      }
      const error = new Error(cause?.name === "AbortError"
        ? "Pemeriksaan sesi melewati batas waktu. Periksa koneksi API dan coba sambungkan ulang."
        : "API PROxyz belum dapat dihubungi. Pastikan bot dan tunnel aktif.");
      error.code = cause?.name === "AbortError" ? "ADMIN_API_TIMEOUT" : "ADMIN_API_UNREACHABLE";
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (canUseSnapshot && path !== "/api/me" && [502, 503, 504].includes(response.status)) {
        const cached = await readOfflineSnapshot(path);
        if (cached) return cached;
      }
      if (response.status === 401 && !path.includes("/auth/")) clearSession();
      const error = new Error(data.error || `Permintaan gagal (${response.status}).`);
      error.status = response.status;
      error.code = data.code || "";
      throw error;
    }
    if (canUseSnapshot && window.PROXYZOfflineStore) {
      const userId = path === "/api/me" ? String(data.user?.userId || "") : String(me?.userId || "");
      if (path === "/api/me" && data.user?.userId) await window.PROXYZOfflineStore.saveProfile(data.user).catch(() => false);
      else if (userId) await window.PROXYZOfflineStore.saveSnapshot(userId, path, data).catch(() => false);
    }
    return data;
  }

  async function apiRaw(path, options = {}) {
    if (!API) throw new Error("Alamat API Admin belum dikonfigurasi.");
    if (!navigator.onLine) throw new Error("Fitur dokumen/unggah ini memerlukan koneksi server. Data belum dikirim.");
    const headers = authHeaders(options.headers || {});
    let response;
    try {
      response = await fetch(`${API}${path}`, { ...options, headers, credentials: "include", cache: "no-store" });
    } catch (_) {
      throw new Error("API PROxyz belum dapat dihubungi. Pastikan bot dan tunnel aktif.");
    }
    if (!response.ok) {
      let message = `Permintaan gagal (${response.status}).`;
      try { message = (await response.json()).error || message; } catch (_) {}
      if (response.status === 401 && !path.includes("/auth/")) clearSession();
      throw new Error(message);
    }
    return response;
  }

  function formatBytes(value) {
    const bytes = Number(value || 0);
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  function clearSession() {
    stopGalleryVideoPolling();
    deepLinkHandled = false;
    clearGalleryVideoObjectUrls();
    me = null;
    sessionViewInitialized = false;
    $("app-view").hidden = true;
    $("login-view").hidden = false;
  }

  function todayJakarta() {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  }

  function dateToTimestamp(value) {
    return new Date(`${value}T12:00:00+07:00`).getTime();
  }

  function timestampToDate(value) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(Number(value) || Date.now()));
    const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  }

  // WEB KAS UX V105
  function jakartaDateTimeParts(value = Date.now()) {
    const date = new Date(Number(value) || Date.now());
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(date);
    const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return { year: map.year, month: map.month, day: map.day, hour: map.hour, minute: map.minute, second: map.second, date: `${map.year}-${map.month}-${map.day}`, time: `${map.hour}:${map.minute}:${map.second}` };
  }
  function combineJakartaDateTime(dateValue, timeValue = "12:00:00") {
    const [year, month, day] = String(dateValue || todayJakarta()).split("-").map(part => Number(part) || 0);
    const [hour, minute, second] = String(timeValue || "12:00:00").split(":").map(part => Number(part) || 0);
    if (!year || !month || !day) return Date.now();
    return Date.UTC(year, month - 1, day, hour - 7, minute, second);
  }
  function transactionTimestampFromForm(dateValue, originalTimestamp = 0) {
    if (originalTimestamp) return combineJakartaDateTime(dateValue, jakartaDateTimeParts(originalTimestamp).time);
    return combineJakartaDateTime(dateValue, jakartaDateTimeParts(Date.now()).time);
  }
  function escapeSelectorValue(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(String(value || ""));
    return String(value || "").replace(/["\\]/g, "\\$&");
  }
  function restoreKasTransactionViewport() {
    const focusRef = kasPendingFocusRef;
    const restoreY = kasPendingScrollY;
    kasPendingFocusRef = "";
    kasPendingScrollY = null;
    requestAnimationFrame(() => {
      let target = null;
      if (focusRef) target = document.querySelector(`#tx-list [data-tx-ref="${escapeSelectorValue(focusRef)}"]`);
      if (target) {
        target.classList.add("tx-card-flash");
        target.scrollIntoView({ block: "center", behavior: "auto" });
        window.setTimeout(() => target.classList.remove("tx-card-flash"), 1800);
        return;
      }
      if (typeof restoreY === "number") window.scrollTo({ top: restoreY, behavior: "auto" });
    });
  }

  function nominalDigits(value) {
    return String(value ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  }

  function formatNominalText(value) {
    const digits = nominalDigits(value);
    if (!digits) return "";
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function parseNominalText(value) {
    const digits = nominalDigits(value);
    if (!digits) return 0;
    const amount = Number(digits);
    return Number.isSafeInteger(amount) ? amount : 0;
  }

  function formatNominalInput(el) {
    if (el) el.value = formatNominalText(el.value);
  }

  function parseTags(value) {
    return [...new Set(String(value || "").split(/\s+/).map(x => x.replace(/^#/, "").trim().toLowerCase()).filter(Boolean))];
  }

  function escapeText(value) {
    return String(value ?? "");
  }

  function emptyBox(text) {
    const div = document.createElement("div");
    div.className = "empty";
    div.textContent = text;
    return div;
  }

  const ADMIN_BUTTON_ICONS = [
    [/^\+?\s*Bukti\b/i, "fa-paperclip"], [/^Edit$/i, "fa-pen"], [/^Ubah$/i, "fa-pen"], [/^Beri nama$/i, "fa-user-pen"], [/^Nama$/i, "fa-user-pen"],
    [/^Hapus(?:\s|$)/i, "fa-trash-can"], [/^Bayar$/i, "fa-circle-check"], [/^Selesai$/i, "fa-circle-check"], [/^Lewati$/i, "fa-forward-step"],
    [/^Aktifkan$/i, "fa-toggle-on"], [/^Nonaktifkan$/i, "fa-toggle-off"], [/^Jual$/i, "fa-money-bill-transfer"], [/^Status$/i, "fa-pen-to-square"],
    [/^Pilih(?:\s|$)/i, "fa-check-double"], [/^Kosongkan/i, "fa-eraser"], [/^Ganti nama$/i, "fa-pen"], [/^Proses ulang$/i, "fa-rotate-right"],
    [/^Cek status$/i, "fa-rotate"], [/^Lihat(?:\s|$)/i, "fa-eye"], [/^Pulihkan$/i, "fa-rotate-left"], [/^Kirim(?:\s|$)/i, "fa-paper-plane"],
    [/^PDF$/i, "fa-file-pdf"], [/^↑$/, "fa-arrow-up"], [/^↓$/, "fa-arrow-down"]
  ];

  function decorateButtonIcon(el, text) {
    const label = String(text || "").trim();
    const match = ADMIN_BUTTON_ICONS.find(([pattern]) => pattern.test(label));
    if (!match) return el;
    const icon = match[1];
    el.classList.add("has-fa");
    el.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span>${escapeText(label)}</span>`;
    return el;
  }

  function button(text, className, onClick) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = className;
    el.textContent = text;
    decorateButtonIcon(el, text);
    el.addEventListener("click", onClick);
    return el;
  }

  function rismaIconButton(text, icon, className, onClick) {
    const el = button(text, className, onClick);
    el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${text}</span>`;
    return el;
  }

  const STATIC_ADMIN_ICONS = new Map([
    ["refresh","fa-rotate"],["load-more","fa-angles-down"],["kas-report-load","fa-chart-pie"],["kas-schedule-add","fa-calendar-plus"],
    ["kas-category-add","fa-tags"],["kas-manager-add","fa-user-plus"],["kas-viewer-add","fa-user-plus"],["kas-web-access-save","fa-floppy-disk"],
    ["bt-refresh","fa-rotate"],["rename-gallery","fa-pen"],["gallery-access","fa-lock"],["refresh-gallery","fa-rotate"],["add-gallery-admin","fa-user-plus"],
    ["gallery-upload-open","fa-image"],["gallery-bulk-toggle","fa-check-double"],["gallery-bulk-select-loaded","fa-check-double"],["gallery-bulk-clear","fa-eraser"],
    ["gallery-bulk-edit","fa-layer-group"],["gallery-load-more","fa-angles-down"],["gallery-video-submit","fa-cloud-arrow-up"],["gallery-video-refresh","fa-rotate"],
    ["gallery-video-close-review","fa-xmark"],["gallery-video-select-all","fa-check-double"],["gallery-video-clear-all","fa-eraser"],["gallery-video-publish","fa-floppy-disk"],
    ["ternak-refresh","fa-rotate"],["ternak-repro-add","fa-plus"],["ternak-manager-add","fa-user-plus"],["users-refresh","fa-rotate"],
    ["risma-week-new-toggle","fa-user-plus"],["risma-week-publish-skip","fa-xmark"]
  ]);

  function hydrateAdminIcons() {
    document.querySelectorAll(".icon-button").forEach(el => {
      if (el.querySelector("i")) return;
      el.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
      el.setAttribute("aria-label", el.getAttribute("aria-label") || "Tutup");
    });
    for (const [id, icon] of STATIC_ADMIN_ICONS.entries()) {
      const el = $(id);
      if (!el || el.querySelector("i")) continue;
      const label = String(el.textContent || "").trim();
      el.classList.add("has-fa");
      el.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span>${escapeText(label)}</span>`;
    }
    document.querySelectorAll('button[type="submit"].primary:not(.risma-mini-action)').forEach(el => {
      if (el.querySelector("i")) return;
      const label = String(el.textContent || "").trim();
      if (!label) return;
      el.classList.add("has-fa");
      el.innerHTML = `<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>${escapeText(label)}</span>`;
    });
  }

  function clearOtpChallenge() {
    challengeId = "";
    challengeExpiresAt = 0;
    try { sessionStorage.removeItem(OTP_STORAGE_KEY); } catch (_) {}
    $("otp-form").hidden = true;
    $("phone-form").hidden = false;
    if ($("whatsapp-login-panel")) $("whatsapp-login-panel").hidden = true;
  }

  function saveOtpChallenge(phone) {
    try {
      sessionStorage.setItem(OTP_STORAGE_KEY, JSON.stringify({ challengeId, expiresAt: challengeExpiresAt, phone: String(phone || "") }));
    } catch (_) {}
  }

  function restoreOtpChallenge() {
    // OTP outbound lama tidak dipakai lagi karena WhatsApp dapat menolak
    // chat pribadi baru (ACK 463). Login sekarang dimulai pengguna lewat WA.
    try { sessionStorage.removeItem(OTP_STORAGE_KEY); } catch (_) {}
    challengeId = "";
    challengeExpiresAt = 0;
    $("phone-form").hidden = false;
    $("otp-form").hidden = true;
    if ($("whatsapp-login-panel")) $("whatsapp-login-panel").hidden = true;
    return false;
  }

  async function consumeWhatsAppLoginLink() {
    const token = String(deepLinkParams.get("wa_login") || "").trim();
    if (!token) return false;

    const incomingExpiresAt = Number(deepLinkParams.get("expires") || 0);
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("wa_login");
    cleanUrl.searchParams.delete("expires");
    window.history.replaceState({}, "", cleanUrl.toString());

    if (!/^[a-f0-9]{64}$/i.test(token) || !Number.isFinite(incomingExpiresAt) || incomingExpiresAt <= Date.now()) {
      setStatus($("auth-status"), "Link login sudah tidak valid atau kedaluwarsa. Ketik login lagi di WhatsApp.", "error");
      return true;
    }

    setStatus($("auth-status"), "Membuka sesi Admin PROxyz…");
    try {
      const result = await api("/api/auth/whatsapp-link", { method: "POST", body: JSON.stringify({ token }), timeoutMs: 12000 });
      clearOtpChallenge();
      setStatus($("auth-status"), "Login berhasil. Membuka Admin PROxyz…", "success");
    } catch (error) {
      setStatus($("auth-status"), error.message || "Link login tidak dapat digunakan.", "error");
    }
    return true;
  }

  function restoreWhatsAppLoginLink() {
    const incomingChallenge = String(deepLinkParams.get("login") || "").trim();
    if (!incomingChallenge) return false;

    const incomingExpiresAt = Number(deepLinkParams.get("expires") || 0);
    const validChallenge = /^[a-f0-9]{36}$/i.test(incomingChallenge);
    const validExpiry = Number.isFinite(incomingExpiresAt) && incomingExpiresAt > Date.now();

    // Challenge dari URL langsung dipindahkan ke sessionStorage lalu dibuang
    // dari address bar agar tidak ikut tersalin/terkirim sebagai referrer.
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("login");
    cleanUrl.searchParams.delete("expires");
    window.history.replaceState({}, "", cleanUrl.toString());

    if (!validChallenge || !validExpiry) {
      setStatus($("auth-status"), "Link login sudah tidak valid atau kedaluwarsa. Ketik login lagi di WhatsApp.", "error");
      return false;
    }

    challengeId = incomingChallenge;
    challengeExpiresAt = incomingExpiresAt;
    saveOtpChallenge("");
    $("phone-form").hidden = true;
    $("otp-form").hidden = false;
    $("otp").value = "";
    setStatus($("auth-status"), "Masukkan kode OTP yang dikirim bot PROxyz ke WhatsApp kamu.", "success");
    setTimeout(() => $("otp")?.focus(), 80);
    return true;
  }

  function setAdminAuthMode(mode) {
    const panel = document.querySelector(".auth-panel");
    const phoneForm = $("phone-form");
    const otpForm = $("otp-form");
    const waAlternative = document.querySelector(".auth-wa-alternative");
    const retryButton = $("auth-retry");
    const reconnecting = mode === "reconnecting";
    const denied = mode === "denied";
    panel?.classList.toggle("is-reconnecting", reconnecting || denied);
    if (phoneForm) phoneForm.hidden = reconnecting || denied;
    if (otpForm) otpForm.hidden = reconnecting || denied;
    if (waAlternative) waAlternative.hidden = reconnecting || denied;
    if (retryButton) retryButton.hidden = mode === "login";
    if (retryButton) retryButton.innerHTML = reconnecting
      ? '<i class="fa-solid fa-rotate-right"></i><span>Sambungkan ulang</span>'
      : '<i class="fa-solid fa-rotate-right"></i><span>Coba lagi</span>';
  }

  async function bootstrapSession() {
    const retryButton = $("auth-retry");
    if (retryButton) retryButton.disabled = true;
    try {
      setAdminSplashStatus("Memverifikasi sesi dan hak akses...");
      const data = await api("/api/me", { timeoutMs: 12000 });
      me = data.user;
      offlineWorkspaceMode = false;
      offlineProfileSavedAt = "";
      sessionRecoveryMode = false;
      setAdminAuthMode("login");
      if (retryButton) retryButton.hidden = true;
      setStatus($("auth-status"));
      renderMe();
      return true;
    } catch (error) {
      const status = Number(error?.status || 0);
      if (status === 401) {
        const diagnostic = await inspectAdminSessionCookie();
        sessionRecoveryMode = false;
        clearSession();
        setAdminAuthMode("login");
        if (retryButton) retryButton.hidden = true;
        let message = "Server menolak sesi Admin (401).";
        if (!diagnostic) {
          message += " Pemeriksaan cookie tidak dapat dijangkau; periksa API, tunnel, dan CORS.";
        } else if (!diagnostic.originAllowed && diagnostic.originAllowed !== null) {
          message += " Origin halaman Web tidak diizinkan oleh API. Periksa PROXYZ_ADMIN_ALLOWED_ORIGINS.";
        } else if (!diagnostic.cookiePresent) {
          message += " Browser tidak mengirim cookie sesi. Data sesi server tidak dihapus; periksa cookie untuk api.pulungriswanto.my.id.";
        } else if (diagnostic.tokenMatchesSession) {
          message += " Cookie diterima dan cocok dengan sesi server, tetapi endpoint profil menolak permintaan. Periksa log Admin API dan hak akses.";
        } else {
          message += ` Browser mengirim ${Number(diagnostic.cookieValueCount || 0)} cookie sesi, tetapi tidak ada yang cocok dengan sesi server. Sesi server tetap dipertahankan untuk pemeriksaan.`;
        }
        setStatus($("auth-status"), message, "error");
      } else if (status === 403) {
        // Cookie/sesi dikenali tetapi hak akses Admin Web tidak tersedia.
        sessionRecoveryMode = false;
        if (!me) {
          $("login-view").hidden = false;
          $("app-view").hidden = true;
        }
        setAdminAuthMode("denied");
        if (retryButton) retryButton.hidden = false;
        setStatus($("auth-status"), "Sesi dikenali, tetapi nomor WhatsApp ini belum memiliki hak akses Admin Web. Hubungi Owner.", "error");
      } else {
        // Jika API benar-benar tidak terjangkau, buka ruang baca dari profil terakhir.
        // Status ini read-only; profil cache tidak pernah dianggap sebagai sesi server aktif.
        const cachedProfile = await window.PROXYZOfflineStore?.getProfile().catch(() => null);
        const cachedAge = cachedProfile?.savedAt ? Date.now() - Date.parse(cachedProfile.savedAt) : Infinity;
        const temporaryServiceFailure = [408, 502, 503, 504].includes(Number(error?.status || 0));
        if (cachedProfile?.profile?.userId && Number.isFinite(cachedAge) && cachedAge <= 30 * 24 * 60 * 60 * 1000 && (error.code === "ADMIN_API_UNREACHABLE" || !navigator.onLine || temporaryServiceFailure)) {
          me = cachedProfile.profile;
          offlineWorkspaceMode = true;
          offlineProfileSavedAt = cachedProfile.savedAt;
          sessionRecoveryMode = false;
          setAdminAuthMode("login");
          if (retryButton) retryButton.hidden = true;
          renderMe();
          setOfflineWorkspaceMode(true);
          setStatus($("auth-status"), "Mode offline: menampilkan data terakhir yang disiapkan pada perangkat ini. Perubahan belum dapat disimpan ke server.", "error");
          return true;
        }
        offlineWorkspaceMode = false;
        // Saat browser dimuat ulang, variabel me memang kembali kosong. Karena itu,
        // jangan tampilkan formulir OTP hanya karena API belum terjangkau. Cookie
        // HttpOnly tetap dibiarkan browser; tunggu API pulih lalu verifikasi lagi.
        sessionRecoveryMode = true;
        $("login-view").hidden = false;
        $("app-view").hidden = true;
        setAdminAuthMode("reconnecting");
        if (retryButton) retryButton.hidden = false;
        setStatus($("auth-status"), "Menghubungkan kembali sesi Admin… API belum terjangkau atau pemeriksaan melewati batas waktu. Ini belum berarti Anda logout. Jangan minta OTP dulu; tekan Sambungkan ulang setelah koneksi pulih.", "error");
      }
      return false;
    } finally {
      if (retryButton) retryButton.disabled = false;
    }
  }

  function setOfflineWorkspaceMode(enabled) {
    const panel = $("offline-workspace-panel");
    const button = $("offline-prepare-button");
    if (panel) panel.classList.toggle("is-offline", Boolean(enabled));
    if (button) button.disabled = Boolean(enabled) || !navigator.onLine;
    renderOfflineWorkspaceStatus().catch(() => {});
  }

  function offlineFormatStamp(value) {
    const stamp = Date.parse(value || "");
    return Number.isFinite(stamp) ? new Date(stamp).toLocaleString("id-ID") : "belum tersedia";
  }

  async function renderOfflineWorkspaceStatus() {
    const status = $("offline-workspace-status");
    const label = $("offline-workspace-label");
    const detail = $("offline-workspace-detail");
    const panel = $("offline-workspace-panel");
    const userId = String(me?.userId || "");
    if (!status || !detail || !label || !panel || !userId || !window.PROXYZOfflineStore) return;
    const snapshots = await window.PROXYZOfflineStore.listSnapshots(userId).catch(() => []);
    const kasCount = snapshots.filter(row => row.path.startsWith("/api/kas/")).length;
    const rismaCount = snapshots.filter(row => row.path.startsWith("/api/risma")).length;
    const stamps = snapshots.map(row => Date.parse(row.savedAt || "")).filter(Number.isFinite);
    const latest = stamps.length ? new Date(Math.max(...stamps)).toLocaleString("id-ID") : "belum tersedia";
    const offline = offlineWorkspaceMode || !navigator.onLine;
    panel.classList.toggle("is-offline", offline);
    label.textContent = offline ? (offlineWorkspaceMode ? "OFFLINE · BACA DATA" : "OFFLINE") : "ONLINE";
    if (offlineWorkspaceMode) {
      status.textContent = `Snapshot terakhir ${offlineFormatStamp(offlineProfileSavedAt)}.`;
      detail.textContent = `Mode baca aktif · ${kasCount} snapshot Kas · ${rismaCount} snapshot RISMA. Data berasal dari salinan lokal terakhir, bukan data server langsung.`;
    } else if (!navigator.onLine) {
      status.textContent = `${kasCount + rismaCount} bagian data tersedia di perangkat.`;
      detail.textContent = `Koneksi internet terputus. Tersedia ${kasCount} snapshot Kas dan ${rismaCount} snapshot RISMA · terakhir diperbarui ${latest}. Perubahan belum dapat disimpan.`;
    } else {
      status.textContent = snapshots.length ? `${kasCount} Kas · ${rismaCount} RISMA tersimpan offline.` : "Terhubung · data offline belum disiapkan.";
      detail.textContent = snapshots.length
        ? `Data cadangan tersimpan per akun: ${snapshots.length} bagian · terakhir ${latest}. Snapshot dapat tidak lagi mutakhir; perbarui sebelum mengambil keputusan.`
        : "Belum ada cadangan data. Tekan Siapkan / perbarui data ketika koneksi internet stabil.";
    }
    detail.hidden = false;
    const prepareButton = $("offline-prepare-button");
    if (prepareButton) prepareButton.disabled = offlineWorkspaceMode || !navigator.onLine;
    const clearButton = $("offline-clear-button");
    if (clearButton) clearButton.disabled = !snapshots.length;
  }

  async function prepareOfflineWorkspace() {
    const button = $("offline-prepare-button");
    const status = $("offline-workspace-status");
    if (!navigator.onLine || offlineWorkspaceMode || !me?.userId) {
      if (status) status.textContent = "Persiapan data memerlukan sesi Admin yang sudah diverifikasi dan koneksi internet.";
      return;
    }
    if (!window.PROXYZOfflineStore) {
      if (status) status.textContent = "Modul penyimpanan offline belum tersedia. Muat ulang halaman.";
      return;
    }
    if (button) { button.disabled = true; button.textContent = "Menyiapkan…"; }
    let saved = 0;
    let skipped = 0;
    const capture = async path => {
      try {
        await api(path);
        const stored = await window.PROXYZOfflineStore.getSnapshot(me.userId, path).catch(() => null);
        if (!stored) {
          skipped += 1;
          console.warn(`[PROxyz Offline] Snapshot tidak tersimpan ${path}: penyimpanan lokal menolak data atau batas ukuran terlampaui.`);
          return;
        }
        saved += 1;
        if (status) status.textContent = `Menyimpan data offline… ${saved} bagian berhasil.`;
      } catch (error) {
        skipped += 1;
        console.warn(`[PROxyz Offline] Snapshot dilewati ${path}: ${error.message}`);
      }
    };
    try {
      await api("/api/me", { timeoutMs: 12000 });
      for (const kas of (me.kas || [])) {
        const base = `/api/kas/${encodeURIComponent(kas.id)}`;
        await capture(base);
        // Cache the most recent 500 transactions in normal pages of 50.
        for (let offset = 0; offset < 500; offset += 50) {
          await capture(`${base}/transaksi?limit=50&offset=${offset}&search=`);
        }
        await capture(`${base}/jadwal`);
        await capture(`${base}/jadwal-settings`);
        await capture(`${base}/kategori`);
        await capture(`${base}/pengelola`);
        // Monthly reports for the last 12 months, plus the current calendar year.
        const now = new Date();
        for (let delta = 0; delta < 12; delta += 1) {
          const monthDate = new Date(now.getFullYear(), now.getMonth() - delta, 1);
          const start = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}-01`;
          const endDate = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
          const end = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, "0")}-${String(endDate.getDate()).padStart(2, "0")}`;
          await capture(`${base}/laporan?mulai=${dateToTimestamp(start)}&selesai=${dateToTimestamp(end)}`);
        }
        const yearStart = `${now.getFullYear()}-01-01`;
        const yearEnd = `${now.getFullYear()}-12-31`;
        await capture(`${base}/laporan?mulai=${dateToTimestamp(yearStart)}&selesai=${dateToTimestamp(yearEnd)}`);
      }
      if ((me.risma || []).length || me.isOwner) {
        await capture("/api/risma");
        await capture("/api/risma/tadarus");
        await capture("/api/risma/publications?limit=30");
        if (me.isOwner) {
          await capture("/api/risma/logs?limit=120");
          await capture("/api/risma/admin");
          const main = await window.PROXYZOfflineStore.getSnapshot(me.userId, "/api/risma").catch(() => null);
          for (const period of (main?.data?.risma?.periods || []).slice(0, 8)) {
            if (period?.id && !period.isSimulation) await capture(`/api/risma/periods/${encodeURIComponent(period.id)}/summary`);
          }
        }
      }
      await window.PROXYZOfflineStore.saveMeta(me.userId, "prepared", { saved, skipped, build: ADMIN_BUILD });
      if (status) status.textContent = `Persiapan selesai: ${saved} snapshot disimpan${skipped ? `, ${skipped} bagian tidak tersedia karena hak akses atau gangguan layanan` : ""}.`;
      await renderOfflineWorkspaceStatus();
    } catch (error) {
      if (status) status.textContent = `Persiapan offline terhenti: ${error.message}. Data yang sudah berhasil disimpan tetap tersedia.`;
    } finally {
      if (button) { button.disabled = !navigator.onLine || offlineWorkspaceMode; button.textContent = "Perbarui data offline"; }
    }
  }

  $("offline-prepare-button")?.addEventListener("click", prepareOfflineWorkspace);
  $("offline-clear-button")?.addEventListener("click", async () => {
    if (!window.PROXYZOfflineStore) return;
    if (!confirm("Hapus seluruh profil dan salinan data offline semua akun PROxyz dari perangkat ini? Data server tidak akan dihapus. Anda perlu terhubung internet untuk memuat data kembali.")) return;
    const button = $("offline-clear-button");
    if (button) { button.disabled = true; button.textContent = "Menghapus…"; }
    try {
      await window.PROXYZOfflineStore.clearAll();
      window.location.reload();
    } catch (error) {
      if (button) { button.disabled = false; button.textContent = "Hapus data offline"; }
      setStatus($("auth-status"), `Data offline gagal dihapus: ${error.message}`, "error");
    }
  });
  window.addEventListener("online", () => {
    renderOfflineWorkspaceStatus().catch(() => {});
    if (offlineWorkspaceMode) bootstrapSession().catch(() => {});
  });
  window.addEventListener("offline", () => {
    renderOfflineWorkspaceStatus().catch(() => {});
    setOfflineWorkspaceMode(offlineWorkspaceMode);
  });

  function appAvailability() {
    return {
      kas: (me?.kas || []).length > 0,
      bertunas: (me?.bertunas || []).length > 0,
      galeri: (me?.galeri || []).length > 0,
      risma: (me?.risma || []).length > 0 || Boolean(me?.isOwner),
      ternak: (me?.ternak || []).length > 0 || Boolean(me?.isOwner),
      kompetisi: (me?.kompetisi || []).length > 0 || Boolean(me?.isOwner),
      creator: Boolean(me?.isOwner),
      users: Boolean(me?.isOwner)
    };
  }

  function normalizedAdminAppOrder(availability = appAvailability()) {
    const saved = Array.isArray(me?.adminWebPreferences?.appOrder) ? me.adminWebPreferences.appOrder : [];
    const source = [...saved, ...ADMIN_APP_KEYS];
    const seen = new Set();
    return source.filter(key => {
      if (!availability[key] || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function applyAdminAppOrder(order = normalizedAdminAppOrder()) {
    const menu = $("app-switcher-menu");
    if (!menu) return;
    const clean = [...new Set(order)].filter(key => ADMIN_APP_KEYS.includes(key));
    for (const key of clean) {
      const tab = $("tab-" + key);
      if (tab) menu.appendChild(tab);
    }
    for (const key of ADMIN_APP_KEYS) {
      const tab = $("tab-" + key);
      if (tab && !clean.includes(key)) menu.appendChild(tab);
    }
  }

  function adminAppMeta(key) {
    const tab = $("tab-" + key);
    return {
      key,
      label: tab?.querySelector(".app-tab-label")?.textContent?.trim() || tab?.title || key,
      iconClass: tab?.querySelector("i")?.className || "fa-solid fa-grid-2"
    };
  }

  function renderAdminSettingsAppOrder() {
    const list = $("admin-settings-app-list");
    if (!list) return;
    list.replaceChildren();
    adminSettingsDraftOrder.forEach((key, index) => {
      const meta = adminAppMeta(key);
      const row = document.createElement("div");
      row.className = "admin-settings-app-row";
      row.dataset.appKey = key;
      const lead = document.createElement("div"); lead.className = "admin-settings-app-lead";
      const icon = document.createElement("span"); icon.className = "admin-settings-app-icon"; icon.innerHTML = `<i class="${meta.iconClass}"></i>`;
      const copy = document.createElement("div");
      const name = document.createElement("strong"); name.textContent = meta.label;
      const sub = document.createElement("span"); sub.textContent = index === 0 ? "Aplikasi default" : `Urutan ${index + 1}`;
      copy.append(name, sub); lead.append(icon, copy);
      const actions = document.createElement("div"); actions.className = "admin-settings-app-actions";
      const up = document.createElement("button"); up.type = "button"; up.className = "icon-button admin-order-btn"; up.dataset.move = "up"; up.disabled = index === 0; up.title = "Naik"; up.innerHTML = '<i class="fa-solid fa-chevron-up"></i>';
      const down = document.createElement("button"); down.type = "button"; down.className = "icon-button admin-order-btn"; down.dataset.move = "down"; down.disabled = index === adminSettingsDraftOrder.length - 1; down.title = "Turun"; down.innerHTML = '<i class="fa-solid fa-chevron-down"></i>';
      actions.append(up, down); row.append(lead, actions); list.append(row);
    });
  }

  function renderKasSettingsGroups() {
    const list = $("kas-group-list");
    if (!list) return;
    list.replaceChildren();

    const isOwner = activeKasDetail?.role === "owner";
    $("kas-groups-owner-note").hidden = isOwner;
    $("kas-groups-count").textContent = `${kasSettingsGroups.length} grup`;

    if (!kasSettingsGroups.length) {
      const empty = document.createElement("div");
      empty.className = "admin-settings-group-empty";
      empty.innerHTML = '<i class="fa-solid fa-users-slash"></i><span>Belum ada grup WhatsApp yang dapat ditampilkan.</span>';
      list.append(empty);
      return;
    }

    for (const group of kasSettingsGroups) {
      const row = document.createElement("article");
      row.className = "admin-settings-group-row kas-group-row";
      row.dataset.groupId = group.id;

      const head = document.createElement("div");
      head.className = "admin-settings-group-head";
      const icon = document.createElement("span");
      icon.className = "admin-settings-group-icon";
      icon.innerHTML = '<i class="fa-brands fa-whatsapp"></i>';
      const copy = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = group.nama || "Grup WhatsApp";
      const meta = document.createElement("span");
      const count = Number(group.participantCount || 0);
      meta.textContent = count ? `${count} anggota` : "Grup WhatsApp";
      copy.append(name, meta);
      head.append(icon, copy);
      row.append(head);

      const installed = (group.installedKas || []).some(item => item.id === activeKas);
      const status = document.createElement("div");
      status.className = "kas-group-install-status";
      if (installed) {
        status.innerHTML = '<span class="admin-settings-group-chip kas-group-chip-installed"><i class="fa-solid fa-circle-check"></i> Kas ini sudah terpasang</span>';
      } else {
        status.innerHTML = '<span class="admin-settings-group-note">Kas ini belum terpasang di grup.</span>';
      }
      row.append(status);

      const actions = document.createElement("div");
      actions.className = "kas-group-actions";
      const install = document.createElement("button");
      install.type = "button";
      install.className = installed ? "ghost compact kas-group-install" : "primary compact kas-group-install";
      install.dataset.groupInstall = group.id;
      install.innerHTML = installed ? '<i class="fa-solid fa-check"></i> Terpasang' : '<i class="fa-solid fa-download"></i> Install';
      install.disabled = installed || !isOwner || !group.isMember;
      actions.append(install);
      row.append(actions);

      if (!group.isMember) {
        const accessNote = document.createElement("small");
        accessNote.className = "admin-settings-group-access-note";
        accessNote.textContent = "Grup ditampilkan karena Kas pernah terpasang; install baru hanya tersedia untuk grup yang dapat diakses akun ini.";
        row.append(accessNote);
      }

      list.append(row);
    }
  }

  async function loadKasSettingsGroups() {
    if (!activeKas) return;
    setStatus($("kas-groups-status"), "Memuat daftar grup WhatsApp…");
    try {
      const data = await api("/api/groups");
      kasSettingsGroups = Array.isArray(data.groups) ? data.groups : [];
      renderKasSettingsGroups();
      const label = kasSettingsGroups.length === 1 ? "1 grup ditemukan." : `${kasSettingsGroups.length} grup ditemukan.`;
      if (data.liveCatalogAvailable === false) {
        setStatus($("kas-groups-status"), `${label} Grup terpasang tetap dimuat dari konfigurasi Kas; install grup baru tersedia setelah sinkronisasi WhatsApp siap.`);
      } else {
        setStatus($("kas-groups-status"), label, "success");
      }
    } catch (error) {
      const list = $("kas-group-list");
      if (list) {
        list.replaceChildren();
        list.appendChild(emptyBox("Daftar grup belum dapat dimuat. Data install Kas tidak diubah."));
      }
      setStatus($("kas-groups-status"), error.message || "Daftar grup gagal dimuat.", "error");
    }
  }

  async function installActiveKasToGroup(groupId, button) {
    if (!groupId || !activeKas) return;
    const original = button?.innerHTML || "";
    if (button) {
      button.disabled = true;
      button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Install…';
    }
    setStatus($("kas-groups-status"), "Meng-install Kas ke grup…");
    try {
      const data = await api("/api/groups/kas-install", {
        method: "POST",
        body: JSON.stringify({ groupId, kasId: activeKas })
      });
      await loadKas(activeKas);
      if (activeKasTab !== "pengaturan") setKasTab("pengaturan", false);
      await loadKasSettingsGroups();
      setStatus($("kas-groups-status"), data.message || "Kas berhasil di-install ke grup.", "success");
    } catch (error) {
      setStatus($("kas-groups-status"), error.message || "Install Kas gagal.", "error");
      if (button) {
        button.disabled = false;
        button.innerHTML = original;
      }
    }
  }

  function openAdminSettings() {
    adminSettingsDraftOrder = normalizedAdminAppOrder();
    $("admin-settings-name").textContent = me?.name || "Pengguna PROxyz";
    renderAdminSettingsAppOrder();
    setStatus($("admin-settings-status"));
    $("admin-settings-dialog").showModal();
  }

  function renderMe() {
    $("login-view").hidden = true;
    $("app-view").hidden = false;
    setOfflineWorkspaceMode(offlineWorkspaceMode);
    $("welcome").textContent = me.name || "Pengguna PROxyz";

    const counts = [
      (me.kas || []).length ? `${me.kas.length} Kas` : "",
      (me.bertunas || []).length ? `${me.bertunas.length} Bertunas` : "",
      (me.galeri || []).length ? `${me.galeri.length} Galeri` : "",
      (me.risma || []).length ? "RISMA" : "",
      (me.ternak || []).length ? `${me.ternak.length} Ternak` : "",
      (me.kompetisi || []).length ? `${me.kompetisi.length} Kompetisi` : "",
      me.isOwner ? "Creator" : ""
    ].filter(Boolean);
    $("access-summary").textContent = counts.join(" · ") || "Tidak ada akses aplikasi.";

    const availability = appAvailability();
    for (const [name, available] of Object.entries(availability)) $("tab-" + name).hidden = !available;
    const orderedApps = normalizedAdminAppOrder(availability);
    applyAdminAppOrder(orderedApps);

    fillSelect($("kas-select"), me.kas || [], row => `${row.nama} · ${row.role}`);
    fillSelect($("bertunas-select"), me.bertunas || [], row => `${row.nama} · ${row.role}`);
    fillSelect($("gallery-select"), me.galeri || [], row => `${row.nama} · ${row.role}`);
    fillSelect($("ternak-select"), me.ternak || [], row => `${row.nama} · ${row.jenis || "Ternak"} · ${row.role}`);
    fillSelect($("competition-select"), me.kompetisi || [], row => `${row.nama} · ${row.cabang || "Kompetisi"} · ${row.role}`);

    const requestedGallery = adminDeepLink.gallery && (me.galeri || []).some(row => row.id === adminDeepLink.gallery)
      ? adminDeepLink.gallery
      : "";
    if (requestedGallery) {
      activeGallery = requestedGallery;
      $("gallery-select").value = requestedGallery;
    }

    const preferred = sessionViewInitialized && activeView && availability[activeView] ? activeView : "";
    const deepLinked = !sessionViewInitialized && activeView && availability[activeView] ? activeView : "";
    const configuredDefault = String(me?.adminWebPreferences?.defaultApp || "").trim().toLowerCase();
    const first = preferred || deepLinked || (availability[configuredDefault] ? configuredDefault : "") || orderedApps[0];
    if (first) switchView(first);
    sessionViewInitialized = true;

    if (requestedGallery && first === "galeri") {
      setTimeout(() => handleAdminDeepLink().catch(showError), 0);
    }
  }

  function fillSelect(select, rows, labeler) {
    select.replaceChildren();
    for (const row of rows) {
      const option = document.createElement("option");
      option.value = row.id;
      option.textContent = labeler(row);
      select.appendChild(option);
    }
  }

  function appDockTopPx() {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--admin-dock-top").trim();
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? parsed : 8;
  }

  function syncAppDockFloating() {
    const dock = $("app-tabs");
    const toggle = $("app-tabs-toggle");
    const bar = $("app-switcher-bar");
    if (!dock || !toggle || $("app-view")?.hidden) return;
    // Navbar compact selalu tersedia sejak Admin dibuka. Sticky tetap berada
    // dalam flow halaman, sehingga card Admin di bawahnya tidak tertutup.
    dock.classList.add("is-floating");
    toggle.hidden = false;
    const expanded = dock.classList.contains("is-expanded");
    toggle.setAttribute("aria-expanded", String(expanded));
    bar?.setAttribute("aria-expanded", String(expanded));
  }

  function collapseAppDock() {
    const dock = $("app-tabs");
    const toggle = $("app-tabs-toggle");
    if (!dock) return;
    dock.classList.remove("is-expanded");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
    $("app-switcher-bar")?.setAttribute("aria-expanded", "false");
  }

  const ADMIN_VIEW_IDS = Object.freeze({
    kas: "kas-view", bertunas: "bertunas-view", galeri: "galeri-view", risma: "risma-view",
    ternak: "ternak-view", kompetisi: "kompetisi-view", creator: "creator-view", users: "users-view"
  });
  const ADMIN_TAB_IDS = Object.freeze({
    kas: "tab-kas", bertunas: "tab-bertunas", galeri: "tab-galeri", risma: "tab-risma",
    ternak: "tab-ternak", kompetisi: "tab-kompetisi", creator: "tab-creator", users: "tab-users"
  });

  function switchView(view) {
    if (!Object.prototype.hasOwnProperty.call(ADMIN_VIEW_IDS, view)) return;
    const target = $(ADMIN_VIEW_IDS[view]);
    if (!target) {
      console.error(`[Admin Web] Kontainer aplikasi ${view} tidak ditemukan (${ADMIN_VIEW_IDS[view]}).`);
      return;
    }
    activeView = view;
    if ($("app-tabs")) $("app-tabs").dataset.activeView = view;
    for (const [name, viewId] of Object.entries(ADMIN_VIEW_IDS)) {
      const section = $(viewId);
      const tab = $(ADMIN_TAB_IDS[name]);
      if (section) section.hidden = name !== view;
      if (tab) {
        tab.classList.toggle("active", name === view);
        tab.setAttribute("aria-current", name === view ? "page" : "false");
      }
    }
    target.hidden = false;
    collapseAppDock();
    syncProxyzAppSwitcherLabel();
    requestAnimationFrame(syncAppDockFloating);
    if (view === "kas" && !activeKas && me.kas?.length) loadKas(me.kas[0].id).catch(error => setStatus($("kas-status"), error.message, "error"));
    if (view === "bertunas" && !activeBertunas && me.bertunas?.length) loadBertunas(me.bertunas[0].id).catch(error => setStatus($("bertunas-status"), error.message, "error"));
    if (view === "galeri" && !activeGallery && me.galeri?.length) loadGallery(me.galeri[0].id).catch(showError);
    if (view === "risma") loadRisma().catch(error => setStatus($("risma-status"), error.message, "error"));
    if (view === "ternak") loadTernakIndex().catch(error => setStatus($("ternak-page-status"), error.message, "error"));
    if (view === "kompetisi") loadCompetitionIndex().catch(error => setStatus($("competition-status"), error.message, "error"));
    if (view === "creator") loadCreator().catch(error => setStatus($("creator-status"), error.message, "error"));
    if (view === "users" && me.isOwner) loadUsers().catch(error => setStatus($("users-status"), error.message, "error"));
  }

  async function handleAdminDeepLink() {
    if (deepLinkHandled || !me || !adminDeepLink.gallery) return;
    const allowed = (me.galeri || []).some(row => row.id === adminDeepLink.gallery);
    if (!allowed) return;

    deepLinkHandled = true;
    switchView("galeri");
    await loadGallery(adminDeepLink.gallery);

    if (!adminDeepLink.videoJob) return;

    switchGalleryTab("video");
    const job = await refreshGalleryVideoJob(adminDeepLink.videoJob);
    if (!job) return;

    if (job.status === "review") {
      switchGalleryTab("draft");
      await openGalleryVideoReview(job);
      return;
    }

    if (["uploading", "queued", "processing"].includes(job.status)) {
      startGalleryVideoPolling(job.id);
      return;
    }

    switchGalleryTab("draft");
  }

  function showError(error) { alert(error?.message || String(error)); }

  // ---------- KOMPETISI ----------
  const COMPETITION_FORMATS = [
    ["round_robin","Liga"],
    ["groups_knockout","Grup + Gugur"],
    ["single_elimination","Sistem Gugur"]
  ];
  const COMPETITION_SPORTS = [
    ["voli","Voli"],["takraw","Sepak Takraw"],["badminton","Badminton"],["sepakbola","Sepak Bola"],["futsal","Futsal"],["tenismeja","Tenis Meja"],["esport","E-Sport"],["tradisional","Permainan Tradisional"],["lainnya","Lainnya"]
  ];
  const COMPETITION_FORMAT_HELP = {
    round_robin:"Semua peserta saling bertemu. Juara ditentukan dari klasemen akhir.",
    groups_knockout:"Peserta dibagi ke grup, lalu peserta terbaik lanjut ke bagan gugur.",
    single_elimination:"Kalah langsung tersingkir hingga tersisa juara."
  };
  function fillCompetitionOptionList(select, rows) {
    if (!select) return;
    select.replaceChildren();
    for (const [id,label] of rows) { const option=document.createElement("option"); option.value=id; option.textContent=label; select.appendChild(option); }
  }
  function participantNameCompetition(id) {
    return (competitionDetail?.participants || []).find(row => row.id === id)?.name || "TBD";
  }
  async function refreshCompetitionProfile() {
    const data = await api("/api/me"); me = data.user;
    fillSelect($("competition-select"), me.kompetisi || [], row => `${row.nama} · ${row.cabang || "Kompetisi"} · ${row.role}`);
    $("tab-kompetisi").hidden = !((me.kompetisi || []).length || me.isOwner);
  }
  async function loadCompetitionIndex() {
    $("competition-create").hidden = !me?.isOwner;
    const data = await api("/api/kompetisi"); competitionRows = data.kompetisi || [];
    fillSelect($("competition-select"), competitionRows, row => `${row.nama} · ${row.cabang} · ${row.role}`);
    if (!competitionRows.length) {
      activeCompetition=""; competitionDetail=null; $("competition-content").hidden=true; $("competition-empty").hidden=false;
      if (me?.isOwner) { $("competition-select").replaceChildren(); const o=document.createElement("option");o.value="";o.textContent="Belum ada kompetisi";$("competition-select").appendChild(o); }
      return;
    }
    $("competition-empty").hidden=true;
    const id = activeCompetition && competitionRows.some(row=>row.id===activeCompetition) ? activeCompetition : competitionRows[0].id;
    await loadCompetition(id);
  }
  async function loadCompetition(id) {
    if (!id) return;
    activeCompetition=id; $("competition-select").value=id;
    const data=await api(`/api/kompetisi/${encodeURIComponent(id)}`); competitionDetail=data.kompetisi;
    renderCompetition(); $("competition-content").hidden=false;
  }
  function switchCompetitionTab(tab) {
    activeCompetitionTab=["peserta","pertandingan","klasemen","bagan","pengaturan"].includes(tab)?tab:"peserta";
    document.querySelectorAll("[data-competition-tab]").forEach(btn=>btn.classList.toggle("active",btn.dataset.competitionTab===activeCompetitionTab));
    for (const name of ["peserta","pertandingan","klasemen","bagan","pengaturan"]) $("competition-"+name+"-panel").hidden=name!==activeCompetitionTab;
  }
  function renderCompetition() {
    const d=competitionDetail;if(!d)return;
    $("competition-name").textContent=d.nama||d.id; $("competition-sport").textContent=d.cabangNama||"Kompetisi"; $("competition-format").textContent=`${d.formatLabel || d.format} · ${d.participantType==="individual"?"Perorangan":"Tim"}`; $("competition-role").textContent=String(d.role||"member").toUpperCase();
    $("competition-participant-count").textContent=wholeNumber.format((d.participants||[]).length); $("competition-participant-pill").textContent=`${(d.participants||[]).length} peserta`;
    $("competition-match-count").textContent=wholeNumber.format((d.matches||[]).length); $("competition-finished-count").textContent=wholeNumber.format((d.matches||[]).filter(row=>row.status==="finished").length);
    const canManage=d.role!=="member"; $("competition-generate").hidden=!canManage; $("competition-participant-form").hidden=!canManage; $("competition-settings-form").querySelectorAll("input,select,button").forEach(el=>el.disabled=d.role!=="owner"); $("competition-manager-add").hidden=d.role!=="owner";
    fillCompetitionOptionList($("competition-setting-format"),COMPETITION_FORMATS); $("competition-setting-name").value=d.nama||""; $("competition-setting-sport-name").value=d.cabangNama||""; $("competition-setting-format").value=COMPETITION_FORMATS.some(row=>row[0]===d.format)?d.format:"single_elimination"; $("competition-setting-groups").value=String(d.groupCount||2); $("competition-setting-advance").value=String(d.advancePerGroup||2); $("competition-setting-legs").value=String(Math.min(2,Math.max(1,Number(d.legs||1)))); $("competition-setting-scoring").value=d.scoringMode||"score"; $("competition-setting-bestof").value=String(d.bestOf||1); $("competition-setting-draw").checked=d.allowDraw!==false; $("competition-setting-third").checked=d.thirdPlace!==false; syncCompetitionSettingOptions();
    const standingsTab=$("competition-tab-klasemen"), bracketTab=$("competition-tab-bagan"); if(standingsTab)standingsTab.hidden=d.format==="single_elimination"; if(bracketTab)bracketTab.hidden=d.format==="round_robin"; if((activeCompetitionTab==="klasemen"&&standingsTab?.hidden)||(activeCompetitionTab==="bagan"&&bracketTab?.hidden))activeCompetitionTab="pertandingan";
    renderCompetitionParticipants(); renderCompetitionMatches(); renderCompetitionStandings(); renderCompetitionBracket(); renderCompetitionManagers(); switchCompetitionTab(activeCompetitionTab);
  }
  function renderCompetitionParticipants() {
    const list=$("competition-participant-list");list.replaceChildren();const rows=competitionDetail?.participants||[];if(!rows.length){list.appendChild(emptyBox("Belum ada peserta/tim."));return;}
    for(const row of rows){const card=document.createElement("article");card.className="competition-row";const main=document.createElement("div");main.className="competition-row-main";const icon=document.createElement("span");icon.className="competition-icon";icon.innerHTML=`<i class="fa-solid ${competitionDetail.participantType==="individual"?"fa-user":"fa-people-group"}"></i>`;const copy=document.createElement("div");const name=document.createElement("strong");name.textContent=`${row.no}. ${row.name}`;const meta=document.createElement("span");meta.textContent=[row.groupId?row.groupId:"Belum masuk grup",`Seed ${row.seed||row.no}`].join(" · ");copy.append(name,meta);main.append(icon,copy);card.append(main);
      if(competitionDetail.role!=="member"){const actions=document.createElement("div");actions.className="competition-row-actions";actions.append(rismaIconButton("Edit","fa-pen","ghost compact",async()=>{const next=prompt("Nama peserta/tim:",row.name);if(next===null||!next.trim())return;await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/participant/${encodeURIComponent(row.id)}`,{method:"PATCH",body:JSON.stringify({name:next.trim(),seed:row.seed})});await loadCompetition(activeCompetition);}),rismaIconButton("Hapus","fa-trash-can","danger-soft compact",async()=>{if(!confirm(`Hapus ${row.name}?`))return;try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/participant/${encodeURIComponent(row.id)}`,{method:"DELETE",body:"{}"});await loadCompetition(activeCompetition);}catch(error){showError(error);}}));card.append(actions);} list.append(card);}
  }
  function competitionMatchScoreText(row){if(row.status!=="finished")return "vs";if((row.sets||[]).length)return `${row.scoreA}–${row.scoreB} set`;return `${row.scoreA}–${row.scoreB}`;}
  function renderCompetitionMatches() {
    const actions=$("competition-phase-actions");actions.replaceChildren();const d=competitionDetail;const canManage=d.role!=="member";
    if(canManage && d.format==="groups_knockout"){const hasKo=(d.stages||[]).some(s=>s.type==="single_elimination"&&s.status!=="waiting");const groupDone=(d.matches||[]).filter(m=>m.groupId).length>0 && (d.matches||[]).filter(m=>m.groupId).every(m=>m.status==="finished");if(groupDone&&!hasKo)actions.append(rismaIconButton("Buat fase gugur","fa-diagram-project","primary compact",()=>competitionAction("knockout")));}
    const list=$("competition-match-list");list.replaceChildren();const rows=d.matches||[];if(!rows.length){list.appendChild(emptyBox("Belum ada jadwal. Tambahkan peserta lalu tekan Buat jadwal."));return;}
    for(const row of rows){const card=document.createElement("article");card.className=`competition-match ${row.status}`;const tag=document.createElement("div");tag.className="competition-match-tag";tag.textContent=[`#${row.matchNo}`,row.groupId,row.roundLabel].filter(Boolean).join(" · ");const score=document.createElement("div");score.className="competition-scoreline";const a=document.createElement("strong");a.textContent=participantNameCompetition(row.participantAId);const mid=document.createElement("b");mid.textContent=competitionMatchScoreText(row);const b=document.createElement("strong");b.textContent=participantNameCompetition(row.participantBId);score.append(a,mid,b);card.append(tag,score);if((row.sets||[]).length){const sets=document.createElement("div");sets.className="competition-setline";sets.textContent=row.sets.map((set,i)=>`S${i+1} ${set.a}-${set.b}`).join(" · ");card.append(sets);}if(canManage&&row.participantAId&&row.participantBId){const btn=rismaIconButton(row.status==="finished"?"Ubah skor":"Input skor","fa-pen-to-square","ghost compact",async()=>{const wins=Math.floor(Number(competitionDetail.bestOf||1)/2)+1;const example=competitionDetail.scoringMode!=="sets"?"2-1":wins>=3?"25-20,20-25,25-22,25-18":"21-18,18-21,21-19";const value=prompt(`Skor pertandingan #${row.matchNo}\n${participantNameCompetition(row.participantAId)} vs ${participantNameCompetition(row.participantBId)}\n\nFormat: ${example}`,"");if(value===null||!value.trim())return;try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/score`,{method:"POST",body:JSON.stringify({matchNo:row.matchNo,score:value.trim()})});await loadCompetition(activeCompetition);}catch(error){showError(error);}});card.append(btn);}list.append(card);}
  }
  function standingsTable(rows,title="Klasemen") {const wrap=document.createElement("section");wrap.className="competition-table-card";const h=document.createElement("h3");h.textContent=title;wrap.append(h);const table=document.createElement("div");table.className="competition-table";const head=document.createElement("div");head.className="competition-table-row head";["#","Peserta","M","W","D","L","+/−","Poin"].forEach(x=>{const span=document.createElement("span");span.textContent=x;head.append(span);});table.append(head);rows.forEach((r,i)=>{const row=document.createElement("div");row.className="competition-table-row";[i+1,r.name,r.main,r.win,r.draw,r.loss,r.diff,r.points].forEach((x,j)=>{const span=document.createElement("span");span.textContent=x;if(j===1)span.className="name";row.append(span);});table.append(row);});wrap.append(table);return wrap;}
  function renderCompetitionStandings(){const box=$("competition-standing-list");box.replaceChildren();const d=competitionDetail;if((d.groups||[]).length){for(const group of d.groups)box.append(standingsTable(group.standings||[],group.id));}else box.append(standingsTable(d.standings||[],"Klasemen umum"));}
  function renderCompetitionBracket(){const box=$("competition-bracket");box.replaceChildren();const d=competitionDetail;const knockout=(d.matches||[]).filter(m=>!m.groupId);const source=knockout.length?knockout:(d.matches||[]);if(!source.length){box.appendChild(emptyBox("Bagan belum dibuat."));return;}const groups=new Map();for(const m of source){const key=[m.bracketSide?({W:"Winners",L:"Losers",F:"Final",R:"Reset"}[m.bracketSide]||m.bracketSide):"",m.roundLabel||`R${m.round}`].filter(Boolean).join(" · ");if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m);}for(const [title,rows] of groups){const col=document.createElement("section");col.className="bracket-column";const h=document.createElement("h3");h.textContent=title;col.append(h);for(const m of rows){const card=document.createElement("div");card.className="bracket-match";const no=document.createElement("span");no.textContent=`#${m.matchNo}`;const a=document.createElement("strong");a.textContent=participantNameCompetition(m.participantAId);const sa=document.createElement("b");sa.textContent=m.status==="finished"?m.scoreA:"–";const b=document.createElement("strong");b.textContent=participantNameCompetition(m.participantBId);const sb=document.createElement("b");sb.textContent=m.status==="finished"?m.scoreB:"–";card.append(no,a,sa,b,sb);col.append(card);}box.append(col);}}
  function renderCompetitionManagers(){const list=$("competition-manager-list");list.replaceChildren();const m=competitionDetail?.managers;if(!m)return;const owner=document.createElement("article");owner.className="competition-row";const ownerMain=document.createElement("div");ownerMain.className="competition-row-main";const ownerIcon=document.createElement("span");ownerIcon.className="competition-icon";ownerIcon.innerHTML='<i class="fa-solid fa-crown"></i>';const ownerCopy=document.createElement("div");const ownerName=document.createElement("strong");ownerName.textContent=m.owner?.name||"Owner";const ownerRole=document.createElement("span");ownerRole.textContent="Owner Kompetisi";ownerCopy.append(ownerName,ownerRole);ownerMain.append(ownerIcon,ownerCopy);owner.append(ownerMain);list.append(owner);for(const row of m.admins||[]){const card=document.createElement("article");card.className="competition-row";const main=document.createElement("div");main.className="competition-row-main";const icon=document.createElement("span");icon.className="competition-icon";icon.innerHTML='<i class="fa-solid fa-user-shield"></i>';const copy=document.createElement("div");const nm=document.createElement("strong");nm.textContent=row.name||row.phone||"Admin";const role=document.createElement("span");role.textContent="Admin Kompetisi";copy.append(nm,role);main.append(icon,copy);card.append(main);if(competitionDetail.role==="owner")card.append(rismaIconButton("Hapus","fa-trash-can","danger-soft compact",async()=>{if(!confirm(`Hapus ${row.name} dari Admin Kompetisi?`))return;await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/admin/${encodeURIComponent(row.ref)}`,{method:"DELETE",body:"{}"});await loadCompetition(activeCompetition);}));list.append(card);}}
  async function competitionAction(action){setStatus($("competition-match-status"),"Memproses…");try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/${action}`,{method:"POST",body:"{}"});await loadCompetition(activeCompetition);setStatus($("competition-match-status"),"Berhasil.","success");}catch(error){setStatus($("competition-match-status"),error.message,"error");}}
  function openCompetitionCreate(){fillCompetitionOptionList($("competition-create-format"),COMPETITION_FORMATS);fillCompetitionOptionList($("competition-create-sport"),COMPETITION_SPORTS);$("competition-create-name").value="";$("competition-create-format").value="groups_knockout";$("competition-create-sport").value="voli";syncCompetitionCreateOptions();setStatus($("competition-create-status"));$("competition-create-dialog").showModal();}
  function syncCompetitionCreateOptions(){const format=$("competition-create-format").value;$("competition-create-group-options").hidden=format!=="groups_knockout";$("competition-create-custom-sport-wrap").hidden=$("competition-create-sport").value!=="lainnya";$("competition-create-system-help").textContent=COMPETITION_FORMAT_HELP[format]||"";}
  function syncCompetitionSettingOptions(){const format=$("competition-setting-format").value;$("competition-setting-group-options").hidden=format!=="groups_knockout";$("competition-setting-league-options").hidden=format!=="round_robin";$("competition-setting-third-wrap").hidden=format==="round_robin";$("competition-setting-draw-wrap").hidden=$("competition-setting-scoring").value!=="score";$("competition-setting-system-help").textContent=COMPETITION_FORMAT_HELP[format]||"";}

  // ---------- PENGGUNA ----------
  function openUserNameDialog(user = null, self = false) {
    const dialog = $("user-name-dialog");
    const isSelf = self || !user;
    const row = isSelf ? { id: me.userId, name: me.name, maskedIdentity: "Nama Anda sendiri" } : user;
    $("user-name-id").value = row?.id || "";
    $("user-name-input").value = row?.name === "Pengguna PROxyz" ? "" : (row?.name || "");
    $("user-name-dialog-title").textContent = isSelf ? "Edit nama Anda" : "Edit nama pengguna";
    const editNumber = whatsappNumberFromUserId(row?.id);
    $("user-name-help").textContent = isSelf ? "Nama ini akan dipakai sebagai identitas tampilan Anda di PROxyz." : (editNumber ? `WhatsApp +${editNumber}` : "Nomor WhatsApp tidak tersedia");
    setStatus($("user-name-status"));
    dialog.showModal();
    setTimeout(() => $("user-name-input").focus(), 80);
  }

  async function loadUsers() {
    if (!me?.isOwner) { setStatus($("users-status"), "Menu Pengguna hanya tersedia untuk Owner PROxyz.", "error"); return; }
    setStatus($("users-status"), "Memuat pengguna…");
    const data = await api("/api/users");
    usersDirectory = data.users || [];
    renderUsers();
    setStatus($("users-status"), usersDirectory.length ? `${usersDirectory.length} pengguna ditemukan.` : "Belum ada pengguna.", "success");
  }

  function whatsappNumberFromUserId(value) {
    const raw = String(value || "").split("@")[0].split(":")[0].replace(/\D/g, "");
    return raw || "";
  }

  function renderUsers() {
    const list = $("users-list");
    const query = String($("users-search").value || "").trim().toLowerCase();
    const rows = usersDirectory.filter(row => {
      if (!query) return true;
      const number = whatsappNumberFromUserId(row.id);
      return [row.name, number, `+${number}`, ...(row.access || [])].join(" ").toLowerCase().includes(query);
    });
    list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("div"); empty.className = "empty"; empty.textContent = "Pengguna tidak ditemukan."; list.appendChild(empty); return;
    }
    for (const row of rows) {
      const card = document.createElement("div");
      card.className = `user-directory-row${row.hasDisplayName ? "" : " user-no-name"}`;
      const main = document.createElement("div"); main.className = "user-directory-main";
      const name = document.createElement("strong"); name.textContent = row.hasDisplayName ? row.name : (row.name && row.name !== "Pengguna PROxyz" ? row.name : "Belum diberi nama");
      const access = document.createElement("span"); access.textContent = (row.access || ["Pengguna PROxyz"]).join(" · ");
      const number = whatsappNumberFromUserId(row.id);
      const ident = document.createElement(number ? "a" : "span");
      ident.className = number ? "user-wa-link" : "";
      if (number) {
        ident.textContent = `WhatsApp +${number}`;
        ident.href = `https://wa.me/${number}`;
        ident.target = "_blank";
        ident.rel = "noopener noreferrer";
        ident.title = "Buka chat WhatsApp";
      } else {
        ident.textContent = "Nomor WhatsApp tidak tersedia";
      }
      main.append(name);
      if (row.isOwner) { const badge = document.createElement("span"); badge.className = "user-owner-badge"; badge.textContent = "Owner"; main.append(badge); }
      main.append(access, ident);
      const edit = button(row.hasDisplayName ? "Edit" : "Beri nama", "ghost", () => openUserNameDialog(row, false));
      card.append(main, edit); list.appendChild(card);
    }
  }

  // ---------- KAS ----------
  async function loadKas(id) {
    const previousKas = activeKas;
    activeKas = id;
    if (previousKas && previousKas !== id && $("kas-report-note")) $("kas-report-note").value = "";
    $("kas-select").value = id;
    const data = await api(`/api/kas/${encodeURIComponent(id)}`);
    activeKasDetail = data.kas;
    updateKasReportTargetButtons();
    const kasPublicLink = $("kas-public-link");
    if (kasPublicLink) {
      kasPublicLink.href = data.kas.publicUrl || `https://pulungriswanto.my.id/kas/${encodeURIComponent(data.kas.id || activeKas)}`;
      kasPublicLink.innerHTML = `<i class="fa-solid fa-arrow-up-right-from-square"></i> ${data.kas.webAccess?.visibility === "private" ? "Lihat halaman Kas" : "Lihat halaman Kas publik"}`;
    }
    $("kas-name").textContent = data.kas.nama;
    $("kas-balance").textContent = rupiah.format(data.kas.saldo.akhir || 0);
    $("kas-in").textContent = wholeNumber.format(data.kas.saldo.masuk || 0);
    $("kas-out").textContent = wholeNumber.format(data.kas.saldo.keluar || 0);
    $("kas-content").hidden = false;
    renderKasCategories();
    await loadKasTransactions(true);
    await refreshKasActivePanel();
  }

  async function loadKasTransactions(reset = false) {
    if (!activeKas) return;
    const offset = reset ? 0 : kasRows.length;
    const search = $("search").value.trim();
    const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/transaksi?limit=${kasPage}&offset=${offset}&search=${encodeURIComponent(search)}`);
    kasTotal = data.total;
    kasRows = reset ? data.transaksi : kasRows.concat(data.transaksi);
    renderKasTransactions();
  }

  function renderKasTransactions() {
    const list = $("tx-list");
    list.replaceChildren();
    if (!kasRows.length) list.appendChild(emptyBox("Belum ada transaksi."));
    for (const tx of kasRows) {
      const card = document.createElement("article"); card.className = "item-card"; card.dataset.txRef = String(tx.nomor || "");
      const top = document.createElement("div"); top.className = "item-top";
      const left = document.createElement("div");
      const title = document.createElement("h3"); title.textContent = `${tx.nomor} · ${tx.keterangan}`;
      const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = `${dateFmt.format(new Date(tx.tanggal))} · ${tx.kategoriNama || tx.kategori}`;
      left.append(title, meta);
      const amount = document.createElement("div"); amount.className = `amount ${tx.jenis === "masuk" ? "in" : "out"}`; amount.textContent = `${tx.jenis === "masuk" ? "+" : "−"}${rupiah.format(tx.nominal)}`;
      top.append(left, amount); card.appendChild(top);
      if (tx.catatan) { const note = document.createElement("div"); note.className = "item-meta"; note.style.marginTop = "6px"; note.textContent = tx.catatan; card.appendChild(note); }
      if (Number(tx.buktiCount || 0) > 0) { const proof = document.createElement("button"); proof.type = "button"; proof.className = "evidence-badge has-fa"; proof.innerHTML = `<i class="fa-solid fa-paperclip" aria-hidden="true"></i><span>${tx.buktiCount} bukti</span>`; proof.addEventListener("click", () => openEvidence(tx)); card.appendChild(proof); }
      for (const tag of tx.label || []) { const span = document.createElement("span"); span.className = "tag"; span.textContent = `#${tag}`; card.appendChild(span); }
      const actions = document.createElement("div"); actions.className = "item-actions";
      actions.append(button(Number(tx.buktiCount || 0) ? `Bukti · ${tx.buktiCount}` : "+ Bukti", "evidence-soft", () => openEvidence(tx)), button("Edit", "ghost", () => openKasEdit(tx)), button("Hapus", "danger-soft", () => deleteKasTx(tx)));
      card.appendChild(actions); list.appendChild(card);
    }
    $("load-more").hidden = kasRows.length >= kasTotal;
  }

  function kasCategoryRows(type, includeInactive = false) {
    const rows = activeKasDetail?.kategoriDetail?.[type] || [];
    return includeInactive ? rows : rows.filter(row => row.aktif !== false);
  }

  function updateKasCategories() {
    const type = $("tx-type").value;
    const current = $("tx-category").value;
    const categories = kasCategoryRows(type, true);
    $("tx-category").replaceChildren();
    for (const category of categories) {
      if (category.aktif === false && category.id !== current) continue;
      const opt = document.createElement("option");
      opt.value = category.id;
      opt.textContent = category.nama + (category.aktif === false ? " · nonaktif" : "");
      $("tx-category").appendChild(opt);
    }
    if ([...$("tx-category").options].some(opt => opt.value === current)) $("tx-category").value = current;
  }


  function setKasTab(tab, load = true) {
    activeKasTab = ["transaksi", "laporan", "jadwal", "kategori", "pengaturan"].includes(tab) ? tab : "transaksi";
    document.querySelectorAll("[data-kas-tab]").forEach(btn => btn.classList.toggle("active", btn.dataset.kasTab === activeKasTab));
    ["transaksi", "laporan", "jadwal", "kategori", "pengaturan"].forEach(name => {
      const panel = $(`kas-${name}-panel`);
      if (panel) panel.hidden = name !== activeKasTab;
    });
    if (load) refreshKasActivePanel().catch(showError);
  }

  async function refreshKasActivePanel() {
    if (!activeKas) return;
    if (activeKasTab === "jadwal") await loadKasSchedules();
    else if (activeKasTab === "kategori") renderKasCategories();
    else if (activeKasTab === "pengaturan") await Promise.all([loadKasManagers(), loadKasSettingsGroups()]);
    else if (activeKasTab === "laporan") {
      if (!$("kas-report-start").value) { setupKasReportPeriodPicker(); setKasReportMonth(); }
      await loadKasReportGroups(true);
      await loadKasReport();
    }
  }

  const KAS_MONTH_NAMES = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  function setupKasReportPeriodPicker() {
    const monthSelect = $("kas-report-month-select");
    const yearSelect = $("kas-report-year-select");
    const today = todayJakarta().split("-").map(Number);
    const monthWasEmpty = !monthSelect.options.length;
    const yearWasEmpty = !yearSelect.options.length;
    if (monthWasEmpty) {
      KAS_MONTH_NAMES.forEach((name, index) => {
        const opt = document.createElement("option"); opt.value = String(index + 1); opt.textContent = name; monthSelect.appendChild(opt);
      });
    }
    if (yearWasEmpty) {
      const currentYear = Number(today[0]);
      for (let year = currentYear + 1; year >= currentYear - 15; year -= 1) {
        const opt = document.createElement("option"); opt.value = String(year); opt.textContent = String(year); yearSelect.appendChild(opt);
      }
    }
    if (monthWasEmpty) monthSelect.value = String(today[1]);
    if (yearWasEmpty) yearSelect.value = String(today[0]);
    updateKasReportShortcutLabels();
  }

  function updateKasReportShortcutLabels() {
    const month = Number($("kas-report-month-select").value || 1);
    const year = Number($("kas-report-year-select").value || todayJakarta().slice(0, 4));
    $("kas-report-month").textContent = `${KAS_MONTH_NAMES[month - 1] || "Bulan"} ${year}`;
    $("kas-report-year").textContent = `Tahun ${year}`;
  }

  function setKasReportMonth() {
    setupKasReportPeriodPicker();
    const year = Number($("kas-report-year-select").value);
    const month = Number($("kas-report-month-select").value);
    const last = new Date(year, month, 0).getDate();
    $("kas-report-start").value = `${year}-${String(month).padStart(2, "0")}-01`;
    $("kas-report-end").value = `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
    updateKasReportShortcutLabels();
  }

  function setKasReportYear() {
    setupKasReportPeriodPicker();
    const year = Number($("kas-report-year-select").value);
    $("kas-report-start").value = `${year}-01-01`;
    $("kas-report-end").value = `${year}-12-31`;
    updateKasReportShortcutLabels();
  }

  function kasReportShowCount() {
    return document.querySelector('input[name="kas-report-count-mode"]:checked')?.value === "on";
  }

  function selectedKasReportGroupIds() {
    return [...document.querySelectorAll('#kas-report-group-list input[data-kas-report-group-id]:checked')]
      .map(input => String(input.dataset.kasReportGroupId || "").trim())
      .filter(Boolean);
  }

  function updateKasReportGroupSelectAll() {
    const all = $("kas-report-groups-all");
    if (!all) return;
    const boxes = [...document.querySelectorAll('#kas-report-group-list input[data-kas-report-group-id]')];
    const checked = boxes.filter(input => input.checked).length;
    all.disabled = boxes.length === 0;
    all.checked = boxes.length > 0 && checked === boxes.length;
    all.indeterminate = checked > 0 && checked < boxes.length;
  }

  function renderKasReportGroups(resetSelection = true) {
    const section = $("kas-report-group-targets");
    const list = $("kas-report-group-list");
    if (!section || !list) return;

    const isPrivate = kasReportIsPrivate();
    const previous = resetSelection ? new Set() : new Set(selectedKasReportGroupIds());
    section.hidden = isPrivate;
    list.replaceChildren();
    if (isPrivate) {
      setStatus($("kas-report-group-status"));
      return;
    }
    const installed = kasReportGroups.filter(group => (group.installedKas || []).some(item => item.id === activeKas));

    if (!installed.length) {
      const empty = document.createElement("div");
      empty.className = "kas-report-group-empty";
      empty.textContent = "Kas ini belum ter-install di grup WhatsApp mana pun.";
      list.appendChild(empty);
      setStatus($("kas-report-group-status"), "Install Kas ke grup melalui tab Pengaturan terlebih dahulu.");
      updateKasReportGroupSelectAll();
      return;
    }

    for (const group of installed) {
      const label = document.createElement("label");
      label.className = "kas-report-group-check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.kasReportGroupId = group.id;
      input.checked = resetSelection || previous.has(group.id);
      const copy = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = group.nama || "Grup WhatsApp";
      const meta = document.createElement("small");
      const count = Number(group.participantCount || 0);
      meta.textContent = count
        ? `${count} anggota · Kas ter-install`
        : (group.cached ? "Kas ter-install · nama tersimpan" : "Kas ter-install");
      copy.append(name, meta);
      label.append(input, copy);
      list.appendChild(label);
    }

    setStatus($("kas-report-group-status"), `${installed.length} grup ter-install · default dicentang semua.`, "success");
    updateKasReportGroupSelectAll();
  }

  async function loadKasReportGroups(resetSelection = true) {
    if (!activeKas) return;
    if (kasReportIsPrivate()) {
      kasReportGroups = [];
      renderKasReportGroups(resetSelection);
      return;
    }
    setStatus($("kas-report-group-status"), "Memuat grup ter-install…");
    try {
      const data = await api("/api/groups");
      kasReportGroups = Array.isArray(data.groups) ? data.groups : [];
      renderKasReportGroups(resetSelection);
      const installed = kasReportGroups.filter(group => group && group.id && (group.installedKas || []).some(item => item && item.id === activeKas));
      if (installed.length && data.liveCatalogAvailable === false) {
        setStatus($("kas-report-group-status"), `${installed.length} grup ter-install · dimuat dari konfigurasi Kas dan tetap dapat dipilih.`, "success");
      }
    } catch (error) {
      const list = $("kas-report-group-list");
      if (list) {
        list.replaceChildren();
        const unavailable = document.createElement("div");
        unavailable.className = "kas-report-group-empty";
        unavailable.textContent = "Daftar tujuan grup belum dapat dimuat. Status install Kas tidak diubah.";
        list.appendChild(unavailable);
      }
      updateKasReportGroupSelectAll();
      setStatus($("kas-report-group-status"), error.message || "Daftar grup gagal dimuat.", "error");
    }
  }

  async function loadKasReport() {
    if (!activeKas) return;
    const start = $("kas-report-start").value;
    const end = $("kas-report-end").value;
    if (!start || !end) return setStatus($("kas-report-status"), "Pilih tanggal laporan.", "error");
    setStatus($("kas-report-status"), "Menyusun laporan…");
    $("kas-report-actions").hidden = true;
    const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/laporan?mulai=${dateToTimestamp(start)}&selesai=${dateToTimestamp(end)}`);
    kasReportData = data.laporan;
    renderKasReport();
    $("kas-report-actions").hidden = false;
    setStatus($("kas-report-status"), `${kasReportData.jumlahTransaksi || 0} transaksi ditemukan.`, "success");
  }

  function renderKasReport() {
    const report = kasReportData;
    if (!report) return;
    $("kas-report-summary").hidden = false;
    $("kas-report-opening").textContent = rupiah.format(report.saldoAwal || 0);
    $("kas-report-in").textContent = rupiah.format(report.totalMasuk || 0);
    $("kas-report-out").textContent = rupiah.format(report.totalKeluar || 0);
    $("kas-report-closing").textContent = rupiah.format(report.saldoAkhir || 0);

    const groups = $("kas-report-categories"); groups.replaceChildren();
    for (const jenis of ["masuk", "keluar"]) {
      const rows = (report.ringkasan || []).filter(row => row.jenis === jenis);
      if (!rows.length) continue;
      const totals = new Map();
      for (const row of rows) {
        const name = row.kategoriNama || row.kategori || "Lainnya";
        totals.set(name, (totals.get(name) || 0) + Number(row.totalNominal || 0));
      }
      const section = document.createElement("section"); section.className = "report-category-section";
      const head = document.createElement("div"); head.className = "mini-section-title";
      const label = document.createElement("span"); label.textContent = jenis === "masuk" ? "Pemasukan" : "Pengeluaran";
      const total = document.createElement("b"); total.textContent = rupiah.format(jenis === "masuk" ? report.totalMasuk : report.totalKeluar);
      head.append(label, total); section.appendChild(head);
      for (const [name, amount] of totals) {
        const row = document.createElement("div"); row.className = "report-category-row";
        const left = document.createElement("span"); left.textContent = name;
        const right = document.createElement("b"); right.textContent = rupiah.format(amount);
        row.append(left, right); section.appendChild(row);
      }
      groups.appendChild(section);
    }

    const list = $("kas-report-transactions"); list.replaceChildren();
    if (!(report.transaksi || []).length) list.appendChild(emptyBox("Tidak ada transaksi pada periode ini."));
    for (const tx of report.transaksi || []) {
      const card = document.createElement("article"); card.className = "item-card report-tx-card";
      const top = document.createElement("div"); top.className = "item-top";
      const info = document.createElement("div");
      const title = document.createElement("h3"); title.textContent = `${tx.keterangan || "Transaksi"}`;
      const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = `${dateFmt.format(new Date(tx.tanggal))} · ${tx.kategoriNama || tx.kategori}`;
      info.append(title, meta);
      const amount = document.createElement("div"); amount.className = `amount ${tx.jenis === "masuk" ? "in" : "out"}`; amount.textContent = `${tx.jenis === "masuk" ? "+" : "−"}${rupiah.format(tx.nominal || 0)}`;
      top.append(info, amount); card.appendChild(top); list.appendChild(card);
    }
  }

  function kasReportIsPrivate() {
    return activeKasDetail?.webAccess?.visibility === "private";
  }

  function updateKasReportTargetButtons() {
    const isPrivate = kasReportIsPrivate();
    const groupTargets = $("kas-report-group-targets");
    if (groupTargets) groupTargets.hidden = isPrivate;
    const pdfTarget = $("kas-report-wa-pdf-target");
    const complete = $("kas-report-wa-complete");
    const simple = $("kas-report-wa-simple");
    if (pdfTarget) pdfTarget.textContent = isPrivate ? "Kirim PDF ke pengakses web" : "Kirim PDF ke grup";
    if (complete) complete.textContent = isPrivate ? "Kirim laporan lengkap ke pengakses web" : "Kirim laporan lengkap ke grup";
    if (simple) simple.textContent = isPrivate ? "Kirim laporan singkat ke pengakses web" : "Kirim laporan singkat ke grup";
  }

  function kasReportActionButtons() {
    return [
      $("kas-report-wa-pdf"),
      $("kas-report-wa-pdf-target"),
      $("kas-report-wa-complete"),
      $("kas-report-wa-simple")
    ].filter(Boolean);
  }

  async function sendKasReportWhatsApp(action) {
    if (!activeKas) return;
    const start = $("kas-report-start").value;
    const end = $("kas-report-end").value;
    if (!start || !end) return alert("Buat laporan terlebih dahulu.");

    const isPrivate = kasReportIsPrivate();
    const groupIds = isPrivate ? [] : selectedKasReportGroupIds();
    if (!isPrivate && action !== "pdf_self" && !groupIds.length) {
      return setStatus($("kas-report-status"), "Pilih minimal satu grup tujuan.", "error");
    }
    const destination = isPrivate ? "pengakses web" : "grup";
    const labels = {
      pdf_self: "Mengirim PDF ke WhatsApp Anda…",
      pdf_group: `Mengirim PDF ke ${destination}…`,
      complete_group: `Mengirim laporan lengkap ke ${destination}…`,
      simple_group: `Mengirim laporan singkat ke ${destination}…`
    };
    const buttons = kasReportActionButtons();
    buttons.forEach(button => { button.disabled = true; });
    setStatus($("kas-report-status"), labels[action] || "Mengirim laporan ke WhatsApp…");

    try {
      const result = await api(`/api/kas/${encodeURIComponent(activeKas)}/laporan/wa`, {
        method: "POST",
        body: JSON.stringify({
          mulai: dateToTimestamp(start),
          selesai: dateToTimestamp(end),
          action,
          catatan: $("kas-report-note")?.value.trim() || "",
          tampilkanJumlahTransaksi: kasReportShowCount(),
          groupIds: isPrivate ? undefined : groupIds
        })
      });
      setStatus($("kas-report-status"), result.message || "Laporan berhasil dikirim.", "success");
    } catch (error) {
      setStatus($("kas-report-status"), error.message, "error");
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  async function loadKasSchedules() {
    if (!activeKas) return;
    const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/jadwal`);
    kasSchedules = data.jadwal || [];
    renderKasSchedules();
    await loadKasAutomationSettings();
  }

  function renderKasAutomationSettings() {
    const value = kasAutomationSettings || {};
    const set = (id, v) => { const el = $(id); if (el) el.value = String(v ?? ""); };
    const check = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };
    check("kas-auto-reminder-enabled", value.reminderEnabled !== false);
    set("kas-auto-reminder-recipients", value.reminderRecipients || "both");
    set("kas-auto-reminder-time", value.reminderTime || "05:00");
    set("kas-auto-reminder-offset", value.reminderOffsetDays ?? 0);
    check("kas-auto-monthly-enabled", value.monthlyEnabled === true);
    set("kas-auto-monthly-day", value.monthlyDay || 1);
    set("kas-auto-monthly-time", value.monthlyTime || "05:00");
    check("kas-auto-yearly-enabled", value.yearlyEnabled === true);
    set("kas-auto-yearly-month", value.yearlyMonth || 1);
    set("kas-auto-yearly-day", value.yearlyDay || 1);
    set("kas-auto-yearly-time", value.yearlyTime || "00:00");
    const monthSelect = $("kas-auto-yearly-month");
    if (monthSelect && !monthSelect.options.length) KAS_MONTH_NAMES.forEach((name, i) => { const option = document.createElement("option"); option.value = String(i + 1); option.textContent = name; monthSelect.appendChild(option); });
    if (monthSelect) monthSelect.value = String(value.yearlyMonth || 1);
    const list = $("kas-auto-report-groups");
    if (!list) return;
    list.replaceChildren();
    const installed = (kasReportGroups || []).filter(group => group && group.id && (group.installedKas || []).some(item => item.id === activeKas));
    const selected = new Set(Array.isArray(value.reportGroupIds) ? value.reportGroupIds : []);
    if (!installed.length) { const empty = document.createElement("div"); empty.className = "kas-report-group-empty"; empty.textContent = "Kas belum ter-install di grup WhatsApp mana pun."; list.appendChild(empty); return; }
    for (const group of installed) {
      const label = document.createElement("label"); label.className = "kas-report-group-check";
      const input = document.createElement("input"); input.type = "checkbox"; input.dataset.kasAutoGroupId = group.id; input.checked = selected.has(group.id);
      const copy = document.createElement("span"); const name = document.createElement("strong"); name.textContent = group.nama || "Grup WhatsApp";
      const meta = document.createElement("small"); meta.textContent = "Kas ter-install"; copy.append(name, meta); label.append(input, copy); list.appendChild(label);
    }
  }

  async function loadKasAutomationSettings() {
    if (!activeKas) return;
    try {
      if (!kasReportGroups.length) {
        const groups = await api("/api/groups");
        kasReportGroups = Array.isArray(groups.groups) ? groups.groups : [];
      }
      const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/jadwal-settings`);
      kasAutomationSettings = data.settings || {};
      renderKasAutomationSettings();
      setStatus($("kas-auto-settings-status"));
    } catch (error) { setStatus($("kas-auto-settings-status"), error.message, "error"); }
  }

  async function saveKasAutomationSettings() {
    const payload = {
      reminderEnabled: $("kas-auto-reminder-enabled").checked,
      reminderRecipients: $("kas-auto-reminder-recipients").value,
      reminderTime: $("kas-auto-reminder-time").value,
      reminderOffsetDays: Number($("kas-auto-reminder-offset").value),
      monthlyEnabled: $("kas-auto-monthly-enabled").checked,
      monthlyDay: Number($("kas-auto-monthly-day").value),
      monthlyTime: $("kas-auto-monthly-time").value,
      yearlyEnabled: $("kas-auto-yearly-enabled").checked,
      yearlyMonth: Number($("kas-auto-yearly-month").value),
      yearlyDay: Number($("kas-auto-yearly-day").value),
      yearlyTime: $("kas-auto-yearly-time").value,
      reportGroupIds: [...document.querySelectorAll('#kas-auto-report-groups input[data-kas-auto-group-id]:checked')].map(input => input.dataset.kasAutoGroupId)
    };
    setStatus($("kas-auto-settings-status"), "Menyimpan pengaturan…");
    try {
      const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/jadwal-settings`, { method: "PUT", body: JSON.stringify(payload) });
      kasAutomationSettings = data.settings || payload;
      renderKasAutomationSettings();
      setStatus($("kas-auto-settings-status"), "Pengaturan jadwal berhasil disimpan.", "success");
    } catch (error) { setStatus($("kas-auto-settings-status"), error.message, "error"); }
  }

  function renderKasSchedules() {
    const list = $("kas-schedule-list"); list.replaceChildren();
    if (!kasSchedules.length) return list.appendChild(emptyBox("Belum ada jadwal pembayaran rutin."));
    for (const row of kasSchedules) {
      const card = document.createElement("article"); card.className = "item-card schedule-card";
      const top = document.createElement("div"); top.className = "item-top";
      const info = document.createElement("div");
      const title = document.createElement("h3"); title.textContent = row.nama;
      const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = `${row.frekuensiNama || "Mingguan"} · ${row.jadwalLabel || ""} · ${row.kategoriNama || row.kategori}`;
      info.append(title, meta);
      const amount = document.createElement("div"); amount.className = "amount out"; amount.textContent = rupiah.format(row.nominal || 0);
      top.append(info, amount); card.appendChild(top);
      if (row.catatan) { const note = document.createElement("p"); note.className = "muted small schedule-note"; note.textContent = row.catatan; card.appendChild(note); }
      const status = document.createElement("div"); status.className = "schedule-status";
      const overdue = Number(row.tertunggak?.length || 0);
      const nextText = row.berikutnya ? dateFmt.format(new Date(row.berikutnya)) : "—";
      status.textContent = overdue ? `${overdue} periode belum diselesaikan · berikutnya ${nextText}` : `Berikutnya ${nextText}`;
      card.appendChild(status);
      const actions = document.createElement("div"); actions.className = "item-actions schedule-actions";
      actions.append(
        button("Bayar", "success-soft", () => payKasSchedule(row)),
        button("Lewati", "ghost", () => skipKasSchedule(row)),
        button("Edit", "ghost", () => openKasScheduleDialog(row)),
        button("Hapus", "danger-soft", () => deleteKasSchedule(row))
      );
      card.appendChild(actions); list.appendChild(card);
    }
  }

  function fillKasScheduleCategories() {
    const select = $("kas-schedule-category"); select.replaceChildren();
    for (const row of kasCategoryRows("keluar")) {
      const opt = document.createElement("option"); opt.value = row.id; opt.textContent = row.nama; select.appendChild(opt);
    }
  }

  function openKasScheduleDialog(row = null) {
    kasScheduleEditing = row || null;
    $("kas-schedule-form").reset();
    fillKasScheduleCategories();
    setStatus($("kas-schedule-status"));
    $("kas-schedule-dialog-title").textContent = row ? "Edit jadwal" : "Tambah jadwal";
    $("kas-schedule-id").value = row?.id || "";
    $("kas-schedule-name").value = row?.nama || "";
    $("kas-schedule-amount").value = row ? formatNominalText(row.nominal) : "";
    $("kas-schedule-frequency").value = row?.frekuensi || "mingguan";
    $("kas-schedule-start").value = row?.mulai ? timestampToDate(row.mulai) : todayJakarta();
    if (row?.kategori) $("kas-schedule-category").value = row.kategori;
    $("kas-schedule-note").value = row?.catatan || "";
    $("kas-schedule-dialog").showModal();
  }

  async function payKasSchedule(row) {
    if (!confirm(`Bayar satu periode ${row.nama} sebesar ${rupiah.format(row.nominal)}?`)) return;
    await api(`/api/kas/${encodeURIComponent(activeKas)}/jadwal/${encodeURIComponent(row.id)}/bayar`, { method: "POST", body: JSON.stringify({ count: 1 }) });
    await loadKas(activeKas); setKasTab("jadwal", true);
  }

  async function skipKasSchedule(row) {
    const alasan = prompt(`Lewati periode ${row.nama}?\nAlasan:`, "Tidak dibayar periode ini");
    if (alasan === null) return;
    await api(`/api/kas/${encodeURIComponent(activeKas)}/jadwal/${encodeURIComponent(row.id)}/lewati`, { method: "POST", body: JSON.stringify({ alasan: alasan.trim() }) });
    await loadKasSchedules();
  }

  async function deleteKasSchedule(row) {
    if (!confirm(`Hapus jadwal ${row.nama}?\n\nRiwayat pembayaran yang sudah tercatat tetap aman.`)) return;
    await api(`/api/kas/${encodeURIComponent(activeKas)}/jadwal/${encodeURIComponent(row.id)}`, { method: "DELETE", body: "{}" });
    await loadKasSchedules();
  }

  async function loadKasManagers() {
    if (!activeKas) return;
    const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/pengelola`);
    kasManagerData = data;
    renderKasManagers();
  }

  function renderKasManagers() {
    const data = kasManagerData || {};
    const list = $("kas-manager-list"); list.replaceChildren();
    const canEdit = Boolean(data.canEdit);
    $("kas-manager-add").hidden = !canEdit;
    $("kas-manager-owner-note").hidden = canEdit;

    const web = data.webAccess || { visibility: "public", viewers: [] };
    const visibility = web.visibility === "private" ? "private" : "public";
    $("kas-web-visibility").value = visibility;
    $("kas-web-visibility").disabled = !canEdit;
    $("kas-web-access-save").hidden = !canEdit;
    $("kas-web-access-badge").textContent = visibility === "private" ? "Privat" : "Umum";
    $("kas-web-access-badge").className = visibility === "private" ? "status-badge private" : "status-badge public";
    $("kas-viewer-add").hidden = !canEdit;

    const viewerList = $("kas-viewer-list"); viewerList.replaceChildren();
    const viewers = Array.isArray(web.viewers) ? web.viewers : [];
    if (!viewers.length) viewerList.appendChild(emptyBox(visibility === "private" ? "Belum ada Pengakses Web tambahan. Owner/Admin Kas tetap dapat masuk." : "Pengakses tambahan hanya diperlukan jika Kas dibuat privat."));
    for (const row of viewers) {
      const card = document.createElement("article"); card.className = "item-card manager-card viewer-card";
      const top = document.createElement("div"); top.className = "item-top";
      const info = document.createElement("div");
      const title = document.createElement("h3"); title.textContent = row.name || "Pengakses Kas";
      const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = "Pengakses Web · hanya lihat";
      info.append(title, meta); top.appendChild(info);
      const badge = document.createElement("span"); badge.className = "role-pill viewer-role"; badge.textContent = "Viewer"; top.appendChild(badge);
      card.appendChild(top);
      if (canEdit) {
        const actions = document.createElement("div"); actions.className = "item-actions";
        actions.append(button("Hapus akses", "danger-soft", () => removeKasViewer(row)));
        card.appendChild(actions);
      }
      viewerList.appendChild(card);
    }

    const manager = data.pengelola || {};
    const rows = [manager.owner, ...(manager.admins || [])].filter(Boolean);
    if (!rows.length) list.appendChild(emptyBox("Belum ada data pengelola."));
    for (const row of rows) {
      const card = document.createElement("article"); card.className = "item-card manager-card";
      const top = document.createElement("div"); top.className = "item-top";
      const info = document.createElement("div");
      const title = document.createElement("h3"); title.textContent = row.name || (row.role === "owner" ? "Owner" : "Admin");
      const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = row.role === "owner" ? "Owner Kas · otomatis dapat melihat Web Kas privat" : "Admin Kas · otomatis dapat melihat Web Kas privat";
      info.append(title, meta); top.appendChild(info);
      if (row.role === "owner") {
        const badge = document.createElement("span"); badge.className = "role-pill manager-role"; badge.textContent = "Owner"; top.appendChild(badge);
      }
      card.appendChild(top);
      if (canEdit && row.role === "admin") {
        const actions = document.createElement("div"); actions.className = "item-actions";
        actions.append(button("Hapus Admin", "danger-soft", () => removeKasManager(row)));
        card.appendChild(actions);
      }
      list.appendChild(card);
    }
  }

  function openKasManagerDialog() {
    $("kas-manager-form").reset();
    setStatus($("kas-manager-status"));
    $("kas-manager-dialog").showModal();
  }

  async function removeKasManager(row) {
    if (!confirm(`Hapus ${row.name || "Admin"} dari Admin Kas?`)) return;
    await api(`/api/kas/${encodeURIComponent(activeKas)}/pengelola/admin/${encodeURIComponent(row.id)}`, { method: "DELETE", body: "{}" });
    await loadKasManagers();
  }

  async function saveKasWebAccess() {
    const visibility = $("kas-web-visibility").value;
    const control = $("kas-web-access-save");
    const original = control.textContent;
    control.disabled = true;
    control.textContent = "Menyimpan…";
    try {
      await api(`/api/kas/${encodeURIComponent(activeKas)}/web-access`, { method: "PUT", body: JSON.stringify({ visibility }) });
      await loadKasManagers();
      await loadKas(activeKas);
    } catch (error) {
      alert(error.message);
    } finally {
      control.disabled = false;
      control.textContent = original;
    }
  }

  function openKasViewerDialog() {
    $("kas-viewer-form").reset();
    setStatus($("kas-viewer-status"));
    $("kas-viewer-dialog").showModal();
  }

  async function removeKasViewer(row) {
    if (!confirm(`Hapus akses lihat Web Kas untuk ${row.name || "pengguna ini"}?`)) return;
    await api(`/api/kas/${encodeURIComponent(activeKas)}/web-access/viewer/${encodeURIComponent(row.id)}`, { method: "DELETE", body: "{}" });
    await loadKasManagers();
  }

  async function submitKasViewer(event) {
    event.preventDefault();
    setStatus($("kas-viewer-status"), "Menambahkan pengakses…");
    try {
      await api(`/api/kas/${encodeURIComponent(activeKas)}/web-access/viewer`, {
        method: "POST",
        body: JSON.stringify({ phone: $("kas-viewer-phone").value.trim(), name: $("kas-viewer-name").value.trim() })
      });
      $("kas-viewer-dialog").close();
      await loadKasManagers();
    } catch (error) {
      setStatus($("kas-viewer-status"), error.message, "error");
    }
  }

  function renderKasCategories() {
    if (!activeKasDetail) return;
    const isOwner = activeKasDetail.role === "owner";
    $("kas-category-add").hidden = !isOwner;
    $("kas-category-owner-note").hidden = isOwner;
    const renderType = (type, listId, countId) => {
      const rows = kasCategoryRows(type, true);
      $(countId).textContent = String(rows.filter(row => row.aktif !== false).length);
      const list = $(listId); list.replaceChildren();
      rows.forEach((row, index) => {
        const card = document.createElement("div"); card.className = `category-row${row.aktif === false ? " category-inactive" : ""}`;
        const info = document.createElement("div"); info.className = "category-copy";
        const label = document.createElement("strong"); label.textContent = row.nama;
        const meta = document.createElement("span"); meta.textContent = `${index + 1}. ${row.id}${row.bawaan ? " · bawaan" : " · tambahan"}${row.aktif === false ? " · nonaktif" : ""}`;
        info.append(label, meta); card.appendChild(info);
        if (isOwner) {
          const actions = document.createElement("div"); actions.className = "category-actions";
          const up = button("↑", "ghost compact category-order", () => moveKasCategory(type, index, -1));
          const down = button("↓", "ghost compact category-order", () => moveKasCategory(type, index, 1));
          up.disabled = index === 0;
          down.disabled = index === rows.length - 1;
          up.title = "Naikkan posisi";
          down.title = "Turunkan posisi";
          actions.append(up, down, button("Edit", "ghost compact", () => openKasCategoryDialog(type, row)), button(row.aktif === false ? "Aktifkan" : "Nonaktifkan", row.aktif === false ? "success-soft compact" : "danger-soft compact", () => toggleKasCategory(type, row)));
          card.appendChild(actions);
        }
        list.appendChild(card);
      });
    };
    renderType("masuk", "kas-category-in-list", "kas-category-in-count");
    renderType("keluar", "kas-category-out-list", "kas-category-out-count");
  }

  async function moveKasCategory(type, index, direction) {
    const rows = kasCategoryRows(type, true);
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    const ids = rows.map(row => row.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await api(`/api/kas/${encodeURIComponent(activeKas)}/kategori/${type}/urutan`, { method: "PUT", body: JSON.stringify({ ids }) });
    await loadKas(activeKas);
    setKasTab("kategori", false);
  }

  function categoryDefaultLabel(id) {
    return String(id || "").split(/([ /&.-]+)/).map(part => /[a-z0-9]/i.test(part) ? part.charAt(0).toUpperCase() + part.slice(1) : part).join("");
  }

  function openKasCategoryDialog(type = "keluar", row = null) {
    kasCategoryEditing = row ? { type, row } : null;
    $("kas-category-form").reset(); setStatus($("kas-category-status"));
    $("kas-category-dialog-title").textContent = row ? "Edit kategori" : "Tambah kategori";
    $("kas-category-original-id").value = row?.id || "";
    $("kas-category-type").value = type;
    $("kas-category-type").disabled = Boolean(row);
    $("kas-category-id").value = row?.id || "";
    $("kas-category-id").disabled = Boolean(row);
    $("kas-category-label").value = row && row.nama !== categoryDefaultLabel(row.id) ? row.nama : "";
    $("kas-category-dialog").showModal();
  }

  async function toggleKasCategory(type, row) {
    const action = row.aktif === false ? "aktifkan" : "nonaktifkan";
    if (!confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} kategori ${row.nama}?`)) return;
    await api(`/api/kas/${encodeURIComponent(activeKas)}/kategori/${type}/${encodeURIComponent(row.id)}`, { method: "PUT", body: JSON.stringify({ aktif: row.aktif === false, nama: row.nama }) });
    await loadKas(activeKas); setKasTab("kategori", false);
  }

  function openKasCreate(type) {
    $("tx-form").reset();
    kasEditingTimestamp = 0;
    kasPendingScrollY = null;
    kasPendingFocusRef = "";
    $("tx-ref").value = "";
    $("form-mode").textContent = type === "masuk" ? "Pemasukan" : "Pengeluaran";
    $("form-title").textContent = type === "masuk" ? "Tambah pemasukan" : "Tambah pengeluaran";
    $("tx-type").value = type;
    $("tx-type-wrap").hidden = true;
    $("tx-date").value = todayJakarta();
    $("edit-reason-wrap").hidden = true;
    updateKasCategories();
    setStatus($("form-status"));
    $("tx-dialog").showModal();
    setTimeout(() => $("tx-amount").focus(), 50);
  }

  function openKasEdit(tx) {
    $("tx-form").reset();
    kasEditingTimestamp = Number(tx?.tanggal) || 0;
    $("tx-ref").value = tx.nomor;
    $("form-mode").textContent = `Edit ${tx.nomor}`;
    $("form-title").textContent = tx.keterangan;
    $("tx-type").value = tx.jenis;
    $("tx-type-wrap").hidden = false;
    updateKasCategories();
    if (![...$("tx-category").options].some(opt => opt.value === tx.kategori)) { const opt = document.createElement("option"); opt.value = tx.kategori; opt.textContent = tx.kategoriNama || tx.kategori; $("tx-category").appendChild(opt); }
    $("tx-category").value = tx.kategori;
    $("tx-amount").value = formatNominalText(tx.nominal);
    $("tx-description").value = tx.keteranganDasar || tx.keterangan || "";
    $("tx-variant").value = tx.varian || "";
    $("tx-note").value = tx.catatan || "";
    $("tx-tags").value = (tx.label || []).map(x => `#${x}`).join(" ");
    $("tx-date").value = timestampToDate(tx.tanggal);
    $("edit-reason-wrap").hidden = false;
    setStatus($("form-status"));
    $("tx-dialog").showModal();
  }

  async function deleteKasTx(tx) {
    const reason = prompt(`Hapus transaksi ${tx.nomor} — ${tx.keterangan}?\n\nAlasan:`, "Dihapus melalui Web PROxyz");
    if (reason === null) return;
    if (!reason.trim()) return alert("Alasan hapus wajib diisi.");
    await api(`/api/kas/${encodeURIComponent(activeKas)}/transaksi/${encodeURIComponent(tx.nomor)}`, { method: "DELETE", body: JSON.stringify({ alasan: reason.trim() }) });
    await loadKas(activeKas);
  }

  function evidenceBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const value = String(reader.result || "");
        resolve(value.includes(",") ? value.slice(value.indexOf(",") + 1) : value);
      };
      reader.onerror = () => reject(new Error("Foto tidak dapat dibaca."));
      reader.readAsDataURL(blob);
    });
  }

  async function prepareEvidenceFile(file) {
    if (!file || !String(file.type || "").startsWith("image/")) throw new Error("Pilih file gambar.");
    const MAX_DIMENSION = 1800;
    const QUALITY = 0.84;

    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close?.();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", QUALITY));
      if (!blob) throw new Error("Kompresi gagal.");
      if (blob.size > 5 * 1024 * 1024) throw new Error("Foto masih terlalu besar setelah diproses.");
      return { name: String(file.name || "foto.jpg").replace(/\.[^.]+$/, "") + ".jpg", mimeType: "image/jpeg", width, height, data: await evidenceBase64(blob) };
    } catch (error) {
      if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name}: lebih dari 5 MB dan tidak dapat diperkecil.`);
      return { name: file.name || "foto", mimeType: file.type || "image/jpeg", width: 0, height: 0, data: await evidenceBase64(file) };
    }
  }

  async function openEvidence(tx) {
    activeEvidenceTx = tx;
    $("evidence-title").textContent = `Transaksi ${tx.nomor}`;
    $("evidence-subtitle").textContent = `${tx.keterangan} · ${rupiah.format(tx.nominal)}`;
    $("evidence-files").value = "";
    setStatus($("evidence-status"));
    $("evidence-dialog").showModal();
    await loadEvidence();
  }

  async function loadEvidence() {
    if (!activeKas || !activeEvidenceTx) return;
    const data = await api(`/api/kas/${encodeURIComponent(activeKas)}/transaksi/${encodeURIComponent(activeEvidenceTx.nomor)}/bukti`);
    evidenceRows = data.bukti || [];
    activeEvidenceTx.buktiCount = evidenceRows.length;
    renderEvidence();
  }

  function renderEvidence() {
    const list = $("evidence-list");
    list.replaceChildren();
    $("evidence-count").textContent = `${evidenceRows.length} bukti`;
    if (!evidenceRows.length) { list.appendChild(emptyBox("Belum ada bukti transaksi.")); return; }

    for (const row of evidenceRows) {
      const card = document.createElement("article"); card.className = "evidence-card";
      const link = document.createElement("a"); link.href = row.url; link.target = "_blank"; link.rel = "noopener"; link.className = "evidence-thumb-link";
      const img = document.createElement("img"); img.src = row.url; img.alt = row.id; img.loading = "lazy"; img.className = "evidence-thumb";
      link.appendChild(img); card.appendChild(link);
      const body = document.createElement("div"); body.className = "evidence-card-body";
      const title = document.createElement("strong"); title.textContent = row.id;
      const meta = document.createElement("span"); meta.textContent = `${row.uploaderName || "Pengguna"} · ${row.createdAt ? dateTimeFmt.format(new Date(row.createdAt)) : ""}`;
      const remove = button("Hapus", "danger-soft evidence-delete", () => deleteEvidence(row));
      body.append(title, meta, remove); card.appendChild(body); list.appendChild(card);
    }
  }

  async function uploadEvidence() {
    if (!activeEvidenceTx) return;
    const files = [...($("evidence-files").files || [])];
    if (!files.length) return setStatus($("evidence-status"), "Pilih foto terlebih dahulu.", "error");
    if (files.length > 10) return setStatus($("evidence-status"), "Maksimal 10 foto sekali upload.", "error");

    const uploadButton = $("upload-evidence");
    uploadButton.disabled = true;
    setStatus($("evidence-status"), `Menyiapkan ${files.length} foto…`);
    try {
      const prepared = [];
      for (let i = 0; i < files.length; i++) {
        setStatus($("evidence-status"), `Memproses foto ${i + 1}/${files.length}…`);
        prepared.push(await prepareEvidenceFile(files[i]));
      }
      setStatus($("evidence-status"), "Mengunggah ke penyimpanan…");
      const result = await api(`/api/kas/${encodeURIComponent(activeKas)}/transaksi/${encodeURIComponent(activeEvidenceTx.nomor)}/bukti`, { method: "POST", body: JSON.stringify({ files: prepared }) });
      const notes = [];
      if (result.saved?.length) notes.push(`${result.saved.length} foto tersimpan`);
      if (result.duplicate) notes.push(`${result.duplicate} duplikat dilewati`);
      if (result.failed) notes.push(`${result.failed} gagal`);
      setStatus($("evidence-status"), notes.join(" · ") || "Selesai.", result.failed ? "error" : "success");
      $("evidence-files").value = "";
      await loadEvidence();
      await loadKasTransactions(true);
    } catch (error) {
      setStatus($("evidence-status"), error.message, "error");
    } finally {
      uploadButton.disabled = false;
    }
  }

  async function deleteEvidence(row) {
    if (!activeEvidenceTx || !confirm(`Hapus ${row.id} dari Transaksi ${activeEvidenceTx.nomor}?\n\nFile bukti juga akan dihapus dari penyimpanan Galeri.`)) return;
    try {
      await api(`/api/kas/${encodeURIComponent(activeKas)}/transaksi/${encodeURIComponent(activeEvidenceTx.nomor)}/bukti/${encodeURIComponent(row.id)}`, { method: "DELETE", body: "{}" });
      await loadEvidence();
      await loadKasTransactions(true);
    } catch (error) { showError(error); }
  }


  async function submitKasSchedule(event) {
    event.preventDefault();
    const ref = $("kas-schedule-id").value;
    const nominal = parseNominalText($("kas-schedule-amount").value);
    if (!nominal) return setStatus($("kas-schedule-status"), "Nominal belum valid.", "error");
    setStatus($("kas-schedule-status"), "Menyimpan…");
    try {
      const payload = {
        nama: $("kas-schedule-name").value.trim(),
        nominal,
        frekuensi: $("kas-schedule-frequency").value,
        mulai: dateToTimestamp($("kas-schedule-start").value),
        kategori: $("kas-schedule-category").value,
        catatan: $("kas-schedule-note").value.trim(),
        label: []
      };
      await api(ref ? `/api/kas/${encodeURIComponent(activeKas)}/jadwal/${encodeURIComponent(ref)}` : `/api/kas/${encodeURIComponent(activeKas)}/jadwal`, { method: ref ? "PUT" : "POST", body: JSON.stringify(payload) });
      $("kas-schedule-dialog").close();
      kasScheduleEditing = null;
      await loadKasSchedules();
    } catch (error) { setStatus($("kas-schedule-status"), error.message, "error"); }
  }

  async function submitKasManager(event) {
    event.preventDefault();
    setStatus($("kas-manager-status"), "Menambahkan Admin…");
    try {
      await api(`/api/kas/${encodeURIComponent(activeKas)}/pengelola/admin`, {
        method: "POST",
        body: JSON.stringify({ phone: $("kas-manager-phone").value.trim(), name: $("kas-manager-name").value.trim() })
      });
      $("kas-manager-dialog").close();
      await loadKasManagers();
    } catch (error) { setStatus($("kas-manager-status"), error.message, "error"); }
  }

  async function submitKasCategory(event) {
    event.preventDefault();
    setStatus($("kas-category-status"), "Menyimpan…");
    try {
      const original = $("kas-category-original-id").value;
      const type = kasCategoryEditing?.type || $("kas-category-type").value;
      const payload = { jenis: type, id: original || $("kas-category-id").value.trim().toLowerCase(), nama: $("kas-category-label").value.trim(), aktif: kasCategoryEditing?.row?.aktif !== false };
      if (original) await api(`/api/kas/${encodeURIComponent(activeKas)}/kategori/${type}/${encodeURIComponent(original)}`, { method: "PUT", body: JSON.stringify(payload) });
      else await api(`/api/kas/${encodeURIComponent(activeKas)}/kategori`, { method: "POST", body: JSON.stringify(payload) });
      $("kas-category-dialog").close(); kasCategoryEditing = null; await loadKas(activeKas); setKasTab("kategori", false);
    } catch (error) { setStatus($("kas-category-status"), error.message, "error"); }
  }

  // ---------- BERTUNAS ----------
  const BT_ALL_CROPS = "__all__";

  function btSelectedSeason() {
    return $("bt-season").value || btDetail?.activeSeasonId || "";
  }

  function btCurrentSeason() {
    const id = btSelectedSeason();
    return (btDetail?.seasons || []).find(row => row.id === id) || btDetail?.seasons?.[0] || null;
  }

  function btCurrentCrop() {
    if (btCropScope === BT_ALL_CROPS) return null;
    return (btCurrentSeason()?.crops || []).find(row => row.id === btCropScope) || null;
  }

  function btIsAllCrops() {
    return btCropScope === BT_ALL_CROPS;
  }

  function btDayDiff(fromDate, toDate) {
    const from = String(fromDate || "").trim();
    const to = String(toDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
    const a = Date.parse(`${from}T00:00:00Z`);
    const b = Date.parse(`${to}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }

  function btHstForDate(plantingDate, date) {
    return btDayDiff(plantingDate, date);
  }

  function btHstLabel(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
    return `${Number(value)} HST`;
  }

  function btCropCurrentHst(crop) {
    return crop?.plantingDate ? btHstForDate(crop.plantingDate, todayJakarta()) : null;
  }

  function btScheduleHst(row) {
    if (row?.targetHst !== null && row?.targetHst !== undefined && Number.isFinite(Number(row.targetHst))) {
      return Number(row.targetHst);
    }
    if (row?.plantingDate && row?.targetDate) {
      return btHstForDate(row.plantingDate, row.targetDate);
    }
    return null;
  }

  function btQuery() {
    const q = new URLSearchParams();
    const season = btSelectedSeason();
    if (season) q.set("season", season);
    if (btIsAllCrops()) q.set("allCrops", "1");
    else if (btCropScope) q.set("crop", btCropScope);
    return q.toString();
  }

  function btRowContextBody(row = null) {
    return {
      seasonId: String(row?.seasonId || btSelectedSeason() || ""),
      cropId: row && Object.prototype.hasOwnProperty.call(row, "cropId")
        ? String(row.cropId || "")
        : (btIsAllCrops() ? "" : String(btCropScope || ""))
    };
  }

  function btScopeLabel() {
    const season = btCurrentSeason();
    if (!season) return "Belum ada Musim Tanam";
    const crop = btCurrentCrop();
    if (!crop) return `Semua tanaman · ${season.nama}`;
    const hst = btCropCurrentHst(crop);
    return `${crop.komoditas} · Tanaman ${crop.id}${hst === null ? "" : ` · ${btHstLabel(hst)}`}`;
  }

  async function loadBertunas(id, preserve = false) {
    activeBertunas = id;
    $("bertunas-select").value = id;
    const previousSeason = preserve ? $("bt-season").value : "";
    const previousScope = preserve ? btCropScope : BT_ALL_CROPS;
    const q = new URLSearchParams();
    if (previousSeason) q.set("season", previousSeason);
    if (previousScope === BT_ALL_CROPS) q.set("allCrops", "1");
    else if (previousScope) q.set("crop", previousScope);
    if (!q.has("allCrops") && !q.has("crop")) q.set("allCrops", "1");

    const data = await api(`/api/bertunas/${encodeURIComponent(id)}?${q}`);
    btDetail = data.bertunas;
    btCropScope = previousScope || BT_ALL_CROPS;
    renderBertunasContext();
    await loadBertunasLists();
    $("bertunas-content").hidden = false;
    activeBtTab = "aktivitas";
    setBtTab("aktivitas", { render: false });
  }

  function renderBertunasContext() {
    $("bt-name").textContent = btDetail.nama;
    $("bt-place").textContent = [btDetail.lokasi, btDetail.luas].filter(Boolean).join(" · ");
    $("bt-role").textContent = btDetail.role;

    const seasonSelect = $("bt-season");
    const wantedSeason = btDetail.activeSeasonId || seasonSelect.value;
    seasonSelect.replaceChildren();
    for (const season of btDetail.seasons || []) {
      const option = document.createElement("option");
      option.value = season.id;
      option.textContent = `${season.nama} · ${season.status}`;
      seasonSelect.appendChild(option);
    }
    seasonSelect.value = wantedSeason || (btDetail.seasons?.[0]?.id || "");

    const season = btCurrentSeason();
    if (btCropScope !== BT_ALL_CROPS && !(season?.crops || []).some(row => row.id === btCropScope)) {
      btCropScope = BT_ALL_CROPS;
    }

    const cropSelect = $("bt-crop");
    cropSelect.replaceChildren();
    const allOption = document.createElement("option");
    allOption.value = BT_ALL_CROPS;
    allOption.textContent = "Semua tanaman";
    cropSelect.appendChild(allOption);
    for (const crop of season?.crops || []) {
      const option = document.createElement("option");
      option.value = crop.id;
      option.textContent = `${crop.komoditas} · ${crop.id}`;
      cropSelect.appendChild(option);
    }
    cropSelect.value = btCropScope;

    const scopeSummary = btIsAllCrops()
      ? (btDetail.summary || {})
      : (btDetail.cropSummary || btCurrentCrop()?.summary || {});
    $("bt-expense").textContent = rupiah.format(scopeSummary.expense || 0);
    $("bt-revenue").textContent = rupiah.format(scopeSummary.revenue ?? scopeSummary.harvestRevenue ?? 0);
    $("bt-profit").textContent = rupiah.format(scopeSummary.profit ?? scopeSummary.profitBeforeShared ?? 0);
    $("bt-weight").textContent = `${number.format(scopeSummary.weightKg || 0)} kg`;
    $("bt-scope-label").textContent = btScopeLabel();
    renderBtCropOverview();
  }

  function makeBtCropCard({ id, title, subtitle, active, summary = {}, scheduleSummary = {}, activityCount = 0, all = false, hst = null, crop = null }) {
    const wrapper = document.createElement("div");
    wrapper.className = `crop-card-wrap${all ? " crop-card-wrap-all" : ""}`;
    const card = document.createElement("button");
    card.type = "button";
    card.className = `crop-card${active ? " active" : ""}${all ? " crop-card-all" : ""}${crop?.status === "arsip" ? " is-archived" : ""}`;
    const top = document.createElement("div");
    top.className = "crop-card-top";
    const names = document.createElement("div");
    const name = document.createElement("strong"); name.textContent = title;
    const meta = document.createElement("span"); meta.textContent = subtitle;
    names.append(name, meta);
    const trailing = document.createElement("div"); trailing.className = "crop-card-trailing";
    const badge = document.createElement("span"); badge.className = "crop-status";
    badge.textContent = crop?.status === "arsip" ? "Diarsipkan" : (active ? "Dilihat" : (all ? "Semua" : "Buka"));
    trailing.appendChild(badge);
    if (!all && hst !== null && crop?.status !== "arsip") {
      const h = document.createElement("span"); h.className = "crop-hst-orb";
      const hb = document.createElement("b"); hb.textContent = number.format(hst);
      const hs = document.createElement("small"); hs.textContent = "HST";
      h.append(hb, hs); trailing.appendChild(h);
    }
    top.append(names, trailing);
    const stats = document.createElement("div"); stats.className = "crop-card-stats";
    for (const [label, value] of [["Biaya", rupiah.format(summary.expense || 0)], ["Hasil", rupiah.format(summary.revenue ?? summary.harvestRevenue ?? 0)]]) {
      const item = document.createElement("span");
      const small = document.createElement("small"); small.textContent = label;
      const strong = document.createElement("b"); strong.textContent = value;
      item.append(small, strong); stats.appendChild(item);
    }
    const foot = document.createElement("div"); foot.className = "crop-card-foot";
    const pending = Number(scheduleSummary.pending || 0), overdue = Number(scheduleSummary.overdue || 0);
    foot.textContent = all ? `${activityCount} tanaman · ${pending} jadwal aktif${overdue ? ` · ${overdue} terlambat` : ""}` : `${activityCount} aktivitas · ${pending} jadwal aktif${overdue ? ` · ${overdue} terlambat` : ""}`;
    card.append(top, stats, foot);
    card.addEventListener("click", async () => {
      if (btCropScope === id) return;
      btCropScope = id;
      try { await reloadBertunasForContext(); } catch (error) { showError(error); }
    });
    wrapper.appendChild(card);
    if (!all && crop) {
      const actions = document.createElement("div"); actions.className = "crop-card-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "ghost compact"; edit.textContent = "Edit";
      edit.disabled = btCurrentSeason()?.status === "selesai";
      edit.addEventListener("click", () => openBtManage("crop-edit", crop));
      const archive = document.createElement("button"); archive.type = "button"; archive.className = crop.status === "arsip" ? "ghost compact" : "danger-soft compact";
      archive.textContent = crop.status === "arsip" ? "Pulihkan" : "Arsipkan";
      archive.disabled = btCurrentSeason()?.status === "selesai";
      archive.addEventListener("click", () => archiveBtCrop(crop));
      actions.append(edit, archive);
      if (btDetail.role === "owner") {
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "danger-soft compact"; remove.textContent = "Hapus";
        remove.disabled = btCurrentSeason()?.status === "selesai";
        remove.title = "Hapus permanen hanya jika tanaman belum memiliki riwayat";
        remove.addEventListener("click", () => deleteBtCrop(crop));
        actions.appendChild(remove);
      }
      wrapper.appendChild(actions);
    }
    return wrapper;
  }

  function renderBtCropOverview() {
    const grid = $("bt-crop-grid");
    grid.replaceChildren();
    const season = btCurrentSeason();
    const crops = season?.crops || [];
    const seasonSummary = btDetail.summary || {};
    grid.appendChild(makeBtCropCard({
      id: BT_ALL_CROPS,
      title: "Semua tanaman",
      subtitle: `${crops.length} tanaman · ${season?.nama || "Musim Tanam"}`,
      active: btIsAllCrops(),
      summary: seasonSummary,
      scheduleSummary: btDetail.scheduleSummary || {},
      activityCount: crops.length,
      all: true
    }));
    for (const crop of crops) {
      const currentHst = btCropCurrentHst(crop);
      const planting = crop.plantingDate ? ` · tanam ${crop.plantingDate}` : " · belum ditanam";
      grid.appendChild(makeBtCropCard({
        id: crop.id,
        title: crop.komoditas,
        subtitle: `Tanaman ${crop.id} · ${crop.status}${planting}`,
        active: btCropScope === crop.id,
        summary: crop.summary || {},
        scheduleSummary: crop.scheduleSummary || {},
        activityCount: Number(crop.activityCount || 0), hst: currentHst, crop
      }));
    }
    if (!crops.length) grid.appendChild(emptyBox("Belum ada tanaman pada Musim Tanam ini."));
    const owner = btDetail.role === "owner";
    const closed = season?.status === "selesai";
    $("bt-season-new").hidden = !owner;
    $("bt-season-finish").hidden = !owner || closed;
    $("bt-season-reopen").hidden = !owner || !closed;
    $("bt-crop-new").hidden = closed;
    $("bt-crop-new").disabled = closed;
  }

  async function reloadBertunasForContext({ resetCrop = false } = {}) {
    if (resetCrop) btCropScope = BT_ALL_CROPS;
    const q = new URLSearchParams();
    const season = $("bt-season").value;
    if (season) q.set("season", season);
    if (btIsAllCrops()) q.set("allCrops", "1");
    else q.set("crop", btCropScope);
    const data = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}?${q}`);
    btDetail = data.bertunas;
    renderBertunasContext();
    await loadBertunasLists();
    setBtTab(activeBtTab, { render: true });
  }

  async function loadBertunasLists() {
    const q = btQuery();
    const [tx, act, sch] = await Promise.all([
      api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/transaksi?${q}`),
      api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/aktivitas?${q}`),
      api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/jadwal?${q}`)
    ]);
    btTransactions = tx.transaksi || [];
    btActivities = act.aktivitas || [];
    btSchedules = sch.jadwal || [];
    $("bt-tx-count").textContent = `${btTransactions.length} data`;
    $("bt-activity-count").textContent = `${btActivities.length} aktivitas`;
    $("bt-schedule-count").textContent = `${btSchedules.length} jadwal`;
    renderBtTransactions();
    renderBtActivities();
    renderBtSchedules();
  }

  function renderBtTransactions() {
    const list = $("bt-transactions"); list.replaceChildren();
    if (!btTransactions.length) list.appendChild(emptyBox("Belum ada transaksi pada lingkup ini."));
    for (const row of btTransactions) {
      const card = document.createElement("article"); card.className = "item-card";
      const titleText = row.type === "harvest" ? `${row.ref} · Panen ${number.format(row.weightKg)} kg` : `${row.ref} · ${row.description || row.sourceName || row.category || row.type}`;
      const top = document.createElement("div"); top.className = "item-top";
      const left = document.createElement("div"); const title = document.createElement("h3"); title.textContent = titleText; const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = `${row.date || ""} · ${row.cropName || "Umum / Lahan"}`; left.append(title, meta);
      const amount = document.createElement("div"); amount.className = `amount ${row.type === "harvest" || row.type === "income" ? "in" : "out"}`; amount.textContent = rupiah.format(row.amount || 0); top.append(left, amount); card.appendChild(top);
      if (row.note) { const n = document.createElement("div"); n.className = "item-meta"; n.style.marginTop = "6px"; n.textContent = row.note; card.appendChild(n); }
      const actions = document.createElement("div"); actions.className = "item-actions"; actions.append(button("Edit", "ghost", () => openBtEdit("transaksi", row)), button("Hapus", "danger-soft", () => deleteBt("transaksi", row))); card.appendChild(actions); list.appendChild(card);
    }
  }

  function renderBtActivities() {
    const list = $("bt-activities"); list.replaceChildren();
    if (!btActivities.length) list.appendChild(emptyBox("Belum ada aktivitas budidaya."));
    for (const row of btActivities) {
      const card = document.createElement("article"); card.className = "item-card";
      const title = document.createElement("h3"); title.textContent = `${row.ref} · ${row.description}`;
      const meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = `${row.date || ""}${row.hst === null || row.hst === undefined ? "" : ` · ${row.hst} HST`} · ${row.category} · ${row.cropName || ""}`;
      card.append(title, meta);
      if (row.note) { const n = document.createElement("div"); n.className = "item-meta"; n.style.marginTop = "6px"; n.textContent = row.note; card.appendChild(n); }
      const actions = document.createElement("div"); actions.className = "item-actions"; actions.append(button("Edit", "ghost", () => openBtEdit("aktivitas", row)), button("Hapus", "danger-soft", () => deleteBt("aktivitas", row))); card.appendChild(actions); list.appendChild(card);
    }
  }

  function renderBtSchedules() {
    const list = $("bt-schedules"); list.replaceChildren();
    if (!btSchedules.length) list.appendChild(emptyBox("Belum ada jadwal."));
    for (const row of btSchedules) {
      const card = document.createElement("article"); card.className = "item-card";
      const title = document.createElement("h3"); title.textContent = `${row.ref} · ${row.description}`;
      const scheduleHst = btScheduleHst(row);
      const targetParts = [];
      if (scheduleHst !== null) targetParts.push(btHstLabel(scheduleHst));
      if (row.targetDate) targetParts.push(row.targetDate);
      const meta = document.createElement("div");
      meta.className = "item-meta";
      meta.textContent = `${targetParts.join(" · ")} · ${row.category} · ${row.cropName || ""} · ${row.status}`;
      card.append(title, meta);
      if (row.note) { const n = document.createElement("div"); n.className = "item-meta"; n.style.marginTop = "6px"; n.textContent = row.note; card.appendChild(n); }
      const actions = document.createElement("div"); actions.className = "item-actions";
      if (row.status !== "done") actions.append(button("Edit", "ghost", () => openBtEdit("jadwal", row)));
      if (row.status === "pending" || row.status === "late") actions.append(button("Selesai", "success-soft", () => btScheduleAction(row, "selesai")), button("Lewati", "ghost", () => btScheduleAction(row, "lewati")));
      if (row.status === "skipped") actions.append(button("Aktifkan", "success-soft", () => btScheduleAction(row, "aktifkan")));
      if (row.status !== "done") actions.append(button("Hapus", "danger-soft", () => deleteBt("jadwal", row)));
      card.appendChild(actions); list.appendChild(card);
    }
  }

  function fieldHtml(name, label, type = "text", options = []) {
    const wrap = document.createElement("label"); wrap.textContent = label;
    let input;
    if (type === "select") {
      input = document.createElement("select");
      for (const item of options) {
        const value = typeof item === "object" ? item.value : item;
        const labelText = typeof item === "object" ? item.label : item;
        const option = document.createElement("option"); option.value = value; option.textContent = labelText; input.appendChild(option);
      }
    } else if (type === "textarea") { input = document.createElement("textarea"); input.rows = 3; }
    else { input = document.createElement("input"); input.type = type; if (type === "number") input.inputMode = "decimal"; }
    input.id = `bt-field-${name}`; input.dataset.name = name; wrap.appendChild(input); return wrap;
  }

  function btMoneyPlus(name){const i=$("bt-field-"+name);if(!i)return;const r=document.createElement("div");r.className="bt-money-row";i.parentNode.insertBefore(r,i);r.appendChild(i);const b=document.createElement("button");b.type="button";b.className="ghost";b.textContent="+000";b.onclick=()=>{const d=String(i.value||"").replace(/\D/g,"");i.value=d?String(Number(d)*1000):"1000";};r.appendChild(b);}

  function btActiveCrops() {
    return (btCurrentSeason()?.crops || []).filter(crop => !["arsip", "selesai", "nonaktif"].includes(String(crop.status || "aktif")));
  }

  function btTargetCropOptions(type) {
    const crops = btActiveCrops();
    const rows = crops.map(crop => ({ value: crop.id, label: `${crop.komoditas} · Tanaman ${crop.id}` }));
    if (type === "expense") rows.unshift({ value: "__shared__", label: "Semua tanaman · biaya bersama" });
    else if (["activity", "schedule"].includes(type)) rows.unshift({ value: "__all__", label: "Semua tanaman" });
    else if (type === "harvest") rows.unshift({ value: "", label: "Pilih satu tanaman" });
    return rows;
  }

  function btDefaultTargetCrop(type) {
    const selected = btCurrentCrop();
    const selectedIsActive = selected && !["arsip", "selesai", "nonaktif"].includes(String(selected.status || "aktif"));
    if (selectedIsActive) return selected.id;
    if (type === "expense") return "__shared__";
    if (["activity", "schedule"].includes(type)) return "__all__";
    return "";
  }

  function btResolveTargetCrop(type, target) {
    const crops = btActiveCrops();
    const crop = crops.find(row => String(row.id) === String(target));
    if (type === "expense") {
      if (target === "__shared__") return { cropId: "", shared: true };
      if (!crop) throw new Error("Pilih tanaman atau Semua tanaman · biaya bersama.");
      return { cropId: crop.id, shared: false };
    }
    if (type === "harvest") {
      if (!crop) throw new Error("Panen harus dicatat untuk satu tanaman tertentu. Pilih tanaman terlebih dahulu.");
      return { cropId: crop.id, shared: false };
    }
    if (["activity", "schedule"].includes(type)) {
      if (target === "__all__") {
        if (!crops.length) throw new Error("Belum ada tanaman aktif untuk menerima data ini.");
        return { cropId: "", allCrops: true };
      }
      if (!crop) throw new Error("Pilih satu tanaman atau Semua tanaman.");
      return { cropId: crop.id, allCrops: false };
    }
    throw new Error("Jenis input tanaman tidak dikenal.");
  }

  function openBtCreate(type) {
    const crops = btActiveCrops();
    if (!crops.length && type !== "expense") return alert("Belum ada tanaman aktif untuk mencatat data ini.");
    btFormState = { mode: "create", type };
    const fields = $("bt-fields"); fields.replaceChildren();
    const catsA = btDetail.activityCategories || [];
    const catsE = btDetail.expenseCategories || [];
    const add = (...nodes) => nodes.forEach(node => fields.appendChild(node));
    add(fieldHtml("targetCrop","Tanaman","select",btTargetCropOptions(type)));
    if (type === "expense") { $("bt-form-title").textContent = "Tambah biaya"; add(fieldHtml("amount","Nominal","number"), fieldHtml("category","Kategori","select",catsE), fieldHtml("description","Keterangan"), fieldHtml("note","Catatan","textarea"), fieldHtml("date","Tanggal","date")); }
    if (type === "harvest") {
      $("bt-form-title").textContent = "Tambah panen";
      const weightField = fieldHtml("weight", "Berat (kg)", "text");
      const weightInput = weightField.querySelector("input");
      weightInput.inputMode = "decimal";
      weightInput.placeholder = "Contoh: 20,6";
      weightInput.autocomplete = "off";
      weightInput.required = true;
      weightInput.maxLength = 16;
      const weightHint = document.createElement("small");
      weightHint.className = "muted";
      weightHint.textContent = "Gunakan koma atau titik untuk desimal, misalnya 20,6.";
      weightField.appendChild(weightHint);
      add(weightField, fieldHtml("amount","Total penjualan","number"), fieldHtml("description","Keterangan"), fieldHtml("note","Catatan","textarea"), fieldHtml("date","Tanggal","date"));
    }
    if (type === "activity") { $("bt-form-title").textContent = "Tambah aktivitas"; add(fieldHtml("category","Kategori","select",catsA), fieldHtml("description","Kegiatan"), fieldHtml("note","Catatan","textarea"), fieldHtml("date","Tanggal","date"), fieldHtml("expenseRef","Nomor biaya terkait (opsional)")); }
    if (type === "schedule") { $("bt-form-title").textContent = "Tambah jadwal"; add(fieldHtml("category","Kategori","select",catsA), fieldHtml("description","Kegiatan"), fieldHtml("target","Target (contoh: 14 HST / 30-08-2026)"), fieldHtml("note","Catatan","textarea")); }
    const targetSelect = $("bt-field-targetCrop");
    if (targetSelect) {
      targetSelect.value = btDefaultTargetCrop(type);
      if (type === "harvest") targetSelect.required = true;
    }
    const date = $("bt-field-date"); if (date) date.value = todayJakarta(); if(type==="expense"||type==="harvest")btMoneyPlus("amount");
    $("bt-form-mode").textContent = btScopeLabel(); setStatus($("bt-form-status")); $("bt-dialog").showModal();
  }

  function btFieldCurrent(row, field) {
    const f = field.toLowerCase();
    if (["nominal","total"].includes(f)) return row.amount || "";
    if (f === "berat") return row.weightKg || "";
    if (f === "sumber") return row.sourceName || "";
    if (f === "kategori") return row.category || "";
    if (["keterangan","kegiatan","aktivitas"].includes(f)) return row.description || "";
    if (f === "catatan") return row.note || "";
    if (f === "tanggal") return row.date || "";
    if (f === "target") return row.targetDate || (row.targetHst ? `${row.targetHst} HST` : "");
    if (f.includes("biaya")) return row.expenseTransactionId || "";
    return "";
  }

  function openBtEdit(kind, row) {
    const fieldsAllowed = row.editableFields || [];
    if (!fieldsAllowed.length) return alert("Data ini tidak memiliki bagian yang dapat diedit.");
    btFormState = { mode: "edit", type: kind, row };
    $("bt-form-title").textContent = `Edit ${row.ref || "data"}`;
    $("bt-form-mode").textContent = row.cropName || btScopeLabel();
    const fields = $("bt-fields"); fields.replaceChildren();
    const select = fieldHtml("editField", "Bagian", "select", fieldsAllowed); fields.appendChild(select);
    const value = fieldHtml("editValue", "Nilai baru"); fields.appendChild(value);
    const sel = $("bt-field-editField"), input = $("bt-field-editValue");
    const sync = () => { input.value = btFieldCurrent(row, sel.value); };
    sel.addEventListener("change", sync); sync(); setStatus($("bt-form-status")); $("bt-dialog").showModal();
  }

  async function deleteBt(kind, row) {
    if (!confirm(`Hapus ${kind} ${row.ref || ""} dari ${row.cropName || "Bertunas"}?`)) return;
    const endpoint = kind === "transaksi" ? "transaksi" : kind === "aktivitas" ? "aktivitas" : "jadwal";
    await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/${endpoint}/${encodeURIComponent(row.ref || row.nomor)}`, { method: "DELETE", body: JSON.stringify(btRowContextBody(row)) });
    await reloadBertunasForContext();
  }

  async function btScheduleAction(row, action) {
    if (action === "selesai" && !confirm(`Tandai ${row.ref} selesai hari ini?`)) return;
    await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/jadwal/${encodeURIComponent(row.ref || row.nomor)}/${action}`, { method: "POST", body: JSON.stringify({ ...btRowContextBody(row), date: "hari ini" }) });
    await reloadBertunasForContext();
  }


  // ---------- RISMA ----------
  async function loadRismaGroupCatalog() {
    const requestId = ++rismaGroupCatalogRequest;
    if (!rismaDetail) return;
    rismaGroupCatalogState = { loading:true, warning:"", live:false };
    renderRismaSimulationControls();
    renderRismaIntakeBoard();
    try {
      // Endpoint ini membaca daftar grup yang diikuti BOT, bukan grup tempat
      // akun admin pribadi menjadi anggota. Admin RISMA juga boleh membaca katalog.
      const data = await api("/api/risma/groups", { timeoutMs:9000 });
      if (requestId !== rismaGroupCatalogRequest) return;
      rismaGroupCatalog = Array.isArray(data.groups) ? data.groups : [];
      rismaGroupCatalogState = {
        loading:false,
        warning:String(data.warning || ""),
        live:Boolean(data.liveCatalogAvailable),
        connected:Boolean(data.connected),
        count:Number(data.count || data.groups?.length || 0),
        cachedCount:Number(data.cachedCount || 0),
        diagnostics:data.diagnostics || null
      };
    } catch (error) {
      if (requestId !== rismaGroupCatalogRequest) return;
      console.warn("[RISMA] Katalog grup bot tidak dapat dimuat:", error?.message || error);
      rismaGroupCatalog = [];
      rismaGroupCatalogState = { loading:false, warning:error?.message || "Daftar grup belum tersedia. Periksa koneksi WhatsApp lalu muat ulang.", live:false, connected:false, count:rismaGroupCatalog.length, cachedCount:rismaGroupCatalog.length };
    }
    renderRismaSimulationControls();
    renderRismaIntakeBoard();
  }

  async function loadRisma() {
    const data = await api("/api/risma");
    rismaDetail = data.risma;
    // Jangan menahan seluruh dashboard saat Baileys sedang mengambil katalog grup.
    renderRisma();
    void loadRismaGroupCatalog();
  }

  function rismaGroupOptions({ simulation = false, intake = false } = {}) {
    const production = new Set(rismaDetail?.productionGroupIds || []);
    const simGroup = String(rismaDetail?.simulationGroupId || "");
    return rismaGroupCatalog.filter(row => {
      if (!row?.id || !String(row.id).endsWith("@g.us")) return false;
      if (simulation) return !production.has(row.id);
      if (intake) return rismaDetail?.activePeriod?.isSimulation ? row.id === simGroup : true;
      if (rismaDetail?.activePeriod?.isSimulation) return row.id === simGroup;
      return production.has(row.id);
    });
  }

  function fillRismaGroupSelect(select, selected, options, placeholder) {
    if (!select) return;
    const current = String(selected || "");
    select.replaceChildren(new Option(placeholder, ""));
    options.forEach(group => {
      const suffix = group.live ? " · terverifikasi" : " · tersimpan, perlu verifikasi";
      const label = `${group.nama || "Grup WhatsApp"}${group.participantCount ? ` · ${group.participantCount} anggota` : ""}${suffix}`;
      const option = new Option(label, group.id);
      option.disabled = !group.live && group.id !== current;
      select.appendChild(option);
    });
    if (current && ![...select.options].some(option => option.value === current)) {
      select.appendChild(new Option("Grup tersimpan (tidak terdeteksi saat ini)", current));
    }
    select.value = current && [...select.options].some(option => option.value === current) ? current : "";
    select.disabled = !options.length && !current;
  }

  function renderRismaDashboard() {
    const period = rismaDetail?.activePeriod;
    const weeks = Number(rismaDetail?.summary?.weeks || 0);
    const percent = Math.max(0, Math.min(100, Math.round(weeks / 4 * 100)));
    const percentEl = $("risma-season-percent");
    const bar = $("risma-season-progress-bar");
    if (percentEl) percentEl.textContent = `${percent}%`;
    if (bar) bar.style.width = `${percent}%`;
    const caption = $("risma-season-caption");
    if (caption) caption.textContent = period ? `${weeks}/4 minggu poin tersimpan · ${period.isSimulation ? "Mode latihan" : "Season aktif"}` : "Buat periode Ramadan untuk memulai program.";
    const host = $("risma-dashboard-quests");
    if (!host) return;
    host.replaceChildren();
    const couponPending = (rismaDetail?.summary?.couponBreakdown || []).reduce((sum, row) => sum + Number(row.pendingRecipients || 0), 0);
    const nextWeek = Math.min(4, weeks + 1);
    const quests = [
      { icon:"fa-star", title:weeks >= 4 ? "Poin mingguan lengkap" : `Input poin Minggu ${nextWeek}`, detail:weeks >= 4 ? "Seluruh minggu sudah tersimpan." : "Masukkan kehadiran peserta dan periksa nilai otomatis.", done:weeks >= 4, tab:"poin", action:weeks >= 4 ? "Lihat" : "Input" },
      { icon:"fa-book-quran", title:"Presensi Tadarus", detail:rismaTadarusData?.totalDays ? `${rismaTadarusData.totalDays} hari sudah direkap.` : "Catat kehadiran harian dari satu layar.", done:Boolean(rismaTadarusData?.totalDays), tab:"tadarus", action:"Buka" },
      { icon:"fa-ticket", title:"Distribusi kupon", detail:couponPending ? `${couponPending} penerima masih menunggu pembagian.` : "Periksa dan siapkan daftar kupon.", done:couponPending === 0 && Boolean(rismaDetail?.summary?.coupons), tab:"kupon", action:"Kelola" }
    ];
    let completed = 0;
    quests.forEach(quest => {
      if (quest.done) completed++;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `risma-quest-card${quest.done ? " is-done" : ""}`;
      button.dataset.rismaQuickTab = quest.tab;
      const icon = document.createElement("span");
      icon.className = "risma-quest-icon";
      icon.innerHTML = `<i class="fa-solid ${quest.icon}"></i>`;
      const copy = document.createElement("span");
      copy.className = "risma-quest-copy";
      const title = document.createElement("strong"); title.textContent = quest.title;
      const detail = document.createElement("small"); detail.textContent = quest.detail;
      copy.append(title, detail);
      const state = document.createElement("span"); state.className = "risma-quest-action"; state.textContent = quest.done ? "Selesai" : quest.action;
      button.append(icon, copy, state);
      host.appendChild(button);
    });
    const count = $("risma-mission-count");
    if (count) count.textContent = `${completed}/3`;
  }

  function activePeriodIsSimulation() {
    return Boolean(rismaDetail?.activePeriod?.isSimulation);
  }

  function renderRismaSimulationControls() {
    const select = $("risma-simulation-group");
    if (!select || !rismaDetail) return;
    const owner = rismaDetail.role === "owner";
    const saved = rismaDetail.simulationGroupId || "";
    const options = rismaGroupOptions({ simulation:true });
    const placeholder = rismaGroupCatalogState.loading
      ? "Memuat grup yang diikuti bot…"
      : options.length ? "Pilih grup khusus latihan…" : "Grup belum tersedia · muat ulang";
    fillRismaGroupSelect(select, saved, options, placeholder);
    const refresh = $("risma-simulation-group-refresh");
    if (refresh) refresh.disabled = rismaGroupCatalogState.loading || activePeriodIsSimulation();
    const catalogStatus = $("risma-simulation-group-catalog-status");
    if (catalogStatus) {
      catalogStatus.textContent = rismaGroupCatalogState.loading
        ? "Membaca grup yang diikuti bot PROxyz. Tampilan lain tetap bisa digunakan."
        : options.length
          ? `${options.filter(row => row.live).length} grup terverifikasi · ${options.length} dikenal${rismaGroupCatalogState.cachedCount ? ` · ${rismaGroupCatalogState.cachedCount} dari cache` : ""}.${rismaGroupCatalogState.warning ? ` ${rismaGroupCatalogState.warning}` : ""}`
          : `${rismaGroupCatalogState.warning || "Belum ada grup terbaca."} Status: WhatsApp ${rismaGroupCatalogState.connected ? "ONLINE" : "OFFLINE"}; katalog ${rismaGroupCatalogState.diagnostics?.groupFetchSupported ? "live tersedia" : "live tidak tersedia"}; cache ${rismaGroupCatalogState.cachedCount || 0}. Pastikan bot anggota grup, lalu tekan Muat ulang.`;
      catalogStatus.classList.toggle("is-warning", Boolean(rismaGroupCatalogState.warning || (!rismaGroupCatalogState.loading && !options.length)));
    }
    const active = Boolean(rismaDetail.activePeriod?.isSimulation);
    select.disabled = active || !owner;
    const saveGroup = $("risma-simulation-group-save");
    if (saveGroup) {
      const selectedGroup = options.find(row => row.id === select.value);
      saveGroup.hidden = !owner;
      saveGroup.disabled = active || !selectedGroup?.live;
    }
    $("risma-simulation-start").disabled = active || !saved;
    $("risma-simulation-seed").disabled = !active;
    $("risma-simulation-reset").disabled = !active;
    $("risma-simulation-end").disabled = !active || !owner;
    $("risma-simulation-end").hidden = !owner;
    const note = $("risma-owner-simulation-note");
    if (note) note.textContent = active
      ? `Latihan aktif. Semua perintah dan publikasi hanya menuju grup latihan. Admin boleh mengulang latihan; grup produksi tetap diblokir.`
      : saved ? (owner ? "Grup latihan terpilih. Mulai atau ulangi latihan; SOP akan dikirim hanya ke grup ini." : "Grup latihan sudah dipilih Owner. Anda dapat memulai atau mengulang latihan tanpa mengubah grup tujuan.")
        : (owner ? "Pilih satu grup WhatsApp khusus latihan terlebih dahulu. Jangan gunakan grup RISMA produksi." : "Owner perlu memilih grup latihan terlebih dahulu sebelum Admin dapat memulai simulasi.");
  }

  function renderRismaIntakeBoard() {
    if (!rismaDetail) return;
    const lists = rismaDetail.registrationLists || {};
    const simulation = Boolean(rismaDetail.activePeriod?.isSimulation);
    const options = rismaGroupOptions({ intake:true });
    ["ngaji", "jumat", "poin"].forEach(type => {
      const list = lists[type] || { open:false, groupId:"", entries:[] };
      fillRismaGroupSelect($(`risma-intake-group-${type}`), list.groupId, options,
        rismaGroupCatalogState.loading ? "Membaca grup bot…" : (simulation ? "Grup latihan saja…" : "Pilih grup WhatsApp…"));
      const status = $(`risma-intake-status-${type}`);
      if (status) { status.textContent = list.open ? "Terbuka" : "Tertutup"; status.classList.toggle("is-open", Boolean(list.open)); }
      const groupSelect = $(`risma-intake-group-${type}`);
      const selectedGroup = String(groupSelect?.value || "");
      if (groupSelect) groupSelect.disabled = Boolean(list.open) || rismaGroupCatalogState.loading || (!options.length && !list.groupId);
      const intakeGroupAllowed = !simulation || selectedGroup === String(rismaDetail.simulationGroupId || "");
      const toggle = $(`risma-intake-toggle-${type}`);
      if (toggle) { toggle.textContent = list.open ? "Tutup pendaftaran" : "Buka pendaftaran"; toggle.disabled = !intakeGroupAllowed; }
      const importButton = $(`risma-intake-import-${type}`);
      const pending = (list.entries || []).filter(row => row.status === "pending").length;
      if (importButton) importButton.disabled = !rismaDetail.activePeriod || !pending || (simulation && list.groupId !== String(rismaDetail.simulationGroupId || ""));
      const host = $(`risma-intake-list-${type}`);
      if (!host) return;
      host.replaceChildren();
      if (!(list.entries || []).length) {
        const empty = document.createElement("p"); empty.className = "risma-intake-empty"; empty.textContent = "Belum ada pendaftar."; host.appendChild(empty); return;
      }
      const selectAllLabel = document.createElement("label"); selectAllLabel.className = "risma-intake-select-all";
      const selectAll = document.createElement("input"); selectAll.type = "checkbox"; selectAll.dataset.intakeSelectAll = type; selectAll.setAttribute("aria-label", "Pilih semua pendaftar yang menunggu");
      const selectAllText = document.createElement("span"); selectAllText.textContent = "Pilih semua yang menunggu";
      selectAllLabel.append(selectAll, selectAllText); host.appendChild(selectAllLabel);
      selectAll.addEventListener("change", () => host.querySelectorAll("[data-intake-id]:not(:disabled)").forEach(input => { input.checked = selectAll.checked; }));
      const hasSimilar = type !== "poin" && (list.entries || []).some(row => row.status === "pending" && row.possibleDuplicateName);
      if (hasSimilar) {
        const allowLabel = document.createElement("label"); allowLabel.className = "risma-intake-allow-similar";
        const allow = document.createElement("input"); allow.type = "checkbox"; allow.dataset.intakeAllowSimilar = type;
        const allowText = document.createElement("span"); allowText.textContent = "Izinkan nama mirip setelah saya periksa";
        allowLabel.append(allow, allowText); host.appendChild(allowLabel);
      }
      (list.entries || []).slice().sort((a,b) => Number(b.submittedAt || 0) - Number(a.submittedAt || 0)).forEach(row => {
        const item = document.createElement("div"); item.className = `risma-intake-row${row.status === "imported" ? " is-imported" : ""}`;
        const check = document.createElement("input"); check.type = "checkbox"; check.dataset.intakeId = row.id; check.disabled = row.status !== "pending"; check.setAttribute("aria-label", `Pilih ${row.name}`);
        const copy = document.createElement("span"); copy.className = "risma-intake-copy";
        const name = document.createElement("strong"); name.textContent = row.name;
        const meta = document.createElement("small"); meta.textContent = `${row.senderName || "Anggota grup"} · ${row.status === "imported" ? "Sudah diimpor" : "Menunggu pemeriksaan"}${row.possibleDuplicateName ? ` · Periksa kemiripan: ${row.possibleDuplicateName}` : ""}`;
        copy.append(name, meta); item.append(check, copy);
        if (type !== "poin" && row.status === "pending") {
          const count = document.createElement("input"); count.type = "number"; count.min = "1"; count.max = String(rismaDetail.settings?.maxCouponsPerRecipient || 20); count.value = "1"; count.dataset.intakeCount = row.id; count.className = "risma-intake-count"; count.setAttribute("aria-label", `Jumlah kupon ${row.name}`); item.appendChild(count);
        }
        host.appendChild(item);
      });
    });
    const note = $("risma-intake-board")?.querySelector(".risma-intake-warning");
    if (note) note.textContent = simulation
      ? "Mode latihan: Owner dan Admin dapat membuka pendaftaran, memeriksa daftar, dan mengimpor hanya dari grup latihan."
      : "Owner dan Admin dapat mengelola pendaftaran. Pendaftar belum menjadi data RISMA sampai ditinjau dan diimpor.";
    const refresh = $("risma-intake-group-refresh");
    if (refresh) refresh.disabled = Boolean(rismaGroupCatalogState.loading);
    const status = $("risma-intake-catalog-status");
    if (status) status.textContent = rismaGroupCatalogState.loading
      ? "Membaca katalog grup yang diikuti bot…"
      : rismaGroupCatalogState.warning || (options.length ? `${options.filter(row => row.live).length} grup terverifikasi, ${options.length} grup dikenal.` : "Belum ada grup terbaca. Pastikan bot sudah bergabung dan WhatsApp ONLINE, lalu tekan Muat ulang.");
  }

  function switchRismaTab(tab) {
    const owner = rismaDetail?.role === "owner";
    const allowed = ["rank","poin","kupon","tadarus","publikasi","pengaturan","pengelola","log"];
    const previousTab = activeRismaTab;
    activeRismaTab = allowed.includes(tab) ? tab : "rank";
    if (activeRismaTab === "log" && !owner) activeRismaTab = "rank";
    document.querySelectorAll("[data-risma-tab]").forEach(el => el.classList.toggle("active", el.dataset.rismaTab === activeRismaTab));
    for (const name of allowed) $("risma-"+name+"-panel").hidden = name !== activeRismaTab;
    if ($("risma-game-board")) $("risma-game-board").hidden = activeRismaTab !== "rank";
    if (activeRismaTab === "log" && owner) loadRismaLogs().catch(error => setStatus($("risma-log-status"), error.message, "error"));
    if (activeRismaTab === "publikasi" && !rismaArchives.length) loadRismaArchives().catch(error => setStatus($("risma-archive-status"), error.message, "error"));
    // Jangan memanggil load Tadarus setiap renderRisma(). Render ulang sebelumnya
    // membuat request kedua yang dapat mengembalikan state lama dan menghapus
    // centang Khatam yang baru saja dipilih. Muat hanya saat benar-benar masuk tab.
    if (activeRismaTab === "tadarus" && (previousTab !== "tadarus" || !rismaTadarusData)) {
      loadRismaTadarus().catch(error => setStatus($("risma-tadarus-status"), error.message, "error"));
    }
  }

  function renderRisma() {
    if (!rismaDetail) return;
    const period = rismaDetail.activePeriod;
    const hasScores = Boolean((rismaDetail.scores || []).length);
    const owner = rismaDetail.role === "owner";
    const simulation = Boolean(period?.isSimulation);
    $("risma-name").textContent = rismaDetail.nama || "RISMA";
    $("risma-period").textContent = period ? `Ramadan ${period.hijriYear} H${simulation ? " · Simulasi" : ""}` : "Belum ada periode aktif";
    $("risma-role").textContent = rismaDetail.role || "admin";
    $("risma-participants").textContent = wholeNumber.format(rismaDetail.summary?.participants || 0);
    $("risma-weeks").textContent = `${rismaDetail.summary?.weeks || 0}/4`;
    $("risma-teams").textContent = wholeNumber.format(rismaDetail.summary?.teams || 0);
    renderRismaCouponSummaryCards();
    $("risma-total-points").textContent = `${number.format(rismaDetail.summary?.totalPoints || 0)} poin`;

    // Pengaturan season ditampilkan langsung di Beranda; Owner mengatur sandi, Admin dapat mengaktifkan.
    $("risma-period-new").hidden = true;
    $("risma-period-close").hidden = true;
    $("risma-manager-add").hidden = !owner;
    $("risma-log-tab").hidden = !owner;
    $("risma-owner-period-box").hidden = simulation;
    $("risma-period-launch-fields").hidden = Boolean(period);
    $("risma-owner-period-create").hidden = Boolean(period);
    $("risma-owner-period-close").hidden = !owner || !period || simulation;
    $("risma-owner-simulation-box").hidden = false;
    $("risma-manager-password-box").hidden = !owner;
    $("risma-signature-box").hidden = !owner;
    $("risma-period-history-box").hidden = !owner;
    $("risma-coupon-add").disabled = !period;
    if ($("risma-tadarus-fab-attendance")) $("risma-tadarus-fab-attendance").hidden = !period;
    $("risma-print-coupon-pdf").disabled = !period;
    if ($("risma-print-tarawih-attendance-pdf")) $("risma-print-tarawih-attendance-pdf").disabled = !period;

    // Simulasi tetap boleh mengirim ke grup agar alur bot dapat diuji end-to-end.
    // Backend mengarahkan seluruh publikasi simulasi hanya ke simulationGroupId
    // yang telah diverifikasi, dan menolak grup yang bertumpang tindih dengan grup produksi.
    const groupBlocked = false;
    $("risma-publish-rank-preview").disabled = !period || !hasScores;
    $("risma-publish-rank").disabled = !period || !hasScores || groupBlocked;
    $("risma-publish-rank-pdf").disabled = !period || !hasScores;
    $("risma-publish-rules-preview").disabled = !period;
    $("risma-publish-rules-send").disabled = !period || groupBlocked;
    $("risma-publish-rules-pdf").disabled = !period;
    for (const id of ["risma-publish-announce-send","risma-publish-invite-send"]) setDisabled(id, groupBlocked);
    for (const id of ["risma-publish-announce-preview","risma-publish-announce-pdf","risma-publish-invite-pdf"]) setDisabled(id, !period);

    $("risma-owner-period-year").value = String(period?.hijriYear || 1448);
    $("risma-owner-period-create").disabled = Boolean(period) || !rismaDetail.managerPasswordConfigured;
    $("risma-owner-period-close").disabled = !period || simulation || !owner;
    $("risma-period-manager-password").required = true;
    $("risma-manager-password-note").textContent = rismaDetail.managerPasswordConfigured
      ? "Sandi Operasional sudah aktif. Admin dapat menggunakannya untuk membuka periode dari Beranda. Ganti sandi dengan mengisi sandi baru."
      : "Belum ada sandi operasional. Buat sandi 6–64 karakter agar Admin dapat membuka periode dari Beranda. Sandi ini terpisah dari Sandi Khatam.";
    $("risma-manager-password-status").textContent = rismaDetail.managerPasswordConfigured ? "Sandi operasional sudah diatur." : "Sandi belum diatur.";
    $("risma-owner-period-note").textContent = period
      ? `Season RISMA Game Ramadan ${period.hijriYear} H sedang aktif${owner ? ". Owner dapat menutup periode dari sini." : "."}`
      : "Aktifkan season agar seluruh fitur RISMA Game terbuka.";
    if (owner) {
      $("risma-owner-simulation-year").value = simulation ? String(period.hijriYear || "") : String(period?.hijriYear || 1448);
      $("risma-signature-chair").value = rismaDetail.signatures?.chair?.name || "";
      $("risma-signature-advisor").value = rismaDetail.signatures?.advisor?.name || "";
      renderRismaPeriodHistory();
    } else {
      $("risma-owner-simulation-year").value = simulation ? String(period.hijriYear || "") : "1448";
    }
    updateRismaCouponPrintSummary();

    renderRismaDashboard();
    renderRismaSimulationControls();
    renderRismaIntakeBoard();
    renderRismaRankings();
    renderRismaScores();
    renderRismaWeeks();
    renderRismaCoupons();
    renderRismaSettings();
    renderManagerList($("risma-manager-list"), rismaDetail.managers, { remove: removeRismaManager });
    switchRismaTab(activeRismaTab);
  }

  const RISMA_COUPON_SUMMARY_PALETTES = {
    hijau:{ primary:"#166534", light:"#F0FDF4", accent:"#86EFAC" },
    emas:{ primary:"#92400E", light:"#FFFBEB", accent:"#FCD34D" },
    ungu:{ primary:"#6B21A8", light:"#FAF5FF", accent:"#D8B4FE" },
    biru:{ primary:"#0369A1", light:"#F0F9FF", accent:"#7DD3FC" },
    toska:{ primary:"#0F766E", light:"#F0FDFA", accent:"#5EEAD4" },
    navy:{ primary:"#1E3A8A", light:"#EFF6FF", accent:"#93C5FD" },
    indigo:{ primary:"#4338CA", light:"#EEF2FF", accent:"#A5B4FC" },
    cyan:{ primary:"#0E7490", light:"#ECFEFF", accent:"#67E8F9" },
    lime:{ primary:"#4D7C0F", light:"#F7FEE7", accent:"#BEF264" },
    coral:{ primary:"#C2410C", light:"#FFF7ED", accent:"#FDBA74" },
    slate:{ primary:"#475569", light:"#F8FAFC", accent:"#CBD5E1" },
    "hijau-muda":{ primary:"#15803D", light:"#F0FDF4", accent:"#4ADE80" },
    zamrud:{ primary:"#047857", light:"#ECFDF5", accent:"#34D399" },
    merah:{ primary:"#B91C1C", light:"#FEF2F2", accent:"#FCA5A5" }
  };

  function rismaCouponSummaryMeta(type) {
    const key = String(type || "").toLowerCase();
    const fallbackPalette = key === "ngaji" ? "hijau" : key === "jumat" ? "emas" : key === "taraweh" ? "ungu" : "biru";
    const savedPalette = String(rismaDetail?.settings?.couponTemplates?.[key]?.palette || "").toLowerCase();
    const palette = RISMA_COUPON_SUMMARY_PALETTES[savedPalette] || RISMA_COUPON_SUMMARY_PALETTES[fallbackPalette] || RISMA_COUPON_SUMMARY_PALETTES.hijau;
    const label = key === "ngaji" ? "Ngaji" : key === "taraweh" ? "Tarawih" : key === "tadarus" ? "Tadarus" : key === "jumat" ? "Jumat" : (String(type || "Kupon") || "Kupon");
    return { key, label, palette };
  }

  function renderRismaCouponSummaryCards() {
    const host = $("risma-coupons");
    const rowWrap = $("risma-coupon-summary-row");
    if (!host) return;
    host.replaceChildren();
    const enabledTypes = (rismaDetail?.couponTypes || []).filter(row => row?.enabled !== false);
    const breakdown = new Map((rismaDetail?.summary?.couponBreakdown || []).map(row => [String(row.type || "").toLowerCase(), row]));
    const order = { ngaji:1, jumat:2, taraweh:3, tadarus:4 };
    const rows = enabledTypes.length
      ? enabledTypes.map(row => ({
          type: row.type,
          label: row.label,
          coupons: Number(breakdown.get(String(row.type || "").toLowerCase())?.coupons || row.stats?.coupons || 0),
          pending: Number(breakdown.get(String(row.type || "").toLowerCase())?.pending || row.stats?.pending || 0),
          pendingRecipients: Number(breakdown.get(String(row.type || "").toLowerCase())?.pendingRecipients || 0)
        })).sort((a,b)=>(order[String(a.type).toLowerCase()]||99)-(order[String(b.type).toLowerCase()]||99))
      : [];
    if (!rows.length) {
      if (rowWrap) rowWrap.hidden = true;
      host.textContent = "";
      return;
    }
    if (rowWrap) rowWrap.hidden = false;
    rows.forEach(row => {
      const meta = rismaCouponSummaryMeta(row.type);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "risma-coupon-mini-card";
      card.addEventListener("click",()=>{ rismaCouponType=meta.key; if($("risma-coupon-type")) $("risma-coupon-type").value=meta.key; switchRismaTab("kupon"); renderRismaCoupons(); });
      card.dataset.type = meta.key;
      card.style.setProperty("--coupon-primary", meta.palette.primary);
      card.style.setProperty("--coupon-light", meta.palette.light);
      card.style.setProperty("--coupon-accent", meta.palette.accent);
      card.setAttribute("aria-label", `Kupon ${meta.label}: ${wholeNumber.format(Number(row.coupons || 0))}`);
      const label = document.createElement("strong");
      label.className = "risma-coupon-mini-label";
      label.textContent = meta.label;
      label.style.textAlign = "center";
      label.style.width = "100%";
      label.style.display = "block";
      const value = document.createElement("span");
      value.className = "risma-coupon-mini-value";
      value.style.textAlign = "center";
      value.style.width = "100%";
      value.style.display = "block";
      const coupons = Number(row.coupons || 0);
      const pendingCount = Number(row.pending || 0);
      const pendingRecipients = Number(row.pendingRecipients || 0);
      value.textContent = `${wholeNumber.format(coupons)}`;

      const pendingBox = document.createElement("span");
      pendingBox.className = "risma-coupon-mini-pending-box";
      const status = document.createElement("span");
      status.className = "risma-coupon-mini-pending";
      status.style.textAlign = "center";
      status.style.width = "100%";
      status.style.display = "block";
      status.style.whiteSpace = "pre-line";
      status.style.lineHeight = "1.25";
      if (coupons === 0) {
        status.classList.add("is-empty");
        status.textContent = "belum ada penerima";
      } else if (pendingCount <= 0 && pendingRecipients <= 0) {
        status.classList.add("is-done");
        status.textContent = "selesai dibagikan";
      } else {
        status.classList.add("is-pending");
        status.textContent = `belum dibagi
${wholeNumber.format(pendingCount)} kupon • ${wholeNumber.format(pendingRecipients)} orang`;
      }
      pendingBox.append(status);
      card.append(label, value, pendingBox);
      host.appendChild(card);
    });
  }

  async function loadRismaTadarus(){
    const data=await api("/api/risma/tadarus");
    rismaDetail=data.risma;
    rismaTadarusData=data.tadarus;
    renderRisma();
    renderRismaTadarus(data.tadarus);
  }

  function fillRismaTadarusParticipantSelect(){
    const select=$("risma-tadarus-person-select");
    if(!select) return;
    const current=rismaTadarusEditIndex>=0 ? rismaTadarusDraft[rismaTadarusEditIndex]?.id : select.value;
    const used=new Set(rismaTadarusDraft.map((row,index)=>index===rismaTadarusEditIndex?"":String(row.id||"")).filter(Boolean));
    select.replaceChildren();
    select.appendChild(new Option("Pilih peserta…",""));
    for(const row of (rismaTadarusData?.participants||[]).filter(row=>String(row.id||"") && Number(row.attended||0)>=0)){
      if(used.has(String(row.id))) continue;
      select.appendChild(new Option(row.name,String(row.id)));
    }
    if(current && [...select.options].some(opt=>opt.value===String(current))) select.value=String(current);
  }

  function syncRismaTadarusBuilder(){
    const input=$("risma-tadarus-person-name"), select=$("risma-tadarus-person-select"), toggle=$("risma-tadarus-new-toggle"), label=$("risma-tadarus-person-label");
    if(!input||!select||!toggle||!label) return;
    if(rismaTadarusNewParticipantMode){
      input.hidden=false;select.hidden=true;toggle.textContent="Pilih peserta lama";label.firstChild.textContent="Nama peserta baru\n            ";
    }else{
      input.hidden=true;select.hidden=false;toggle.textContent="+ Peserta baru";label.firstChild.textContent="Pilih peserta\n            ";fillRismaTadarusParticipantSelect();
    }
  }

  function renderRismaTadarusDraft(){
    const list=$("risma-tadarus-draft-list"), count=$("risma-tadarus-draft-count");
    if(!list||!count) return;
    list.replaceChildren();count.textContent=`${rismaTadarusDraft.length} peserta`;
    if(!rismaTadarusDraft.length){list.appendChild(emptyBox("Belum ada peserta di daftar input."));return;}
    rismaTadarusDraft.forEach((row,index)=>{
      const card=document.createElement("article");card.className="risma-week-draft-card";
      const info=document.createElement("div");const title=document.createElement("strong");title.textContent=row.name;info.append(title);
      const actions=document.createElement("div");actions.className="risma-draft-actions";
      actions.append(rismaIconButton("Ubah","fa-pen","ghost compact",()=>{rismaTadarusEditIndex=index;rismaTadarusNewParticipantMode=!row.id;$("risma-tadarus-person-name").value=row.name;$("risma-tadarus-person-select").value=row.id||"";syncRismaTadarusBuilder();}),rismaIconButton("Hapus","fa-trash-can","danger-soft compact",()=>{rismaTadarusDraft.splice(index,1);rismaTadarusEditIndex=-1;syncRismaTadarusBuilder();renderRismaTadarusDraft();}));
      card.append(info,actions);list.append(card);
    });
  }

  function addRismaTadarusDraft(){
    const name=rismaTadarusNewParticipantMode?String($("risma-tadarus-person-name")?.value||"").trim():String($("risma-tadarus-person-select")?.selectedOptions?.[0]?.textContent||"").trim();
    const id=rismaTadarusNewParticipantMode?"":String($("risma-tadarus-person-select")?.value||"").trim();
    if(!name){setStatus($("risma-tadarus-attendance-status"),"Pilih nama peserta atau masukkan nama baru.","error");return;}
    const duplicate=rismaTadarusDraft.some((row,index)=>index!==rismaTadarusEditIndex && (id&&String(row.id)===id || (!id&&String(row.name).toLowerCase()===name.toLowerCase())));
    if(duplicate){setStatus($("risma-tadarus-attendance-status"),"Peserta sudah ada di daftar input.","error");return;}
    const row={id,name};
    if(rismaTadarusEditIndex>=0) rismaTadarusDraft[rismaTadarusEditIndex]=row; else rismaTadarusDraft.push(row);
    rismaTadarusEditIndex=-1;$("risma-tadarus-person-name").value="";$("risma-tadarus-person-select").value="";setStatus($("risma-tadarus-attendance-status"));syncRismaTadarusBuilder();renderRismaTadarusDraft();
  }

  async function openRismaTadarusAttendance(row=null){
    if(!rismaTadarusData){
      try{const data=await api("/api/risma/tadarus");rismaDetail=data.risma;rismaTadarusData=data.tadarus;}catch(error){alert(error.message);return;}
    }
    const data=rismaTadarusData;
    const form=$("risma-tadarus-attendance-form"); if(!form) return;
    form.reset();
    rismaTadarusEditIndex=-1;
    rismaTadarusEditingDate=row?.date||"";
    rismaTadarusDraft=(row?.participantIds||[]).map(id=>{const p=(data?.participants||[]).find(x=>String(x.id)===String(id));return p?{id:String(p.id),name:p.name}:null;}).filter(Boolean);
    rismaTadarusNewParticipantMode=false;
    $("risma-tadarus-date").value=row?.date||new Date().toISOString().slice(0,10);
    setStatus($("risma-tadarus-attendance-status"),row?"Edit presensi. Peserta yang dihapus dari daftar akan dihapus dari tanggal ini.":"");
    syncRismaTadarusBuilder();renderRismaTadarusDraft();$("risma-tadarus-attendance-dialog").showModal();
  }

  async function saveRismaTadarusAttendance(event){
    event.preventDefault();
    if(!rismaTadarusDraft.length){setStatus($("risma-tadarus-attendance-status"),"Tambahkan minimal satu peserta.","error");return;}
    const date=$("risma-tadarus-date").value;
    try{
      setStatus($("risma-tadarus-attendance-status"),"Menyimpan presensi…");
      await api("/api/risma/tadarus/attendance",{method:"PUT",body:JSON.stringify({date,participants:rismaTadarusDraft,replace:Boolean(rismaTadarusEditingDate)})});
      $("risma-tadarus-attendance-dialog").close();await loadRismaTadarus();
    }catch(e){setStatus($("risma-tadarus-attendance-status"),e.message,"error");}
  }

  function renderRismaTadarus(data){
    rismaTadarusData=data||{};
    const list=$("risma-tadarus-days"), summary=$("risma-tadarus-summary");
    if(!list||!summary) return;
    const rows=data?.rows||[];
    const khatamInput=$("risma-tadarus-khatam");
    if(khatamInput && khatamInput.dataset.saving !== "1"){
      const khatam=Boolean(data?.settings?.khatam ?? data?.khatam);
      khatamInput.checked=khatam;
      khatamInput.dataset.saved=khatam?"1":"0";
      syncRismaKhatamControl();
    }
    const khatamState=Boolean(data?.settings?.khatam ?? data?.khatam);
    summary.textContent=`${data?.totalDays||0} hari · ${khatamState?"Sudah khatam":"Belum khatam"}`;
    list.replaceChildren();
    if(!rows.length) list.appendChild(emptyBox("Belum ada presensi Tadarus."));
    else rows.slice().reverse().forEach(row=>{
      const card=document.createElement("article");card.className="item-card";
      const top=document.createElement("div");top.className="item-top";
      const meta=document.createElement("div");const strong=document.createElement("strong");strong.textContent=new Date(`${row.date}T00:00:00`).toLocaleDateString("id-ID",{weekday:"long",day:"2-digit",month:"short",year:"numeric"});const sub=document.createElement("div");sub.className="item-meta";sub.textContent=`${(row.participantIds||[]).length} peserta hadir`;meta.append(strong,sub);
      const actions=document.createElement("div");actions.className="risma-draft-actions";
      actions.append(rismaIconButton("Ubah","fa-pen","ghost compact",()=>openRismaTadarusAttendance(row)));
      const del=rismaIconButton("Hapus","fa-trash-can","danger-soft compact",async()=>{if(!confirm(`Hapus presensi ${row.date}?`))return;await api(`/api/risma/tadarus/attendance/${row.date}`,{method:"DELETE",body:"{}"});await loadRismaTadarus();});actions.append(del);top.append(meta,actions);card.append(top);list.append(card);
    });
    const participantList=$("risma-tadarus-participants");if(participantList){
      participantList.replaceChildren();
      const attendedParticipants=(data?.participants||[]).filter(row=>Number(row?.attended||0)>0).sort((a,b)=>(Number(b.attended||0)-Number(a.attended||0))||String(a.name||"").localeCompare(String(b.name||""),"id"));
      if(!attendedParticipants.length) participantList.appendChild(emptyBox("Belum ada peserta yang tercatat hadir."));
      else attendedParticipants.forEach(row=>{const card=document.createElement("div");card.className="risma-tadarus-participant";const name=document.createElement("strong");name.textContent=row.name;const meta=document.createElement("span");meta.textContent=`${row.attended}/${row.totalDays} hari · ${row.percent}% · ${row.coupons} kupon`;card.append(name,meta);participantList.append(card);});
    }
  }

  function syncRismaKhatamControl(){
    const input=$("risma-tadarus-khatam");
    if(!input)return;
    input.setAttribute("aria-checked",String(Boolean(input.checked)));
    input.closest(".risma-khatam-check")?.classList.toggle("is-checked",Boolean(input.checked));
  }

  function toggleRismaTadarusKhatam(){
    const input=$("risma-tadarus-khatam");
    if(!input)return;
    input.checked=!input.checked;
    input.dispatchEvent(new Event("change",{bubbles:true}));
    syncRismaKhatamControl();
  }

  async function saveRismaTadarusKhatam(){
    const input=$("risma-tadarus-khatam"),status=$("risma-tadarus-settings-status");
    if(!input || input.dataset.saving === "1") return;
    const wanted=Boolean(input.checked);
    const previous=input.dataset.saved === "1";
    input.dataset.saving="1";
    input.disabled=true;
    syncRismaKhatamControl();
    setStatus(status,"Menyimpan…");
    try{
      const password=window.prompt(wanted?"Masukkan Sandi Khatam untuk menandai Tadarus sudah khatam.":"Masukkan Sandi Khatam untuk membatalkan status khatam.");
      if(password===null || !String(password).trim()){
        input.checked=previous;
        input.dataset.saved=previous?"1":"0";
        input.dataset.saving="0";
        input.disabled=false;
        syncRismaKhatamControl();
        setStatus(status,"Perubahan khatam dibatalkan.","error");
        return;
      }
      const data=await api("/api/risma/tadarus/settings",{method:"PUT",body:JSON.stringify({khatam:wanted,password:String(password)})});
      rismaDetail=data.risma || rismaDetail;
      rismaTadarusData=data.tadarus || rismaTadarusData;
      // Jangan render ulang seluruh panel di sini. Render penuh dapat mengembalikan
      // response lama dan membuat checkbox terlihat kembali tidak tercentang.
      input.checked=wanted;
      input.dataset.saved=wanted?"1":"0";
      input.dataset.saving="0";
      input.disabled=false;
      syncRismaKhatamControl();
      const summary=$("risma-tadarus-summary");
      if(summary){
        const totalDays=Number(data?.tadarus?.totalDays ?? rismaTadarusData?.totalDays ?? 0);
        summary.textContent=`${totalDays} hari · ${wanted?"Sudah khatam":"Belum khatam"}`;
      }
      setStatus(status,wanted?"Tadarus sudah khatam.":"Status khatam dibatalkan.","success");
    }catch(error){
      input.checked=previous;
      input.dataset.saved=previous?"1":"0";
      input.dataset.saving="0";
      input.disabled=false;
      syncRismaKhatamControl();
      setStatus(status,error.message,"error");
    }
  }

  function participantWeekSummary(row) {
    const parts=[];
    for(let week=1;week<=4;week++) {
      const data=row.weeks?.[week];
      if(!data){parts.push(`M${week}: –`);continue;}
      const bonus=Number(data.excused||0);
      parts.push(`M${week}: ${data.attendance}${bonus?` +${bonus}`:""}`);
    }
    return parts.join(" · ");
  }

  function renderRismaRankMark(el, index, disqualified = false) {
    el.textContent = disqualified ? "—" : String(index + 1);
    el.setAttribute("aria-label", disqualified ? "Diskualifikasi" : `Rank ${index + 1}`);
  }

  function appendRismaRankCutoff(list, label) {
    const divider=document.createElement("div");
    divider.className="risma-rank-cutoff";
    divider.textContent=label;
    list.appendChild(divider);
  }

  function renderRismaRankings() {
    const participantList = $("risma-rank-participants");
    const teamList = $("risma-rank-teams");
    participantList.replaceChildren();
    teamList.replaceChildren();

    const scores = rismaDetail?.scores || [];
    const teams = rismaDetail?.teams || [];
    $("risma-rank-participant-count").textContent = wholeNumber.format(scores.length);
    $("risma-rank-team-count").textContent = wholeNumber.format(teams.length);

    if (!scores.length) participantList.appendChild(emptyBox("Belum ada peserta yang masuk peringkat."));
    else {
      let eligibleRank = 0;
      scores.forEach((row,index) => {
      if (!row.disqualified) eligibleRank++;
      const prizeRank = row.disqualified ? 0 : eligibleRank;
      const card = document.createElement("article");
      card.className = `risma-rank-card participant risma-rank-row-card${row.disqualified?" disqualified":""}`;
      const rank = document.createElement("span");
      const winnerLimit = Number(rismaDetail?.settings?.individualWinnerCount||10);
      rank.className = `risma-rank-number${prizeRank > 0 && prizeRank<=winnerLimit ? ` rank-award rank-award-${prizeRank}` : ""}`;
      renderRismaRankMark(rank,index,Boolean(row.disqualified));
      const info = document.createElement("div"); info.className = "risma-rank-info";
      const headline = document.createElement("div"); headline.className = "risma-rank-name-line";
      const title = document.createElement("strong"); title.textContent = row.name; if(row.disqualified) title.className="risma-disqualified-name";
      const points = document.createElement("b");
      points.className = `risma-rank-points${prizeRank > 0 && prizeRank<=winnerLimit ? ` rank-award rank-award-${prizeRank}` : ""}`; points.textContent = `${number.format(row.totalPoints || 0)} poin`;
      headline.append(title,points);
      if(row.disqualified){const badge=document.createElement("span");badge.className="risma-dq-badge";badge.textContent="DISKUALIFIKASI";headline.appendChild(badge);}
      const meta = document.createElement("span"); meta.textContent = participantWeekSummary(row);
      info.append(headline,meta);
      if (prizeRank > 0 && prizeRank <= winnerLimit) {
        const amount = Number(rismaDetail?.settings?.individualPrizeAmounts?.[String(prizeRank)] || 0);
        const prize = document.createElement("span"); prize.className = "risma-prize-award";
        prize.textContent = amount > 0 ? `🏆 Hadiah ${rupiah.format(amount)}` : "🏆 Hadiah belum diatur";
        info.appendChild(prize);
      }
      card.append(rank,info);
      participantList.appendChild(card);
      const eligibleCount=scores.filter(item=>!item.disqualified).length;
      if(prizeRank===winnerLimit && eligibleCount>winnerLimit) appendRismaRankCutoff(participantList,`Batas penerima penghargaan · Top ${winnerLimit}`);
      });
    }

    if (!teams.length) teamList.appendChild(emptyBox("Tim belum disusun. Tim awal dibuat setelah input Minggu 1."));
    else teams.forEach((row,index) => {
      const card = document.createElement("article");
      card.className = "risma-rank-card team risma-rank-row-card risma-team-row-card";
      const rank = document.createElement("span");
      const teamWinnerLimit = Number(rismaDetail?.settings?.teamWinnerCount||3);
      rank.className = `risma-rank-number${index+1<=teamWinnerLimit ? ` rank-award rank-award-${index+1}` : ""}`;
      renderRismaRankMark(rank,index);
      const info = document.createElement("div"); info.className = "risma-rank-info";
      const headline = document.createElement("div"); headline.className = "risma-rank-name-line";
      const title = document.createElement("strong"); title.textContent = row.name;
      const average = document.createElement("b");
      average.className = `risma-rank-points risma-team-average${index+1<=teamWinnerLimit ? ` rank-award rank-award-${index+1}` : ""}`; average.textContent = `Ø ${number.format(row.averagePoints || 0)} poin`;
      headline.append(title,average);
      const memberNames = (row.members || []).map(x => `${x.name} (${number.format(x.totalPoints || 0)} poin)`).join(" · ") || "Belum ada anggota";
      const meta = document.createElement("span"); meta.textContent = `Total ${number.format(row.totalPoints || 0)} poin · ${(row.members || []).length} anggota · ${memberNames}`;
      info.append(headline,meta);
      if (index+1 <= teamWinnerLimit) {
        const perMember = Number(rismaDetail?.settings?.teamPrizePerMemberAmounts?.[String(index+1)] || 0);
        const memberCount = (row.members || []).length;
        const totalPrize = perMember * memberCount;
        const prize = document.createElement("span"); prize.className = "risma-prize-award risma-team-prize-award";
        prize.textContent = perMember > 0
          ? `🏆 Hadiah squad ${rupiah.format(totalPrize)} · ${memberCount} × ${rupiah.format(perMember)}/anggota`
          : "🏆 Hadiah squad belum diatur";
        info.appendChild(prize);
      }
      card.append(rank,info);
      teamList.appendChild(card);
      const teamLimit=Number(rismaDetail?.settings?.teamWinnerCount||3);
      if(index+1===teamLimit && teams.length>teamLimit) appendRismaRankCutoff(teamList,`Batas penerima penghargaan · Top ${teamLimit}`);
    });
  }

  function renderRismaScores() {
    const full=$("risma-score-list");
    full.replaceChildren();
    const rows=rismaDetail?.scores || [];
    const masterLocked = rismaDetail?.role !== "owner" && (rismaDetail?.weeks || []).some(row=>Number(row.week)>=2);
    if(!rows.length){ full.appendChild(emptyBox("Belum ada peserta RISMA Game.")); return; }
    rows.forEach((row,index)=>{
      const card=document.createElement("article"); card.className=`item-card risma-score-card compact${row.disqualified?" disqualified":""}`;
      const line=document.createElement("div"); line.className="risma-score-line";
      const name=document.createElement("strong"); name.className=`risma-row-name${row.disqualified?" risma-disqualified-name":""}`; name.textContent=row.disqualified?`— ${row.name}`:`${index+1}. ${row.name}`;
      const pts=document.createElement("span"); pts.className="score-pill"; pts.textContent=row.disqualified?`${number.format(row.totalPoints || 0)} poin · DQ`:`${number.format(row.totalPoints || 0)} poin`;
      const edit=rismaIconButton("Ubah","fa-pen","ghost compact risma-mini-action",()=>openRismaParticipant(row));
      const del=rismaIconButton("Hapus","fa-trash-can","danger-soft compact risma-mini-action",()=>deleteRismaParticipant(row));
      edit.disabled=masterLocked;del.disabled=masterLocked;
      if(masterLocked){edit.title="Data peserta dikunci setelah Minggu 2. Hanya Owner yang dapat mengubah.";del.title=edit.title;}
      line.append(name,pts,edit,del);
      const meta=document.createElement("div"); meta.className="item-meta risma-row-meta"; meta.textContent=`${participantWeekSummary(row)}${row.gender?` · ${row.gender}`:""}${row.excusedUsed?` · berhalangan ${row.excusedUsed}/7 hari`:""}`;
      card.append(line,meta); full.appendChild(card);
    });
  }

  function renderRismaWeeks() {
    const wrap=$("risma-week-grid");
    if(!wrap) return;
    wrap.replaceChildren();
    const period=rismaDetail?.activePeriod;
    const weeks=Array.isArray(rismaDetail?.weeks)?rismaDetail.weeks:[];
    const latest=weeks.reduce((m,row)=>Math.max(m,Number(row.week)||0),0);
    const owner=rismaDetail?.role==="owner";
    for(let week=1;week<=4;week++){
      const data=weeks.find(row=>Number(row.week)===week);
      const isNext=!data && week===latest+1;
      const locked=Boolean(data) && latest>week && !owner;
      const future=!data && week>latest+1;
      const card=document.createElement("article"); card.className=`week-card${data ? " done" : ""}${locked||future?" locked":""}`;
      const top=document.createElement("div");
      const title=document.createElement("strong"); title.textContent=`Minggu ${week}`;
      const meta=document.createElement("span");
      meta.textContent=!period?"Tidak ada periode aktif":data?`${data.entryCount || 0} peserta · tersimpan`:isNext?"Siap diinput":"Menunggu minggu sebelumnya";
      top.append(title,meta);
      const label=locked?"Terkunci":future?"Menunggu":data?"Edit":"Input";
      const icon=locked||future?"fa-lock":data?"fa-pen":"fa-plus";
      const action=rismaIconButton(label,icon,locked||future?"ghost compact":(data?"ghost compact":"primary compact"),()=>openRismaWeek(week));
      action.disabled=!period || locked || future;
      card.append(top,action); wrap.appendChild(card);
    }
  }

  function rismaPointForAttendance(attendance) {
    const map = rismaDetail?.activePeriod?.scoring || {0:0,1:1,2:2,3:3,4:4,5:6,6:7.5,7:9};
    return Number(map[Number(attendance)] ?? 0);
  }

  function rismaParticipantById(id) {
    return (rismaDetail?.scores || []).find(row => String(row.id) === String(id)) || null;
  }

  function resetRismaWeekBuilder({ keepMode = false } = {}) {
    const week = Number($("risma-week-number").value || 1);
    rismaWeekEditIndex = -1;
    if (!keepMode) rismaWeekNewParticipantMode = week === 1;
    $("risma-week-person-name").value = "";
    $("risma-week-attendance").value = "1";
    $("risma-week-gender").value = "";
    $("risma-week-excused").value = "0";
    syncRismaWeekBuilder();
  }

  function syncRismaWeekAttendanceOptions(preferred = null) {
    const select = $("risma-week-attendance");
    const excusedWrap = $("risma-week-excused-wrap");
    const allowZero = !excusedWrap.hidden && Number($("risma-week-excused").value || 0) > 0;
    let zero = [...select.options].find(option => option.value === "0");
    if (allowZero && !zero) {
      zero = document.createElement("option");
      zero.value = "0";
      zero.textContent = "0x hadir · berhalangan";
      select.insertBefore(zero, select.firstChild);
    } else if (!allowZero && zero) {
      if (select.value === "0") select.value = "1";
      zero.remove();
    }
    if (preferred !== null && [...select.options].some(option => option.value === String(preferred))) select.value = String(preferred);
    if (!select.value) select.value = "1";
  }

  function syncRismaWeekBuilder() {
    const week = Number($("risma-week-number").value || 1);
    const nameInput = $("risma-week-person-name");
    const select = $("risma-week-person-select");
    const toggle = $("risma-week-new-toggle");
    const label = $("risma-week-person-label");
    const genderWrap=$("risma-week-gender-wrap");
    const excusedWrap=$("risma-week-excused-wrap");
    let selectedParticipant=null;

    if (week === 1) {
      rismaWeekNewParticipantMode = true;
      nameInput.hidden = false; select.hidden = true; toggle.hidden = true;
      genderWrap.hidden=false;
      const editing=rismaWeekEditIndex>=0?rismaWeekDraft[rismaWeekEditIndex]:null;
      selectedParticipant=editing?.participantId?rismaParticipantById(editing.participantId):null;
      const selectedGender=String(selectedParticipant?.gender||editing?.gender||$("risma-week-gender").value||"");
      excusedWrap.hidden=selectedGender!=="perempuan";
      label.firstChild.textContent = "Nama peserta\n            ";
      $("risma-week-entry-hint").textContent = excusedWrap.hidden
        ? "Masukkan nama, jenis peserta, dan jumlah hadir."
        : "Peserta perempuan. Pilih jumlah hari berhalangan bila diperlukan.";
    } else {
      toggle.hidden = false;
      if (rismaWeekNewParticipantMode) {
        nameInput.hidden = false; select.hidden = true; genderWrap.hidden=false;
        const editing=rismaWeekEditIndex>=0?rismaWeekDraft[rismaWeekEditIndex]:null;
        const selectedGender=String(editing?.gender||$("risma-week-gender").value||"");
        excusedWrap.hidden=selectedGender!=="perempuan";
        toggle.textContent = "Pilih peserta lama";
        label.firstChild.textContent = "Nama peserta baru\n            ";
        $("risma-week-entry-hint").textContent = excusedWrap.hidden
          ? "Peserta baru akan dibuatkan tim baru agar tim lama tidak berubah."
          : "Peserta perempuan baru. Berhalangan dapat langsung diisi; tim lama tetap tidak berubah.";
      } else {
        nameInput.hidden = true; select.hidden = false; genderWrap.hidden=true;
        toggle.textContent = "+ Peserta baru";
        label.firstChild.textContent = "Pilih peserta\n            ";
        fillRismaWeekParticipantSelect();
        selectedParticipant=rismaParticipantById(select.value);
        excusedWrap.hidden=String(selectedParticipant?.gender||"")!=="perempuan";
        $("risma-week-entry-hint").textContent = excusedWrap.hidden
          ? "Pilih nama peserta, lalu pilih jumlah hadir."
          : `Peserta perempuan. Berhalangan tersisa ${Math.max(0,7-Number(selectedParticipant?.excusedUsed||0))} hari.`;
      }
    }
    if(!excusedWrap.hidden){
      const oldExcused=rismaWeekEditIndex>=0?Number(rismaWeekDraft[rismaWeekEditIndex]?.excused||0):0;
      const usedBefore=selectedParticipant?Number(selectedParticipant.excusedUsed||0):0;
      const remaining=Math.max(0,7-(usedBefore-oldExcused));
      [...$("risma-week-excused").options].forEach(opt=>opt.disabled=Number(opt.value)>remaining);
      if(Number($("risma-week-excused").value)>remaining) $("risma-week-excused").value="0";
    }
    syncRismaWeekAttendanceOptions();
    $("risma-week-add-entry").innerHTML = rismaWeekEditIndex >= 0 ? `<i class="fa-solid fa-floppy-disk"></i> Simpan` : `<i class="fa-solid fa-plus"></i> Tambahkan`;
  }

  function fillRismaWeekParticipantSelect() {
    const select = $("risma-week-person-select");
    const current = rismaWeekEditIndex >= 0 ? rismaWeekDraft[rismaWeekEditIndex]?.participantId : select.value;
    const used = new Set(rismaWeekDraft.map((row,index) => index === rismaWeekEditIndex ? "" : String(row.participantId || "")).filter(Boolean));
    select.replaceChildren();
    const placeholder = document.createElement("option"); placeholder.value=""; placeholder.textContent="Pilih peserta…"; select.appendChild(placeholder);
    for (const row of (rismaDetail?.scores || []).filter(row=>!row.disqualified)) {
      if (used.has(String(row.id))) continue;
      const option=document.createElement("option"); option.value=String(row.id); option.textContent=row.name; select.appendChild(option);
    }
    if (current && [...select.options].some(opt=>opt.value===String(current))) select.value=String(current);
  }

  function renderRismaWeekDraft() {
    const list=$("risma-week-draft-list"); list.replaceChildren();
    $("risma-week-draft-count").textContent=`${rismaWeekDraft.length} peserta`;
    if(!rismaWeekDraft.length){ list.appendChild(emptyBox("Belum ada peserta di daftar input.")); return; }
    rismaWeekDraft.forEach((row,index)=>{
      const card=document.createElement("article"); card.className="risma-week-draft-card";
      const info=document.createElement("div");
      const title=document.createElement("strong"); title.textContent=row.name;
      const effective=Math.min(7,Number(row.attendance||0)+Number(row.excused||0));
      const meta=document.createElement("span"); meta.textContent=`${row.attendance}x hadir${row.excused?` + ${row.excused} hari berhalangan`:""} → ${number.format(rismaPointForAttendance(effective))} poin${row.isNew ? " · peserta baru" : ""}`;
      info.append(title,meta);
      const actions=document.createElement("div"); actions.className="risma-draft-actions";
      actions.append(rismaIconButton("Ubah","fa-pen","ghost compact",()=>editRismaWeekDraft(index)),rismaIconButton("Hapus","fa-trash-can","danger-soft compact",()=>removeRismaWeekDraft(index)));
      card.append(info,actions); list.appendChild(card);
    });
  }

  function openRismaWeek(week) {
    const existing=(rismaDetail?.weeks||[]).find(row=>Number(row.week)===Number(week));
    const latest=(rismaDetail?.weeks||[]).reduce((m,row)=>Math.max(m,Number(row.week)||0),0);
    if(existing && latest>Number(week) && rismaDetail?.role!=="owner"){
      alert(`Minggu ${week} sudah dikunci karena Minggu ${latest} sudah diinput. Hanya Owner yang dapat memperbaikinya.`);return;
    }
    $("risma-week-number").value=String(week);
    $("risma-week-title").textContent=`${existing?"Edit":"Input"} Minggu ${week}`;
    $("risma-week-submit-number").textContent=String(week);
    $("risma-week-zero-note").hidden=Number(week)===1;
    rismaWeekDraft = [];
    rismaWeekEditIndex = -1;
    rismaWeekNewParticipantMode = Number(week) === 1;

    if(existing){
      rismaWeekDraft=(existing.entries||[]).filter(entry=>Number(entry.attendance||0)>0 || Number(entry.excused||0)>0).map(entry=>{
        const participant=rismaParticipantById(entry.participantId);
        return { participantId:String(entry.participantId||""), name:participant?.name || `Peserta ${entry.participantId}`, attendance:Number(entry.attendance||0), excused:Number(entry.excused||0), gender:participant?.gender||"", isNew:false };
      });
    }
    setStatus($("risma-week-status"));
    resetRismaWeekBuilder();
    renderRismaWeekDraft();
    $("risma-week-dialog").showModal();
  }

  function addRismaWeekDraft() {
    const week=Number($("risma-week-number").value||1);
    const attendance=Number($("risma-week-attendance").value);
    let participantId="", name="", isNew=false, gender="", excused=0;

    if(week===1 || rismaWeekNewParticipantMode){
      name=String($("risma-week-person-name").value||"").trim().replace(/\s+/g," ");
      if(!name){ setStatus($("risma-week-status"),"Nama peserta belum diisi.","error"); return; }
      const known=(rismaDetail?.scores||[]).find(row=>row.name.trim().toLowerCase()===name.toLowerCase());
      participantId=known?.id || "";
      if(known) name=known.name;
      isNew=!known;
      gender=known?.gender || $("risma-week-gender").value || "";
      if(String(gender)==="perempuan") {
        excused=Number($("risma-week-excused").value||0);
        const usedBefore=known?Number(known.excusedUsed||0):0;
        const oldExcused=rismaWeekEditIndex>=0?Number(rismaWeekDraft[rismaWeekEditIndex]?.excused||0):0;
        const remaining=Math.max(0,7-usedBefore+oldExcused);
        if(excused>remaining){setStatus($("risma-week-status"),`Berhalangan ${name} tersisa ${remaining} hari.`,"error");return;}
      }
    } else {
      participantId=String($("risma-week-person-select").value||"");
      const participant=rismaParticipantById(participantId);
      if(!participant){ setStatus($("risma-week-status"),"Pilih peserta terlebih dahulu.","error"); return; }
      name=participant.name;gender=participant.gender||"";
      excused=String(gender)==="perempuan"?Number($("risma-week-excused").value||0):0;
      const remaining=Math.max(0,7-Number(participant.excusedUsed||0)+Number(rismaWeekDraft[rismaWeekEditIndex]?.excused||0));
      if(excused>remaining){setStatus($("risma-week-status"),`Berhalangan ${name} tersisa ${remaining} hari.`,"error");return;}
    }

    const duplicate=rismaWeekDraft.findIndex((row,index)=>index!==rismaWeekEditIndex && ((participantId && String(row.participantId)===participantId) || row.name.trim().toLowerCase()===name.toLowerCase()));
    if(duplicate>=0){ setStatus($("risma-week-status"),`${name} sudah ada di daftar input.`,"error"); return; }

    const item={participantId,name,attendance,excused,gender,isNew};
    if(rismaWeekEditIndex>=0) rismaWeekDraft.splice(rismaWeekEditIndex,1,item);
    else rismaWeekDraft.unshift(item);
    setStatus($("risma-week-status"));
    resetRismaWeekBuilder();
    renderRismaWeekDraft();
  }

  function editRismaWeekDraft(index) {
    const row=rismaWeekDraft[index]; if(!row)return;
    const week=Number($("risma-week-number").value||1);
    rismaWeekEditIndex=index;
    $("risma-week-excused").value=String(row.excused||0);
    $("risma-week-gender").value=row.gender||"";
    if(week===1){ rismaWeekNewParticipantMode=true; $("risma-week-person-name").value=row.name; }
    else if(row.participantId && !row.isNew){ rismaWeekNewParticipantMode=false; }
    else { rismaWeekNewParticipantMode=true; $("risma-week-person-name").value=row.name; }
    syncRismaWeekBuilder();
    if(!rismaWeekNewParticipantMode && row.participantId){ $("risma-week-person-select").value=String(row.participantId); syncRismaWeekBuilder(); $("risma-week-excused").value=String(row.excused||0); }
    syncRismaWeekAttendanceOptions(row.attendance);
    if(rismaWeekNewParticipantMode) $("risma-week-person-name").value=row.name;
  }

  function removeRismaWeekDraft(index) {
    rismaWeekDraft.splice(index,1);
    if(rismaWeekEditIndex===index) resetRismaWeekBuilder();
    else if(rismaWeekEditIndex>index) rismaWeekEditIndex--;
    renderRismaWeekDraft();
    syncRismaWeekBuilder();
  }

  function rismaWeekPayloadEntries() {
    const week=Number($("risma-week-number").value||1);
    return rismaWeekDraft.map(row => week === 1
      ? { name:row.name, attendance:Number(row.attendance), excused:Number(row.excused||0), gender:row.gender||"" }
      : (row.participantId && !row.isNew
          ? { participantId:row.participantId, attendance:Number(row.attendance), excused:Number(row.excused||0), gender:row.gender||"" }
          : { name:row.name, attendance:Number(row.attendance), excused:Number(row.excused||0), gender:row.gender||"" }));
  }

  function openRismaParticipant(row){
    $("risma-participant-id").value=row.id;
    $("risma-participant-name").value=row.name||"";
    $("risma-participant-gender").value=row.gender||"";
    const owner=rismaDetail?.role==="owner";
    $("risma-participant-dq-box").hidden=!owner;
    $("risma-participant-disqualified").checked=Boolean(row.disqualified);
    $("risma-participant-dq-reason").value=row.disqualifiedReason||"";
    $("risma-participant-dq-reason-wrap").hidden=!owner || !row.disqualified;
    setStatus($("risma-participant-status"));
    $("risma-participant-dialog").showModal();
  }
  async function deleteRismaParticipant(row){ if(!confirm(`Hapus ${row.name} dari peserta RISMA Game? Data poin peserta ini ikut dibersihkan.`))return; await api(`/api/risma/participant/${encodeURIComponent(row.id)}`,{method:"DELETE",body:"{}"}); await loadRisma(); }

  function activeCouponGroup(){ return (rismaDetail?.couponTypes||[]).find(row=>row.type===rismaCouponType) || null; }
  function renderRismaCoupons(){
    const group=activeCouponGroup() || (rismaDetail?.couponTypes||[])[0];
    if(group){ rismaCouponType=group.type; $("risma-coupon-type").value=group.type; }
    const summary=$("risma-coupon-summary"), list=$("risma-coupon-list"); summary.replaceChildren(); list.replaceChildren();
    if(!group){ summary.appendChild(emptyBox("Aktifkan periode untuk mengelola kupon.")); return; }
    $("risma-coupon-add").disabled = false;
    $("risma-coupon-add").title = group.type === "tadarus" ? "Tambah manual darurat; tetap mengikuti syarat khatam." : "Tambah penerima";
    for(const [label,value] of [["Penerima",group.stats.recipients],["Kupon",group.stats.coupons],["Sudah dibagi",group.stats.done],["Menunggu",group.stats.pending]]){
      const card=document.createElement("article"); card.className="metric-card"; card.innerHTML=`<span>${label}</span><b>${wholeNumber.format(value||0)}</b>`; summary.appendChild(card);
    }
    if(!(group.rows||[]).length){ list.appendChild(emptyBox("Belum ada penerima kupon.")); return; }
    for(const row of group.rows){
      const card=document.createElement("article"); card.className="item-card risma-coupon-card compact";
      const line=document.createElement("div"); line.className="risma-coupon-line";
      const name=document.createElement("strong"); name.className="risma-row-name"; name.textContent=`${row.no} · ${row.name}`;
      const count=document.createElement("span"); count.className=`risma-coupon-count-inline ${row.status==="done"?"done":"pending"}`; count.textContent=`${wholeNumber.format(row.count||1)} kupon`;
      const done=rismaIconButton(row.status==="done"?"Batal":"Selesai",row.status==="done"?"fa-rotate-left":"fa-check","ghost compact risma-mini-action risma-coupon-status-action",()=>toggleRismaCoupon(row));
      const edit=rismaIconButton("Edit","fa-pen","ghost compact risma-mini-action",()=>openRismaCouponEdit(row));
      const del=rismaIconButton("Hapus","fa-trash-can","danger-soft compact risma-mini-action",()=>deleteRismaCoupon(row));
      const automatic=Boolean(row.autoSource);
      if(automatic){edit.disabled=true;del.disabled=true;edit.title="Kupon otomatis mengikuti Rank Minggu 4.";del.title=edit.title;}
      line.append(name,count,done,edit,del);
      const meta=document.createElement("div"); meta.className="item-meta risma-row-meta"; meta.textContent=`${row.status==="done"?"Sudah dibagikan":"Belum dibagikan"}${automatic?" · Otomatis · Rank Minggu 4":""}`;
      card.append(line,meta); list.appendChild(card);
    }
  }
  async function toggleRismaCoupon(row){ await api(`/api/risma/coupon/${encodeURIComponent(rismaCouponType)}/${row.no}`,{method:"PATCH",body:JSON.stringify({done:row.status!=="done"})}); await loadRisma(); }
  function openRismaCouponEdit(row){ $("risma-coupon-edit-no").value=row.no; $("risma-coupon-edit-name").value=row.name; fillRismaCouponCountSelect($("risma-coupon-edit-count"),row.count||1); setStatus($("risma-coupon-edit-status")); $("risma-coupon-edit-dialog").showModal(); }
  async function deleteRismaCoupon(row){ if(!confirm(`Hapus ${row.name} dari ${activeCouponGroup()?.label || "Kupon THR"}?`))return; await api(`/api/risma/coupon/${encodeURIComponent(rismaCouponType)}/${row.no}`,{method:"DELETE",body:"{}"}); await loadRisma(); }

  function syncRismaTemplateForm(){
    const settings=rismaDetail?.settings; const type=$("risma-template-type").value || "ngaji"; const tpl=settings?.couponTemplates?.[type] || {};
    $("risma-template-title").value=tpl.title||""; $("risma-template-slogan").value=tpl.slogan||""; $("risma-template-footer").value=tpl.footer||""; $("risma-template-palette").value=tpl.palette||"hijau";
  }

  function rismaCouponMax(){
    const value=Number(rismaDetail?.settings?.maxCouponsPerRecipient||3);
    return Number.isInteger(value)&&value>=1&&value<=20?value:3;
  }

  function fillRismaCouponCountSelect(select, selected=1){
    if(!select)return;
    const max=rismaCouponMax(); const wanted=Math.max(1,Math.min(max,Number(selected)||1));
    select.innerHTML="";
    for(let count=1;count<=max;count++){const option=document.createElement("option");option.value=String(count);option.textContent=`${count} kupon`;select.appendChild(option);}
    select.value=String(wanted);
  }

  function syncRismaCouponCountSelects(){
    fillRismaCouponCountSelect($("risma-coupon-add-count"), Number($("risma-coupon-add-count")?.value||1));
    fillRismaCouponCountSelect($("risma-coupon-edit-count"), Number($("risma-coupon-edit-count")?.value||1));
  }

  function renderRismaPrizeFields(){
    const settings = rismaDetail?.settings || {};
    const owner = rismaDetail?.role === "owner";
    const active = Boolean(rismaDetail?.activePeriod);
    const individualCount = Math.max(1, Math.min(100, Number($("risma-setting-rank")?.value || settings.individualWinnerCount || 10)));
    const teamCount = Math.max(1, Math.min(50, Number($("risma-setting-team")?.value || settings.teamWinnerCount || 3)));
    const individualHost = $("risma-individual-prize-fields");
    const teamHost = $("risma-team-prize-fields");
    const render = (host, count, map, attribute, unitLabel) => {
      if (!host) return;
      const previous = new Map([...host.querySelectorAll(`[${attribute}]`)].map(input => [input.getAttribute(attribute), input.value]));
      host.replaceChildren();
      for (let rank=1; rank<=count; rank++) {
        const label = document.createElement("label");
        label.className = "risma-prize-field";
        const title = document.createElement("span");
        title.textContent = `Juara ${rank}`;
        const input = document.createElement("input");
        input.type = "number"; input.min = "0"; input.max = "1000000000"; input.step = "1000"; input.inputMode = "numeric";
        input.setAttribute(attribute, String(rank));
        input.value = previous.get(String(rank)) ?? String(map?.[String(rank)] ?? 0);
        input.disabled = !owner || !active;
        input.setAttribute("aria-label", `Hadiah ${unitLabel} peringkat ${rank} dalam rupiah`);
        const suffix = document.createElement("small"); suffix.textContent = unitLabel;
        label.append(title, input, suffix); host.appendChild(label);
      }
    };
    render(individualHost, individualCount, settings.individualPrizeAmounts, "data-risma-prize-individual", "Rp / pemenang");
    render(teamHost, teamCount, settings.teamPrizePerMemberAmounts, "data-risma-prize-team", "Rp / anggota");
  }

  function renderRismaSettings(){
    const settings=rismaDetail?.settings; const owner=rismaDetail?.role==="owner"; const period=rismaDetail?.activePeriod;
    const form=$("risma-settings-form"), template=$("risma-template-form");
    for(const el of [...form.elements,...template.elements]) el.disabled=!owner || !period;
    $("risma-template-reset").disabled=!owner || !period;
    $("risma-team-rebuild-box").hidden=!owner;
    const week2Done=(rismaDetail?.weeks||[]).some(row=>Number(row.week)===2);
    const rebuild=$("risma-team-rebuild");
    rebuild.disabled=!owner || !period || week2Done || (rismaDetail?.scores||[]).length<3;
    $("risma-team-rebuild-note").textContent = week2Done
      ? "Minggu 2 sudah diinput. Susunan tim dikunci dan tidak dapat diacak ulang."
      : "Hanya Owner. Acak ulang tersedia sampai sebelum Minggu 2 diinput.";
    const defaultScoring={1:1,2:2,3:3,4:4,5:6,6:7.5,7:9};
    if(!settings){ $("risma-setting-khatam-password").value=""; $("risma-setting-rank").value="10"; $("risma-setting-team").value="3"; $("risma-setting-coupon-max").value="3"; $("risma-setting-ngaji").checked=true; $("risma-setting-taraweh").checked=true; $("risma-setting-tadarus").checked=true; $("risma-setting-jumat").checked=true; $("risma-setting-tadarus-auto-enabled").checked=true; $("risma-tadarus-min").value="15"; $("risma-tadarus-second").value="50"; $("risma-tadarus-third").value="75"; $("risma-tadarus-max").value="2"; for(let attendance=1;attendance<=7;attendance++) $("risma-setting-score-"+attendance).value=String(defaultScoring[attendance]); syncRismaCouponCountSelects(); syncRismaTemplateForm(); renderRismaPrizeFields(); return; }
    $("risma-setting-rank").value=String(settings.individualWinnerCount||10); $("risma-setting-team").value=String(settings.teamWinnerCount||3); $("risma-setting-coupon-max").value=String(settings.maxCouponsPerRecipient||3);
    $("risma-setting-ngaji").checked=settings.couponEnabled?.ngaji!==false; $("risma-setting-taraweh").checked=settings.couponEnabled?.taraweh!==false; $("risma-setting-tadarus").checked=settings.couponEnabled?.tadarus!==false; $("risma-setting-jumat").checked=settings.couponEnabled?.jumat!==false;
    const ts=settings.tadarus||{}; $("risma-setting-khatam-password").value=""; $("risma-setting-khatam-password").placeholder=ts.khatamPasswordConfigured?"Kosongkan jika tidak mengubah (sudah diatur)":"Buat sandi baru (minimal 4 karakter)"; $("risma-setting-tadarus-auto-enabled").checked=ts.enabled!==false; $("risma-tadarus-min").value=String(ts.minAttendancePercent??15); $("risma-tadarus-second").value=String(ts.secondAttendancePercent??50); $("risma-tadarus-third").value=String(ts.thirdAttendancePercent??75); $("risma-tadarus-max").value=String(ts.maxCoupons||2);
    for(let attendance=1;attendance<=7;attendance++) $("risma-setting-score-"+attendance).value=String(settings.scoring?.[attendance] ?? defaultScoring[attendance]);
    syncRismaCouponCountSelects(); syncRismaTemplateForm(); renderRismaPrizeFields();
  }

  function setDisabled(id, value){ const el=$(id); if(el) el.disabled=Boolean(value); }

  function rismaInvitationFormKey(){
    return [
      $("risma-publish-invite-event")?.value || "",
      $("risma-publish-invite-date")?.value || "",
      $("risma-publish-invite-time")?.value || "",
      $("risma-publish-invite-place")?.value || "",
      $("risma-publish-invite-note")?.value || ""
    ].map(value=>String(value).trim()).join("\u001f");
  }

  function rismaPublicationPayload(kind){
    if(kind==="announcement") return { title:$("risma-publish-announce-title").value, body:$("risma-publish-announce-body").value };
    if(kind==="invitation") {
      const key=rismaInvitationFormKey();
      if(key!==rismaInvitationDraftKey) rismaInvitationLetterNumber="";
      rismaInvitationDraftKey=key;
      return {
        event:$("risma-publish-invite-event")?.value || "",
        date:$("risma-publish-invite-date")?.value || "",
        time:$("risma-publish-invite-time")?.value || "",
        place:$("risma-publish-invite-place")?.value || "",
        note:$("risma-publish-invite-note")?.value || "",
        ...(rismaInvitationLetterNumber ? {letterNumber:rismaInvitationLetterNumber} : {})
      };
    }
    return {};
  }

  function placeRismaPublicationPreview(anchor){
    const box=$("risma-publication-preview-box");
    if(!box)return;
    const item=anchor?.closest?.(".risma-pub-item,.risma-archive-card");
    if(item) item.insertAdjacentElement("afterend",box);
    box.hidden=false;
    setTimeout(()=>{try{box.scrollIntoView({behavior:"smooth",block:"nearest"});}catch(_){ }},60);
  }

  function showRismaPublicationPreview(title, text, kind="", anchor=null){
    rismaPublicationPreviewKind = kind || "";
    $("risma-publication-preview-title").textContent = title || "Pratinjau publikasi";
    $("risma-publication-preview-text").value = String(text || "").trim();
    $("risma-publication-copy").disabled = !String(text || "").trim();
    if(anchor) placeRismaPublicationPreview(anchor);
    else $("risma-publication-preview-box").hidden=false;
  }

  function openRismaWeekPublishPrompt(week){
    rismaPendingPublishWeek=Number(week)||0;
    $("risma-week-publish-message").textContent=`Edit Minggu ${rismaPendingPublishWeek} sudah disimpan. Kirim update RISMA Game terbaru ke grup?`;
    setStatus($("risma-week-publish-status"));
    $("risma-week-publish-send").disabled=false;
    if(rismaDetail?.activePeriod?.isSimulation) setStatus($("risma-week-publish-status"),"Mode simulasi aktif: bot tetap akan mengirim ke grup untuk pengujian.","success");
    $("risma-week-publish-dialog").showModal();
  }

  async function sendRismaWeekUpdateToGroup(){
    const week=rismaPendingPublishWeek;
    setStatus($("risma-week-publish-status"),"Mengirim update RISMA Game…");
    $("risma-week-publish-send").disabled=true;
    try{
      const data=await api("/api/risma/publication/send",{method:"POST",body:JSON.stringify({kind:"rank",data:{}})});
      setStatus($("risma-week-publish-status"),data.message||"Update RISMA Game berhasil dikirim.","success");
      setStatus($("risma-publish-status"),data.message||`Update Minggu ${week} berhasil dikirim.`,"success");
      setTimeout(()=>{if($("risma-week-publish-dialog").open) $("risma-week-publish-dialog").close();},650);
    }catch(error){
      setStatus($("risma-week-publish-status"),error.message,"error");
      $("risma-week-publish-send").disabled=false;
    }
  }

  async function previewRismaPublication(kind, statusId){
    const el = statusId ? $(statusId) : $("risma-publication-preview-status");
    setStatus(el, "Membuat pratinjau…");
    setStatus($("risma-publication-preview-status"), "Membuat pratinjau…");
    try {
      const data = await api("/api/risma/publication/preview", { method:"POST", body:JSON.stringify({ kind, data: rismaPublicationPayload(kind) }) });
      if(kind==="invitation" && data.letterNumber) rismaInvitationLetterNumber=String(data.letterNumber);
      showRismaPublicationPreview(data.title, data.text, kind, el);
      setStatus(el, "Pratinjau siap.", "success");
      setStatus($("risma-publication-preview-status"), `${data.title || "Publikasi"} siap ditinjau.`, "success");
      switchRismaTab("publikasi");
    } catch (error) {
      setStatus(el, error.message, "error");
      setStatus($("risma-publication-preview-status"), error.message, "error");
    }
  }

  async function sendRismaPublication(kind, statusId, confirmText){
    if(confirmText && !confirm(confirmText)) return;
    const el = statusId ? $(statusId) : $("risma-publication-preview-status");
    setStatus(el, "Mengirim ke grup…");
    try {
      const data = await api("/api/risma/publication/send", { method:"POST", body:JSON.stringify({ kind, data: rismaPublicationPayload(kind) }) });
      if(kind==="invitation" && data.letterNumber) rismaInvitationLetterNumber=String(data.letterNumber);
      if(data.archive) upsertRismaArchive(data.archive);
      showRismaPublicationPreview(data.title, data.text, kind);
      setStatus(el, data.message || "Publikasi berhasil dikirim.", "success");
      setStatus($("risma-publication-preview-status"), data.message || "Publikasi berhasil dikirim.", "success");
    } catch (error) {
      setStatus(el, error.message, "error");
      setStatus($("risma-publication-preview-status"), error.message, "error");
    }
  }

  async function publishRismaRank(){
    if(!rismaDetail?.activePeriod)return;
    await sendRismaPublication("rank", "risma-publish-status", "Kirim Rank Solo dan Rank Squad ke semua grup RISMA yang terpasang?");
  }

  async function sendRismaPublicationPdf(kind, statusId){
    const el = statusId ? $(statusId) : $("risma-publication-preview-status");
    setStatus(el, "Membuat PDF dan mengirim ke WhatsApp Anda…");
    try {
      const data = await api("/api/risma/publication/pdf-self", { method:"POST", body:JSON.stringify({ kind, data: rismaPublicationPayload(kind) }) });
      if(kind==="invitation" && data.letterNumber) rismaInvitationLetterNumber=String(data.letterNumber);
      if(data.archive) upsertRismaArchive(data.archive);
      showRismaPublicationPreview(data.title, data.text, kind);
      setStatus(el, data.message || "PDF berhasil dikirim ke WhatsApp Anda.", "success");
      setStatus($("risma-publication-preview-status"), `${data.fileName || "PDF"} berhasil dikirim.`, "success");
      if(kind==="invitation") openRismaShareDialog({ kind, data:rismaPublicationPayload(kind), title:data.title, text:data.text, letterNumber:data.letterNumber || "", event:data.event || "", fileName:data.fileName || "" });
    } catch (error) {
      setStatus(el, error.message, "error");
      setStatus($("risma-publication-preview-status"), error.message, "error");
    }
  }

  async function rismaOwnerCreatePeriod(){
    const year = Number($("risma-owner-period-year").value);
    const password = String($("risma-period-manager-password").value || "");
    if(!Number.isInteger(year) || year < 1400 || year > 1600){setStatus($("risma-owner-period-status"),"Tahun Hijriah harus 1400–1600.","error");return;}
    if(password.length < 6){setStatus($("risma-owner-period-status"),"Masukkan Sandi Operasional RISMA (minimal 6 karakter).","error");return;}
    if(!confirm(`Aktifkan season RISMA Game Ramadan ${year} H?`))return;
    setStatus($("risma-owner-period-status"),"Memverifikasi sandi dan membuat season…");
    try{
      const data=await api("/api/risma/period",{method:"POST",body:JSON.stringify({hijriYear:year,password})});
      $("risma-period-manager-password").value="";
      rismaDetail=data.risma;renderRisma();setStatus($("risma-owner-period-status"),`Season RISMA Game Ramadan ${year} H aktif.`,`success`);
    } catch(error){ $("risma-period-manager-password").value=""; setStatus($("risma-owner-period-status"),error.message,"error"); }
  }

  async function saveRismaManagerPassword(){
    const input=$("risma-manager-password-input");
    const password=String(input?.value || "");
    if(password.length<6 || password.length>64){setStatus($("risma-manager-password-status"),"Sandi harus 6–64 karakter.","error");return;}
    if(!confirm("Simpan Sandi Operasional RISMA baru? Sandi lama akan diganti."))return;
    setStatus($("risma-manager-password-status"),"Menyimpan sandi…");
    try{
      const data=await api("/api/risma/manager-password",{method:"PUT",body:JSON.stringify({password})});
      input.value="";rismaDetail=data.risma;renderRisma();
      setStatus($("risma-manager-password-status"),"Sandi Operasional RISMA berhasil disimpan.","success");
    }catch(error){setStatus($("risma-manager-password-status"),error.message,"error");}
  }

  async function rismaOwnerClosePeriod(){
    const period=rismaDetail?.activePeriod;
    if(!period || period.isSimulation)return;
    if(!confirm(`Tutup periode Ramadan ${period.hijriYear} H? Data tetap tersimpan.`))return;
    setStatus($("risma-owner-period-status"),"Menutup periode…");
    try{const data=await api(`/api/risma/period/${encodeURIComponent(period.id)}/close`,{method:"POST",body:"{}"});rismaDetail=data.risma;renderRisma();setStatus($("risma-owner-period-status"),"Periode ditutup. Data tetap tersimpan.","success");}
    catch(error){setStatus($("risma-owner-period-status"),error.message,"error");}
  }

  async function rismaSimulationAction(action){
    const year = Number($("risma-owner-simulation-year").value || rismaDetail?.activePeriod?.hijriYear || 1448);
    const labels={start:"Memulai simulasi…",seed:"Mengisi data contoh…",reset:"Mereset simulasi…",end:"Mengakhiri simulasi…"};
    const endpoint={start:"start",seed:"seed",reset:"reset",end:"end"}[action];
    if(!endpoint)return;
    if(action==="reset" && !confirm("Kosongkan seluruh data simulasi? Data asli tidak berubah."))return;
    if(action==="end" && !confirm("Selesaikan simulasi dan kembali ke data asli?"))return;
    setStatus($("risma-owner-simulation-status"),labels[action]||"Memproses…");
    try{
      const selectedGroup = rismaDetail?.simulationGroupId || "";
      if (action === "start" && !selectedGroup) { setStatus($("risma-owner-simulation-status"), "Owner perlu memilih grup latihan terlebih dahulu.", "error"); return; }
      const body=action === "start" ? JSON.stringify({hijriYear:year}) : "{}";
      const data=await api(`/api/risma/simulation/${endpoint}`,{method:"POST",body});
      rismaDetail=data.risma;
      renderRisma();
      const message=action==="start"?`Latihan Ramadan ${year} H aktif. ${data.delivery?.message || ""}`:action==="seed"?"Roster contoh sudah dicek; data latihan yang sudah ada tetap dipertahankan.":action==="reset"?`Data latihan diulang. ${data.delivery?.message || "SOP dapat dibuka kembali di grup latihan."}`:"Latihan selesai. Kembali ke periode asli.";
      setStatus($("risma-owner-simulation-status"),message, action==="start" && data.delivery?.sent===false ? "warning" : "success");
    }catch(error){setStatus($("risma-owner-simulation-status"),error.message,"error");}
  }

  async function saveRismaSimulationGroup(){
    const select = $("risma-simulation-group");
    const groupId = String(select?.value || "").trim();
    if (!groupId) { setStatus($("risma-owner-simulation-status"), "Pilih grup latihan terlebih dahulu.", "error"); return; }
    setStatus($("risma-owner-simulation-status"), "Menyimpan grup latihan…");
    try {
      const data = await api("/api/risma/simulation/group", { method:"PUT", body:JSON.stringify({ groupId }) });
      rismaDetail = data.risma;
      renderRisma();
      setStatus($("risma-owner-simulation-status"), "Grup latihan berhasil disimpan. Grup produksi tidak akan digunakan untuk simulasi.", "success");
    } catch (error) {
      setStatus($("risma-owner-simulation-status"), error.message, "error");
    }
  }

  async function toggleRismaIntake(type){
    const list = rismaDetail?.registrationLists?.[type] || { open:false, groupId:"" };
    const groupId = String($(`risma-intake-group-${type}`)?.value || list.groupId || "").trim();
    const open = !list.open;
    if (open && !groupId) { setStatus($(`risma-intake-message-${type}`), "Pilih grup pendaftaran terlebih dahulu.", "error"); return; }
    const label = type === "ngaji" ? "Kupon Ngaji" : type === "jumat" ? "Kupon Jumat" : "Peserta RISMA Game";
    if (open && !confirm(`Buka pendaftaran ${label} di grup yang dipilih? Bot akan mengirim petunjuk pendaftaran ke grup.`)) return;
    setStatus($(`risma-intake-message-${type}`), open ? "Membuka pendaftaran…" : "Menutup pendaftaran…");
    try {
      const data = await api(`/api/risma/intake/${type}`, { method:"PUT", body:JSON.stringify({ open, groupId }) });
      rismaDetail = data.risma;
      renderRisma();
      const message = data.delivery?.message || (open ? "Pendaftaran dibuka." : "Pendaftaran ditutup.");
      setStatus($(`risma-intake-message-${type}`), message, data.delivery?.sent === false ? "warning" : "success");
    } catch (error) {
      setStatus($(`risma-intake-message-${type}`), error.message, "error");
    }
  }

  async function importRismaIntake(type){
    const host = $(`risma-intake-list-${type}`);
    const selected = [...(host?.querySelectorAll("[data-intake-id]:checked") || [])];
    const ids = selected.map(input => input.dataset.intakeId).filter(Boolean);
    if (!ids.length) { setStatus($(`risma-intake-message-${type}`), "Pilih minimal satu pendaftar untuk diimpor.", "error"); return; }
    const allocations = ids.map(id => ({ id, count:Number([...host.querySelectorAll("[data-intake-count]")].find(input => input.dataset.intakeCount === id)?.value || 1) }));
    const allowSimilar = Boolean(host?.querySelector(`[data-intake-allow-similar="${type}"]`)?.checked);
    const kindLabel = type === "ngaji" ? "Kupon Ngaji" : type === "jumat" ? "Kupon Jumat" : "peserta RISMA Game";
    if (!confirm(`Impor ${ids.length} pendaftar terpilih ke ${kindLabel}? Data akan menjadi bagian dari periode aktif${allowSimilar ? ". Nama yang mirip akan tetap diimpor setelah Anda menyetujui pemeriksaannya." : ""}.`)) return;
    setStatus($(`risma-intake-message-${type}`), "Memeriksa dan mengimpor pendaftar…");
    try {
      const data = await api(`/api/risma/intake/${type}/import`, { method:"POST", body:JSON.stringify({ ids, allocations, allowSimilar }) });
      rismaDetail = data.risma;
      renderRisma();
      setStatus($(`risma-intake-message-${type}`), `${data.imported} pendaftar diproses · ${data.added} data baru ditambahkan.`, "success");
    } catch (error) {
      setStatus($(`risma-intake-message-${type}`), error.message, "error");
    }
  }

  function updateRismaCouponPrintSummary(){
    const group = rismaDetail?.couponTypes || [];
    const selector = $("risma-print-coupon-type")?.value || "semua";
    const perPage = Number($("risma-print-coupon-layout")?.value || 6);
    const sheets = Math.max(1, Number($("risma-print-coupon-sheets")?.value || 1));
    const activeTypes = selector === "semua" ? group.filter(x=>x.enabled) : group.filter(x=>x.type===selector && x.enabled);
    const pages = activeTypes.length * sheets;
    const total = pages * perPage;
    const dataCount = activeTypes.reduce((sum,row)=>sum+Number(row.stats?.coupons||0),0);
    if ($("risma-print-coupon-summary")) $("risma-print-coupon-summary").textContent = activeTypes.length
      ? `${activeTypes.map(x=>x.label).join(" · ")} • ${pages} lembar A4 • ${perPage} kupon/lembar • ${total} kupon kosong. Data penerima saat ini: ${dataCount} kupon.`
      : "Jenis kupon ini sedang tidak aktif pada periode sekarang.";
  }

  async function printRismaCouponsPdf(){
    const selector=$("risma-print-coupon-type").value;
    const perPage=Number($("risma-print-coupon-layout").value||6);
    const sheets=Number($("risma-print-coupon-sheets").value||1);
    if(!Number.isInteger(sheets)||sheets<1||sheets>100){setStatus($("risma-print-coupon-status"),"Jumlah lembar harus 1-100.","error");return;}
    setStatus($("risma-print-coupon-status"),"Membuat PDF Kupon THR…");
    try{
      const data=await api("/api/risma/coupon-print/pdf-self",{method:"POST",body:JSON.stringify({selector,perPage,sheets})});
      setStatus($("risma-print-coupon-status"),`${data.message} ${data.totalSheets||0} lembar · ${data.totalCoupons||0} kupon.`,"success");
    }catch(error){setStatus($("risma-print-coupon-status"),error.message,"error");}
  }


  function updateRismaTarawihAttendancePrintSummary(){
    const week=$("risma-print-tarawih-attendance-week")?.value||"all";
    const summary=$("risma-print-tarawih-attendance-summary");
    if(!summary) return;
    summary.textContent = week==="all"
      ? "4 lembar A4 · 2 kartu berdampingan · hitam putih · Minggu 1-4."
      : `1 lembar A4 · 2 kartu berdampingan · hitam putih · Minggu ${week}.`;
  }

  async function printRismaTarawihAttendancePdf(){
    const week=$("risma-print-tarawih-attendance-week")?.value||"all";
    const status=$("risma-print-tarawih-attendance-status");
    setStatus(status,"Membuat Kartu Kendali Kehadiran Tarawih…");
    try{
      const data=await api("/api/risma/tarawih-attendance/pdf-self",{method:"POST",body:JSON.stringify({week})});
      setStatus(status,`${data.message||"PDF berhasil dikirim ke WhatsApp Anda."} ${data.totalPages||0} lembar · 2 kartu/lembar.`,"success");
    }catch(error){setStatus(status,error.message,"error");}
  }
  function upsertRismaArchive(row){
    if(!row?.id) return;
    const index=rismaArchives.findIndex(item=>item.id===row.id);
    if(index>=0) rismaArchives[index]=row;
    else rismaArchives.unshift(row);
    renderRismaArchives();
    setStatus($("risma-archive-status"), `${rismaArchives.length} arsip terbaru.`);
  }

  function closeRismaShareDialog(){
    const dialog=$("risma-share-dialog");
    if(dialog?.open) dialog.close();
    rismaShareDraft=null;
  }

  async function fetchRismaShareFile(){
    if(!rismaShareDraft?.kind) throw new Error("Data undangan untuk dibagikan belum tersedia.");
    const response=await apiRaw("/api/risma/publication/file",{method:"POST",body:JSON.stringify({kind:rismaShareDraft.kind,data:rismaShareDraft.data})});
    const blob=await response.blob();
    const fileName=rismaShareDraft.fileName || "undangan-risma.pdf";
    return new File([blob],fileName,{type:"application/pdf"});
  }

  async function shareRismaText(){
    const draft=rismaShareDraft;
    if(!draft?.text) throw new Error("Teks undangan belum tersedia.");
    window.location.href=`whatsapp://send?text=${encodeURIComponent(draft.text)}`;
  }

  async function shareRismaPdf(){
    const file=await fetchRismaShareFile();
    if(navigator.share && (!navigator.canShare || navigator.canShare({files:[file]}))){
      await navigator.share({title:rismaShareDraft.title||"Undangan RISMA",text:`${rismaShareDraft.title||"Undangan RISMA"} · ${rismaShareDraft.letterNumber||""}`,files:[file]});
      return;
    }
    throw new Error("Perangkat/browser ini belum mendukung berbagi file PDF langsung. Gunakan tombol PDF di Arsip untuk membuka file, lalu bagikan dari aplikasi WhatsApp.");
  }

  async function runRismaShare(action){
    const status=$("risma-share-status");
    const buttons=["risma-share-pdf-group","risma-share-text-group","risma-share-pdf-person","risma-share-text-person"];
    buttons.forEach(id=>setDisabled(id,true));
    const isGroup=action.endsWith("-group");
    setStatus(status,isGroup ? "PROxyz sedang mengirim ke grup RISMA yang ter-install…" : "Membuka menu berbagi WhatsApp…");
    try{
      if(isGroup){
        if(!rismaShareDraft?.kind) throw new Error("Data undangan untuk dikirim belum tersedia.");
        const endpoint=action==="pdf-group" ? "/api/risma/publication/pdf-group" : "/api/risma/publication/share-group";
        const result=await api(endpoint,{method:"POST",body:JSON.stringify({kind:rismaShareDraft.kind,data:rismaShareDraft.data})});
        setStatus(status,result.message || `Berhasil dikirim ke ${result.sent || 0} grup RISMA.`,"success");
        return;
      }
      if(action==="pdf-person") await shareRismaPdf();
      else await shareRismaText();
      setStatus(status,"Menu berbagi selesai dibuka.","success");
    }catch(error){
      if(String(error?.name||"")!=="AbortError") setStatus(status,error.message||"Berbagi dibatalkan.","error");
    }finally{
      buttons.forEach(id=>setDisabled(id,false));
    }
  }

  function openRismaShareDialog(draft){
    rismaShareDraft=draft;
    const dialog=$("risma-share-dialog");
    if(!dialog)return;
    $("risma-share-number").textContent=draft.letterNumber||"-";
    $("risma-share-event").textContent=draft.event||"-";
    $("risma-share-note").textContent=rismaDetail?.activePeriod?.isSimulation
      ? "PDF sudah dikirim ke WhatsApp Anda. Mode simulasi tidak mengubah data asli; bot tetap dapat mengirim ke grup."
      : "PDF sudah dikirim ke WhatsApp Anda dan undangan sudah masuk Arsip Publikasi. Pilih cara berbagi berikut.";
    setStatus($("risma-share-status"));
    dialog.showModal();
  }

  async function loadRismaArchives(){
    setStatus($("risma-archive-status"),"Memuat arsip…");
    const data=await api("/api/risma/publications?limit=30");
    rismaArchives=data.archives||[];
    renderRismaArchives();
    setStatus($("risma-archive-status"),rismaArchives.length?`${rismaArchives.length} arsip terbaru.`:"Belum ada publikasi yang diarsipkan.");
  }

  function rismaArchiveIcon(kind){
    if(kind==="undangan")return "fa-envelope-open-text";
    if(kind==="pengumuman")return "fa-bullhorn";
    if(kind==="poin_rules")return "fa-moon";
    if(["poin","poin_full"].includes(kind))return "fa-ranking-star";
    if(kind.includes("coupon"))return "fa-ticket";
    return "fa-file-lines";
  }

  function renderRismaArchives(){
    const list=$("risma-archive-list"); list.replaceChildren();
    $("risma-archive-count").textContent=`${rismaArchives.length} arsip`;
    if(!rismaArchives.length){list.appendChild(emptyBox("Belum ada arsip publikasi."));return;}
    for(const row of rismaArchives){
      const card=document.createElement("article");card.className="risma-archive-card";
      const icon=document.createElement("span");icon.className="risma-log-icon";icon.innerHTML=`<i class="fa-solid ${rismaArchiveIcon(row.kind||"")}"></i>`;
      const info=document.createElement("div");info.className="risma-archive-info";
      const title=document.createElement("strong");title.textContent=row.title||"Publikasi RISMA";
      const meta=document.createElement("span");
      if(row.kind==="undangan") meta.textContent=`Nomor surat: ${row.letterNumber || row.draft?.letterNumber || "-"}${row.dibuatPada?` · ${dateTimeFmt.format(new Date(row.dibuatPada))}`:""}`;
      else meta.textContent=`${row.hijriYear?`Ramadan ${row.hijriYear} H · `:""}${row.dibuatPada?dateTimeFmt.format(new Date(row.dibuatPada)):"—"}`;
      info.append(title,meta);
      const actions=document.createElement("div");actions.className="risma-archive-actions";
      const preview=button("Lihat","ghost compact",()=>rismaArchiveAction(row,"preview",card));preview.innerHTML='<i class="fa-solid fa-eye"></i> Lihat';
      const send=button("Kirim","ghost compact",()=>rismaArchiveAction(row,"send",card));send.innerHTML='<i class="fa-brands fa-whatsapp"></i> Kirim';
      const pdf=button("PDF","ghost compact",()=>rismaArchiveAction(row,"pdf-self",card));pdf.innerHTML='<i class="fa-solid fa-file-pdf"></i> PDF';
      actions.append(preview,send,pdf);
      if(rismaDetail?.role==="owner" && row.kind==="undangan"){
        const del=button("Hapus","danger-soft compact",()=>deleteRismaArchive(row));del.innerHTML='<i class="fa-solid fa-trash-can"></i> Hapus';actions.append(del);
      }
      card.append(icon,info,actions);list.appendChild(card);
    }
  }

  async function rismaArchiveAction(row,action,anchor=null){
    if(action==="send"&&!confirm(`Kirim ulang arsip ini ke semua grup RISMA?\n\n${row.title}`))return;
    setStatus($("risma-archive-status"),action==="preview"?"Membuka arsip…":action==="send"?"Mengirim ulang arsip…":"Membuat PDF arsip…");
    try{
      const data=await api(`/api/risma/publications/${encodeURIComponent(row.id)}/${action}`,{method:"POST",body:"{}"});
      if(data.text)showRismaPublicationPreview(data.title,data.text,"archive",anchor);
      setStatus($("risma-archive-status"),data.message||"Arsip siap.","success");
    }catch(error){setStatus($("risma-archive-status"),error.message,"error");}
  }

  async function deleteRismaArchive(row){
    if(!confirm(`Hapus arsip undangan ini?

${row.title}

Nomor surat yang terhapus dapat dipakai kembali jika menjadi nomor terakhir.`))return;
    setStatus($("risma-archive-status"),"Menghapus arsip undangan…");
    try{
      const data=await api(`/api/risma/publications/${encodeURIComponent(row.id)}`,{method:"DELETE",body:"{}"});
      await loadRismaArchives();
      setStatus($("risma-archive-status"),data.message||"Arsip undangan dihapus.","success");
    }catch(error){setStatus($("risma-archive-status"),error.message,"error");}
  }

  async function saveRismaSignatures(){
    const chair=$("risma-signature-chair").value.trim();
    const advisor=$("risma-signature-advisor").value.trim();
    setStatus($("risma-signature-status"),"Menyimpan penandatangan…");
    try{
      const data=await api("/api/risma/signatures",{method:"PUT",body:JSON.stringify({chair,advisor})});
      rismaDetail=data.risma;renderRisma();setStatus($("risma-signature-status"),"Penandatangan PDF tersimpan.","success");
    }catch(error){setStatus($("risma-signature-status"),error.message,"error");}
  }

  function renderRismaPeriodHistory(){
    const list=$("risma-period-history-list"); if(!list)return; list.replaceChildren();
    const rows=(rismaDetail?.periodHistory||[]).slice().sort((a,b)=>Number(b.hijriYear||0)-Number(a.hijriYear||0));
    if(!rows.length){list.appendChild(emptyBox("Belum ada riwayat periode Ramadan."));return;}
    for(const row of rows){
      const card=document.createElement("article");card.className="risma-period-history-card";
      const info=document.createElement("div");info.className="risma-period-history-info";
      const title=document.createElement("strong");title.textContent=`Ramadan ${row.hijriYear} H`;
      const meta=document.createElement("span");meta.textContent=`${row.status==="active"?"Aktif":"Ditutup"} · ${row.participants||0} peserta · ${row.weeks||0}/4 minggu · ${row.coupons||0} kupon`;
      info.append(title,meta);
      const side=document.createElement("div");side.className="risma-period-history-side";
      const chip=document.createElement("span");chip.className=row.status==="active"?"status-chip done":"status-chip pending";chip.textContent=row.status==="active"?"Aktif":"Arsip";
      const view=button("Lihat rekap","ghost compact",()=>openRismaPeriodHistory(row));view.innerHTML='<i class="fa-solid fa-chart-simple"></i> Lihat rekap';
      side.append(chip,view);
      if(rismaDetail?.role==="owner"){
        const del=button("Hapus","danger-soft compact",()=>deleteRismaPeriod(row));del.innerHTML='<i class="fa-solid fa-trash-can"></i> Hapus';side.appendChild(del);
      }
      card.append(info,side);list.appendChild(card);
    }
  }

  async function openRismaPeriodHistory(row){
    setStatus($("risma-period-history-status"),"Memuat rekap periode…");
    try{
      const data=await api(`/api/risma/periods/${encodeURIComponent(row.id)}/summary`);
      renderRismaHistoricalSummary(data.period);$("risma-period-summary-dialog").showModal();setStatus($("risma-period-history-status"));
    }catch(error){setStatus($("risma-period-history-status"),error.message,"error");}
  }

  async function deleteRismaPeriod(row){
    if(rismaDetail?.role!=="owner")return;
    const phrase=`HAPUS ${row.hijriYear}`;
    const typed=prompt(`Hapus permanen periode Ramadan ${row.hijriYear} H beserta poin, tim, kupon, dan publikasinya?\n\nBackup pemulihan akan disimpan di Aktivitas Owner.\nKetik: ${phrase}`);
    if(String(typed||"").trim().toUpperCase()!==phrase)return;
    setStatus($("risma-period-history-status"),`Menghapus Ramadan ${row.hijriYear} H…`);
    try{
      const data=await api(`/api/risma/period/${encodeURIComponent(row.id)}`,{method:"DELETE",body:"{}"});
      await loadRisma();
      setStatus($("risma-period-history-status"),data.message||"Periode dihapus. Backup tersimpan di Aktivitas.","success");
    }catch(error){setStatus($("risma-period-history-status"),error.message,"error");}
  }

  function renderRismaHistoricalSummary(period){
    $("risma-period-summary-title").textContent=`Ramadan ${period.hijriYear} H`;
    const metrics=$("risma-period-summary-metrics");metrics.replaceChildren();
    for(const [label,value] of [["Peserta",period.participants],["Minggu",`${period.weeks}/4`],["Tim",period.teams],["Kupon",period.coupons]]){
      const card=document.createElement("article");card.className="metric-card";
      const labelEl=document.createElement("span");labelEl.textContent=String(label);
      const valueEl=document.createElement("b");valueEl.textContent=String(value);
      card.append(labelEl,valueEl);metrics.appendChild(card);
    }
    const participants=$("risma-period-summary-participants");participants.replaceChildren();
    if(!(period.scores||[]).length)participants.appendChild(emptyBox("Belum ada data peserta."));
    else(period.scores||[]).forEach((row,index)=>{
      const card=document.createElement("article");card.className=`risma-history-rank-row${row.disqualified?" disqualified":""}`;
      const name=document.createElement("b");if(row.disqualified)name.className="risma-disqualified-name";name.textContent=`${row.disqualified?"—":`${index+1}.`} ${row.name}`;
      const meta=document.createElement("span");meta.textContent=`${participantWeekSummary(row)}${row.disqualified?" · DISKUALIFIKASI":""}`;
      const points=document.createElement("strong");points.textContent=`${number.format(row.totalPoints||0)} poin`;
      card.append(name,meta,points);participants.appendChild(card);
    });
    const teams=$("risma-period-summary-teams");teams.replaceChildren();
    if(!(period.teamRows||[]).length)teams.appendChild(emptyBox("Belum ada data tim."));
    else(period.teamRows||[]).forEach((row,index)=>{
      const card=document.createElement("article");card.className="risma-history-team-row";
      const name=document.createElement("b");name.textContent=row.disqualified?`— ${row.name}`:`${index+1}. ${row.name}`;
      const meta=document.createElement("span");meta.textContent=`Ø ${number.format(row.averagePoints||0)} poin · Total ${number.format(row.totalPoints||0)} poin`;
      const members=document.createElement("small");members.textContent=(row.members||[]).map(x=>x.name).join(" · ");
      card.append(name,meta,members);teams.appendChild(card);
    });
    const coupons=$("risma-period-summary-coupons");coupons.replaceChildren();
    for(const row of period.couponTypes||[]){
      const card=document.createElement("article");card.className="metric-card";
      const label=document.createElement("span");label.textContent=String(row.label||"");
      const total=document.createElement("b");total.textContent=wholeNumber.format(row.stats?.coupons||0);
      const recipients=document.createElement("small");recipients.textContent=`${wholeNumber.format(row.stats?.recipients||0)} penerima`;
      card.append(label,total,recipients);coupons.appendChild(card);
    }
    setStatus($("risma-period-summary-status"),period.status==="active"?"Periode ini masih aktif.":"Data lama hanya ditampilkan dan tidak diubah.");
  }

  async function loadRismaLogs(){
    if(rismaDetail?.role!=="owner")return;
    setStatus($("risma-log-status"),"Memuat aktivitas…");
    const data=await api("/api/risma/logs?limit=120");
    rismaLogs=data.logs||[];
    renderRismaLogs();
    setStatus($("risma-log-status"),rismaLogs.length?`${rismaLogs.length} perubahan terbaru.`:"Belum ada perubahan yang tercatat.");
  }

  function rismaLogIcon(action){
    if(action.includes("delete"))return "fa-trash-can";
    if(action.includes("restore"))return "fa-rotate-left";
    if(action.includes("publication"))return "fa-paper-plane";
    if(action.includes("week"))return "fa-star";
    if(action.includes("coupon"))return "fa-ticket";
    if(action.includes("simulation"))return "fa-flask";
    if(action.includes("period"))return "fa-calendar-days";
    if(action.includes("settings"))return "fa-sliders";
    return "fa-clock-rotate-left";
  }

  function renderRismaLogs(){
    const list=$("risma-log-list"); list.replaceChildren();
    const rows=rismaLogs.filter(row=>rismaLogSourceFilter==="all"||String(row.source||"web")==rismaLogSourceFilter);
    if(!rows.length){list.appendChild(emptyBox(rismaLogs.length?"Tidak ada perubahan dari pilihan ini.":"Belum ada perubahan RISMA."));return;}
    for(const row of rows){
      const card=document.createElement("article"); card.className="risma-log-card";
      const icon=document.createElement("span"); icon.className="risma-log-icon"; icon.innerHTML=`<i class="fa-solid ${rismaLogIcon(row.action||"")}"></i>`;
      const info=document.createElement("div"); info.className="risma-log-info";
      const title=document.createElement("strong"); title.textContent=row.label||"Aktivitas RISMA";
      const meta=document.createElement("span");
      const source=String(row.source||"web")==="wa"?"WhatsApp":"Web";
      meta.textContent=`${source} · ${row.actorName||"Admin"} · ${row.dibuatPada?dateTimeFmt.format(new Date(row.dibuatPada)):"—"}`;
      const detail=document.createElement("p"); detail.textContent=row.detail||"";
      info.append(title,meta); if(row.detail)info.append(detail);
      card.append(icon,info);
      const side=document.createElement("div"); side.className="risma-log-side";
      if(row.dipulihkanPada){const chip=document.createElement("span");chip.className="status-chip done";chip.textContent="Dipulihkan";side.appendChild(chip);}
      else if(row.reversible){const restore=button("Pulihkan","ghost compact",()=>restoreRismaLog(row));restore.innerHTML='<i class="fa-solid fa-rotate-left"></i> Pulihkan';side.appendChild(restore);}
      card.appendChild(side);list.appendChild(card);
    }
  }

  async function restoreRismaLog(row){
    if(!confirm(`Pulihkan aktivitas ini?

${row.label}`))return;
    setStatus($("risma-log-status"),"Memulihkan aktivitas…");
    try{
      const data=await api(`/api/risma/logs/${encodeURIComponent(row.id)}/restore`,{method:"POST",body:"{}"});
      rismaLogs=data.logs||[]; rismaDetail=data.risma||rismaDetail; renderRisma(); renderRismaLogs();
      setStatus($("risma-log-status"),"Aktivitas berhasil dipulihkan.","success");
    }catch(error){setStatus($("risma-log-status"),error.message,"error");}
  }

  async function saveRismaSettings(event){
    event.preventDefault();
    setStatus($("risma-settings-status"),"Menyimpan pengaturan…");
    try{
      const scoring={};
      for(let attendance=1;attendance<=7;attendance++) scoring[attendance]=$("risma-setting-score-"+attendance).value;
      const collectPrizeMap = selector => Object.fromEntries([...document.querySelectorAll(selector)].map(input => [input.getAttribute(selector.includes("individual") ? "data-risma-prize-individual" : "data-risma-prize-team"), Number(input.value || 0)]));
      const individualPrizeAmounts = collectPrizeMap("[data-risma-prize-individual]");
      const teamPrizePerMemberAmounts = collectPrizeMap("[data-risma-prize-team]");
      const data=await api("/api/risma/settings",{
        method:"PUT",
        body:JSON.stringify({
          individualWinnerCount:Number($("risma-setting-rank").value),
          teamWinnerCount:Number($("risma-setting-team").value),
          individualPrizeAmounts,
          teamPrizePerMemberAmounts,
          maxCouponsPerRecipient:Number($("risma-setting-coupon-max").value),
          scoring,
          couponEnabled:{ngaji:$("risma-setting-ngaji").checked,taraweh:$("risma-setting-taraweh").checked,tadarus:$("risma-setting-tadarus").checked,jumat:$("risma-setting-jumat").checked},
          tadarus:{enabled:$("risma-setting-tadarus-auto-enabled").checked,minAttendancePercent:Number($("risma-tadarus-min").value),secondAttendancePercent:Number($("risma-tadarus-second").value),thirdAttendancePercent:Number($("risma-tadarus-third").value),maxCoupons:Number($("risma-tadarus-max").value),khatamPassword:$("risma-setting-khatam-password").value.trim() || undefined}
        })
      });
      rismaDetail=data.risma;
      $("risma-setting-khatam-password").value="";
      renderRisma();
      setStatus($("risma-settings-status"),"Aturan, hadiah Player Rank, dan hadiah Squad Rank berhasil disimpan.","success");
    }catch(error){setStatus($("risma-settings-status"),error.message,"error");}
  }

  async function saveRismaTemplate(event){ event.preventDefault(); const type=$("risma-template-type").value; setStatus($("risma-template-status"),"Menyimpan template…"); try{const data=await api(`/api/risma/coupon-template/${encodeURIComponent(type)}`,{method:"PUT",body:JSON.stringify({title:$("risma-template-title").value,slogan:$("risma-template-slogan").value,footer:$("risma-template-footer").value,palette:$("risma-template-palette").value})});rismaDetail=data.risma;renderRisma();setStatus($("risma-template-status"),"Template tersimpan.","success");}catch(error){setStatus($("risma-template-status"),error.message,"error");}}
  async function resetRismaTemplate(){ const type=$("risma-template-type").value;if(!confirm("Kembalikan template kupon ini ke desain bawaan?"))return;setStatus($("risma-template-status"),"Mengembalikan template…");try{const data=await api(`/api/risma/coupon-template/${encodeURIComponent(type)}`,{method:"POST",body:"{}"});rismaDetail=data.risma;renderRisma();setStatus($("risma-template-status"),"Template kembali ke default.","success");}catch(error){setStatus($("risma-template-status"),error.message,"error");}}

  function openRismaManager(){ $("risma-manager-form").reset(); setStatus($("risma-manager-status")); $("risma-manager-dialog").showModal(); }
  async function removeRismaManager(person){ if(!confirm(`Hapus ${person.name} dari Admin RISMA?`))return; await api(`/api/risma/admin/${encodeURIComponent(person.ref)}`,{method:"DELETE",body:"{}"}); await loadRisma(); }


  // ---------- TERNAK ----------
  async function loadTernakIndex(forceDetail=false){
    const data=await api("/api/ternak"); ternakList=data.ternak||[]; ternakJenis=data.jenis||[];
    fillSelect($("ternak-select"),ternakList,row=>`${row.nama} · ${row.jenis} · ${row.role}`);
    $("ternak-create").hidden=!me?.isOwner; $("ternak-kind-create").hidden=!(data.canCreateJenis ?? me?.isOwner);
    if(!ternakList.length){ activeTernak=""; ternakDetail=null; $("ternak-content").hidden=true; $("ternak-empty").hidden=false; return; }
    $("ternak-empty").hidden=true;
    const wanted=activeTernak && ternakList.some(x=>x.id===activeTernak)?activeTernak:ternakList[0].id;
    $("ternak-select").value=wanted;
    if(forceDetail || !ternakDetail || activeTernak!==wanted) await loadTernak(wanted); else renderTernak();
  }

  async function loadTernak(id){ activeTernak=id; $("ternak-select").value=id; const data=await api(`/api/ternak/${encodeURIComponent(id)}`); ternakDetail=data.ternak; $("ternak-content").hidden=false; renderTernak(); }

  function switchTernakTab(tab){ activeTernakTab=["populasi","aktivitas","keuangan","reproduksi","pengelola"].includes(tab)?tab:"populasi"; document.querySelectorAll("[data-ternak-tab]").forEach(el=>el.classList.toggle("active",el.dataset.ternakTab===activeTernakTab)); for(const name of ["populasi","aktivitas","keuangan","reproduksi","pengelola"]) $("ternak-"+name+"-panel").hidden=name!==activeTernakTab; }

  function renderTernak(){
    if(!ternakDetail)return; const d=ternakDetail; $("ternak-name").textContent=d.nama; $("ternak-kind").textContent=d.jenisNama||"Ternak"; $("ternak-mode").textContent=`${d.mode==="individu"?"Pencatatan per ekor":"Pencatatan kelompok/batch"} · ${d.grup||0} grup`; $("ternak-role").textContent=d.role;
    $("ternak-active").textContent=wholeNumber.format(d.stats?.totalAktif||0); $("ternak-income").textContent=rupiah.format(d.finance?.totalMasuk||0); $("ternak-expense").textContent=rupiah.format(d.finance?.totalKeluar||0); $("ternak-profit").textContent=rupiah.format(d.finance?.selisih||0);
    $("ternak-pop-title").textContent=d.mode==="individu"?"Ternak per ekor":"Batch/populasi"; $("ternak-feed-total").textContent=rupiah.format(d.activity?.pakan?.totalBiaya||0); $("ternak-health-total").textContent=rupiah.format(d.activity?.kesehatan?.totalBiaya||0); $("ternak-manager-add").hidden=d.role!=="owner";
    renderTernakItems(); renderTernakActivities(); renderTernakFinance(); renderTernakReproduction(); renderManagerList($("ternak-manager-list"),d.managers,{remove:removeTernakManager}); switchTernakTab(activeTernakTab);
  }

  function renderManagerList(list, managers, {remove}={}){
    list.replaceChildren(); if(!managers){list.appendChild(emptyBox("Data pengelola belum tersedia."));return;}
    const rows=[{...(managers.owner||{}),roleLabel:"Owner",owner:true},...(managers.admins||[]).map(x=>({...x,roleLabel:"Admin",owner:false}))];
    for(const person of rows){ const card=document.createElement("article"); card.className="manager-card"; const avatar=document.createElement("div"); avatar.className="manager-avatar"; avatar.textContent=String(person.name||"P").slice(0,1).toUpperCase(); const meta=document.createElement("div"); meta.className="manager-meta"; const name=document.createElement("strong"); name.textContent=person.name||"Pengguna PROxyz"; const detail=document.createElement("span"); detail.textContent=`${person.roleLabel}${person.phone?` · +${person.phone}`:""}`; meta.append(name,detail); card.append(avatar,meta); if(managers.role==="owner"&&!person.owner&&remove){ const actions=document.createElement("div"); actions.className="manager-actions"; actions.append(button("Hapus","danger-soft compact",()=>remove(person))); card.append(actions); } list.appendChild(card); }
    if(!(managers.admins||[]).length){ const note=document.createElement("div"); note.className="empty"; note.textContent="Belum ada Admin tambahan."; list.appendChild(note); }
  }

  function itemLabel(item){ return `ID ${item.kode}${item.nama?` · ${item.nama}`:""}`; }
  function renderTernakItems(){ const list=$("ternak-item-list"); list.replaceChildren(); const q=String(ternakSearch||"").toLowerCase(); let rows=(ternakDetail?.items||[]).filter(x=>[x.kode,x.nama,x.fungsi,x.status].some(v=>String(v||"").toLowerCase().includes(q))); rows.sort((a,b)=>Number(b.jumlahAktif>0)-Number(a.jumlahAktif>0)||Number(a.kode)-Number(b.kode)); if(!rows.length){list.appendChild(emptyBox("Data populasi tidak ditemukan."));return;} for(const item of rows){ const card=document.createElement("article"); card.className="item-card ternak-item-card"; const head=document.createElement("div"); head.className="item-top"; const info=document.createElement("div"); const title=document.createElement("strong"); title.textContent=itemLabel(item); const meta=document.createElement("div"); meta.className="item-meta"; meta.textContent=`${item.fungsi||"Belum ditentukan"} · ${item.tipe==="batch"?`${wholeNumber.format(item.jumlahAktif||0)} aktif`:(item.kelamin||"—")} · ${item.status||"aktif"}`; info.append(title,meta); const badge=document.createElement("span"); badge.className=Number(item.jumlahAktif||0)>0&&item.status==="aktif"?"status-chip done":"status-chip pending"; badge.textContent=item.tipe==="batch"?wholeNumber.format(item.jumlahAktif||0):(item.status||"aktif"); head.append(info,badge); card.append(head); if((item.status==="aktif"||Number(item.jumlahAktif||0)>0)){ const actions=document.createElement("div"); actions.className="item-actions"; actions.append(button("Edit","ghost",()=>openTernakEdit(item)),button("Jual","success-soft",()=>openTernakSale(item)),button("Status","ghost",()=>openTernakStatus(item))); card.append(actions); } list.appendChild(card); } }

  function renderRecordCard(row,type){ const card=document.createElement("article"); card.className="item-card"; const head=document.createElement("div"); head.className="item-top"; const info=document.createElement("div"); const title=document.createElement("strong"); title.textContent=type==="feed"?(row.namaPakan||"Pakan"):(row.kategori||"Kesehatan"); const meta=document.createElement("div"); meta.className="item-meta"; const target=row.targetNama||row.kode?` · ${row.targetNama||`ID ${row.kode}`}`:""; meta.textContent=`${row.tanggal||"—"}${target}${type==="feed"&&row.jumlah?` · ${number.format(row.jumlah)} ${row.satuan||""}`:""}`; info.append(title,meta); const cost=document.createElement("span"); cost.className="amount out"; cost.textContent=rupiah.format(row.biaya||0); head.append(info,cost); card.append(head); if(type==="health"&&row.keterangan){ const note=document.createElement("p"); note.className="muted small record-note"; note.textContent=row.keterangan; card.append(note); } return card; }
  function renderTernakActivities(){ const feed=$("ternak-feed-list"),health=$("ternak-health-list"); feed.replaceChildren(); health.replaceChildren(); const fr=ternakDetail?.feed||[],hr=ternakDetail?.health||[]; if(!fr.length)feed.appendChild(emptyBox("Belum ada catatan pakan.")); else fr.forEach(x=>feed.appendChild(renderRecordCard(x,"feed"))); if(!hr.length)health.appendChild(emptyBox("Belum ada catatan kesehatan.")); else hr.forEach(x=>health.appendChild(renderRecordCard(x,"health"))); }
  function renderTernakFinance(){ const metrics=$("ternak-finance-metrics"),list=$("ternak-finance-list"); metrics.replaceChildren(); list.replaceChildren(); const f=ternakDetail?.finance||{}; for(const [label,value,kind] of [["Pemasukan",f.totalMasuk,"in"],["Pengeluaran",f.totalKeluar,"out"],["Selisih",f.selisih,(f.selisih||0)>=0?"in":"out"],["Bulan ini",f.selisihBulan,(f.selisihBulan||0)>=0?"in":"out"]]){ const card=document.createElement("article"); card.className="metric-card"; const l=document.createElement("span");l.textContent=label;const b=document.createElement("b");b.className=`amount ${kind}`;b.textContent=rupiah.format(value||0);card.append(l,b);metrics.appendChild(card); } const rows=ternakDetail?.financeRows||[]; if(!rows.length){list.appendChild(emptyBox("Belum ada transaksi keuangan."));return;} for(const row of rows){ const card=document.createElement("article");card.className="item-card";const head=document.createElement("div");head.className="item-top";const info=document.createElement("div");const t=document.createElement("strong");t.textContent=row.kategori||"Keuangan";const m=document.createElement("div");m.className="item-meta";m.textContent=`${row.tanggal||"—"} · ${row.keterangan||""}`;info.append(t,m);const a=document.createElement("span");a.className=`amount ${row.arah==="masuk"?"in":"out"}`;a.textContent=`${row.arah==="masuk"?"+":"−"}${rupiah.format(row.nominal||0)}`;head.append(info,a);card.append(head);list.appendChild(card); } }
  function renderTernakReproduction(){ const summary=$("ternak-repro-summary"),list=$("ternak-repro-list"); summary.replaceChildren(); list.replaceChildren(); const r=ternakDetail?.reproduction||{}; const st=r.stats||{}; if(r.mode==="individu"){ for(const [label,value] of [["Dikawinkan",st.dikawinkan||0],["Bunting",st.bunting||0],["Menyusui",st.menyusui||0],["Kosong",st.kosong||0],["Lahir tahun ini",st.lahirTahunIni||0]]){const c=document.createElement("article");c.className="metric-card";c.innerHTML=`<span>${label}</span><b>${wholeNumber.format(value)}</b>`;summary.appendChild(c);} } else if(st){ const entries=st.type==="ayam"?[["Indukan",st.indukanAktif],["Anak/DOC",st.anakAktif],["Menetas",st.menetas],["Kejadian",st.events]]:[["Indukan",st.indukanAktif],["Benih aktif",st.benihAktif],["Benih lahir",st.benih],["Kejadian",st.events]]; for(const [label,value] of entries){const c=document.createElement("article");c.className="metric-card";c.innerHTML=`<span>${label}</span><b>${wholeNumber.format(value||0)}</b>`;summary.appendChild(c);} } else summary.appendChild(emptyBox("Reproduksi batch belum tersedia untuk jenis ini.")); const rows=r.recent||[]; if(!rows.length){list.appendChild(emptyBox("Belum ada riwayat reproduksi."));return;} for(const row of rows){ const card=document.createElement("article");card.className="item-card";const title=document.createElement("strong");title.textContent=row.aksi?String(row.aksi).replace(/_/g," "):row.jenis||"Reproduksi";const meta=document.createElement("div");meta.className="item-meta";meta.textContent=`${row.tanggal||"—"} · ID ${row.sumberBatchKode||row.indukKode||row.kode||"—"}`;card.append(title,meta);list.appendChild(card);} }

  function fillSelectOptions(select, rows, labeler=x=>x){ select.replaceChildren(); rows.forEach((row,index)=>{const o=document.createElement("option");o.value=typeof row==="string"?row:(row.value??row.id??row.kode??index);o.textContent=labeler(row,index);select.appendChild(o);}); }
  function openTernakKind(){ $("ternak-kind-form").reset(); setStatus($("ternak-kind-status")); $("ternak-kind-dialog").showModal(); }
  function syncTernakEditFunctions(){ if(!ternakDetail)return; const sex=$("ternak-edit-sex").value; fillSelectOptions($("ternak-edit-function"),sex==="jantan"?ternakDetail.options.maleFunctions:ternakDetail.options.femaleFunctions); }
  function openTernakEdit(item){ if(!ternakDetail)return; $("ternak-edit-form").reset(); $("ternak-edit-code").value=item.kode; $("ternak-edit-title").textContent=`Edit ${itemLabel(item)}`; const individual=item.tipe==="individu"; $("ternak-edit-individual").hidden=!individual; $("ternak-edit-batch").hidden=individual; if(individual){ $("ternak-edit-name").value=item.nama||""; $("ternak-edit-sex").value=String(item.kelamin||"betina").toLowerCase(); syncTernakEditFunctions(); $("ternak-edit-function").value=item.fungsi||$("ternak-edit-function").value; } else { $("ternak-edit-batch-name").value=item.nama||""; fillSelectOptions($("ternak-edit-batch-function"),ternakDetail.options.batchFunctions||[]); $("ternak-edit-batch-function").value=item.fungsi||$("ternak-edit-batch-function").value; } $("ternak-edit-origin").value=item.asal==="Menetas/Lahir"?"Lahir":(item.asal||"Beli"); $("ternak-edit-date").value=String(item.tanggalMasuk||"").match(/^\d{4}-\d{2}-\d{2}$/)?item.tanggalMasuk:todayJakarta(); $("ternak-edit-cost").value=String(individual?(item.hargaBeli||0):(item.modalAwal||0)); setStatus($("ternak-edit-status")); $("ternak-edit-dialog").showModal(); }

  function openTernakCreate(){ $("ternak-create-form").reset(); fillSelectOptions($("ternak-create-kind"),ternakJenis,row=>`${row.label} · ${row.mode==="individu"?"per ekor":"batch"}`); setStatus($("ternak-create-status")); $("ternak-create-dialog").showModal(); }
  function syncTernakItemFunctions(){ if(!ternakDetail)return; const sex=$("ternak-item-sex").value; const rows=sex==="jantan"?ternakDetail.options.maleFunctions:ternakDetail.options.femaleFunctions; fillSelectOptions($("ternak-item-function"),rows); }
  function openTernakItem(){ if(!ternakDetail)return; $("ternak-item-form").reset(); const individual=ternakDetail.mode==="individu"; $("ternak-item-individual").hidden=!individual; $("ternak-item-batch").hidden=individual; $("ternak-item-title").textContent=individual?"Tambah ternak":"Tambah batch"; $("ternak-item-date").value=todayJakarta(); if(individual)syncTernakItemFunctions(); else fillSelectOptions($("ternak-batch-function"),ternakDetail.options.batchFunctions||[]); setStatus($("ternak-item-status")); $("ternak-item-dialog").showModal(); }
  function activityTargetOptions(){ return [{kode:"0",nama:"Seluruh ternak"},...(ternakDetail?.items||[]).filter(x=>x.status==="aktif"&&Number(x.jumlahAktif||0)>0)]; }
  function openTernakActivity(type){ $("ternak-activity-form").reset(); $("ternak-activity-type").value=type; const feed=type==="feed"; $("ternak-feed-fields").hidden=!feed; $("ternak-health-fields").hidden=feed; $("ternak-activity-eyebrow").textContent=feed?"Pakan":"Kesehatan"; $("ternak-activity-title").textContent=feed?"Catat pakan":"Catat kesehatan"; fillSelectOptions($("ternak-activity-target"),activityTargetOptions(),row=>row.kode==="0"?row.nama:`ID ${row.kode}${row.nama?` · ${row.nama}`:""}`); if(!feed)fillSelectOptions($("ternak-health-category"),ternakDetail.options.healthCategories||[]); $("ternak-activity-date").value=todayJakarta(); setStatus($("ternak-activity-status")); $("ternak-activity-dialog").showModal(); }
  function syncTernakFinanceCategories(){ const direction=$("ternak-finance-direction").value; const rows=direction==="masuk"?ternakDetail.options.financeIncome:ternakDetail.options.financeExpense; fillSelectOptions($("ternak-finance-category"),rows); $("ternak-finance-custom-wrap").hidden=$("ternak-finance-category").value!=="Lainnya"; }
  function openTernakFinance(){ $("ternak-finance-form").reset(); $("ternak-finance-date").value=todayJakarta(); syncTernakFinanceCategories(); setStatus($("ternak-finance-status")); $("ternak-finance-dialog").showModal(); }
  function openTernakSale(item){ $("ternak-sale-form").reset(); $("ternak-sale-code").value=item.kode; $("ternak-sale-title").textContent=`Jual ${itemLabel(item)}`; $("ternak-sale-count-wrap").hidden=item.tipe!=="batch"; $("ternak-sale-count").max=String(item.jumlahAktif||1); $("ternak-sale-count").value="1"; $("ternak-sale-date").value=todayJakarta(); setStatus($("ternak-sale-status")); $("ternak-sale-dialog").showModal(); }
  function openTernakStatus(item){ $("ternak-status-form").reset(); $("ternak-status-code").value=item.kode; $("ternak-status-title").textContent=`Status ${itemLabel(item)}`; $("ternak-status-count-wrap").hidden=item.tipe!=="batch"; $("ternak-status-count").max=String(item.jumlahAktif||1); $("ternak-status-count").value="1"; setStatus($("ternak-status-status")); $("ternak-status-dialog").showModal(); }
  function openTernakReproduction(){ if(!ternakDetail)return; $("ternak-repro-form").reset(); $("ternak-repro-date").value=todayJakarta(); const individual=ternakDetail.mode==="individu"; let actions; if(individual)actions=[{value:"kawin",label:"Perkawinan"},{value:"bunting",label:"Konfirmasi bunting"},{value:"lahir",label:"Kelahiran"},{value:"sapih",label:"Penyapihan"}]; else if(ternakDetail.jenis==="ayam")actions=[{value:"tetas",label:"Penetasan"}]; else if(["lele","nila"].includes(ternakDetail.jenis))actions=[{value:"pijah",label:"Pemijahan"}]; else actions=[]; if(!actions.length){showError(new Error("Jenis ternak ini belum memiliki alur reproduksi khusus."));return;} fillSelectOptions($("ternak-repro-action"),actions,row=>row.label); syncTernakReproFields(); setStatus($("ternak-repro-status")); $("ternak-repro-dialog").showModal(); }
  function syncTernakReproFields(){ const action=$("ternak-repro-action").value; const items=ternakDetail?.items||[]; let targets=[]; if(["kawin","bunting","lahir"].includes(action))targets=items.filter(x=>x.tipe==="individu"&&x.status==="aktif"&&String(x.kelamin||"").toLowerCase()==="betina"&&x.fungsi==="Induk"); else if(action==="sapih")targets=items.filter(x=>x.tipe==="individu"&&x.status==="aktif"&&x.fungsi==="Anak"&&!x.disapih); else targets=items.filter(x=>x.tipe==="batch"&&x.status==="aktif"&&Number(x.jumlahAktif||0)>0&&String(x.fungsi||"").toLowerCase()==="indukan"); fillSelectOptions($("ternak-repro-target"),targets,row=>itemLabel(row)); const male=action==="kawin"; $("ternak-repro-male-wrap").hidden=!male; if(male)fillSelectOptions($("ternak-repro-male"),items.filter(x=>x.tipe==="individu"&&x.status==="aktif"&&String(x.kelamin||"").toLowerCase()==="jantan"&&x.fungsi==="Pejantan"),row=>itemLabel(row)); $("ternak-repro-birth-wrap").hidden=action!=="lahir"; $("ternak-repro-hatch-wrap").hidden=action!=="tetas"; $("ternak-repro-spawn-wrap").hidden=action!=="pijah"; $("ternak-repro-name-wrap").hidden=!["tetas","pijah"].includes(action); }
  function openTernakManager(){ $("ternak-manager-form").reset(); setStatus($("ternak-manager-status")); $("ternak-manager-dialog").showModal(); }
  async function removeTernakManager(person){ if(!confirm(`Hapus ${person.name} dari Admin ${ternakDetail?.nama}?`))return; await api(`/api/ternak/${encodeURIComponent(activeTernak)}/admin/${encodeURIComponent(person.ref)}`,{method:"DELETE",body:"{}"}); await loadTernak(activeTernak); }

  // ---------- GALERI ----------
  async function loadGallery(id) {
    if (activeGallery && activeGallery !== id) {
      stopGalleryVideoPolling();
      closeGalleryVideoReview();
      galleryBulkMode = false;
      galleryBulkSelected.clear();
    }
    activeGallery = id; $("gallery-select").value = id;
    const data = await api(`/api/galeri/${encodeURIComponent(id)}`);
    galleryDetail = data.galeri;
    $("gallery-name").textContent = galleryDetail.nama;
    $("gallery-id").textContent = `ID: ${galleryDetail.id}`;
    $("gallery-role").textContent = galleryDetail.role;
    $("gallery-photo-total").textContent = galleryDetail.foto;
    $("gallery-group-total").textContent = `${galleryDetail.grup} grup`;
    $("gallery-public-link").href = galleryDetail.publicUrl;
    $("gallery-public-link").innerHTML = `${galleryDetail.visibility === "private" ? "Buka Galeri privat" : "Buka Galeri publik"} <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>`;
    $("rename-gallery").hidden = galleryDetail.role !== "owner";
    $("gallery-access").hidden = galleryDetail.role !== "owner";
    $("add-gallery-admin").hidden = galleryDetail.role !== "owner";
    $("gallery-content").hidden = false;
    await Promise.all([loadGalleryPhotos(true), loadGalleryAdmins(), loadGalleryVideoJobs()]);
  }

  async function loadGalleryPhotos(reset = false) {
    if (!activeGallery) return;
    const offset = reset ? 0 : galleryPhotos.length;
    const search = $("gallery-search").value.trim();
    const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/foto?limit=${galleryPage}&offset=${offset}&search=${encodeURIComponent(search)}`);
    galleryPhotoTotal = data.total;
    galleryPhotos = reset ? data.foto : galleryPhotos.concat(data.foto);
    renderGalleryPhotos();
  }

  function updateGalleryBulkUi() {
    $("gallery-bulk-toolbar").hidden = !galleryBulkMode;
    $("gallery-bulk-toggle").textContent = galleryBulkMode ? "Selesai memilih" : "Pilih beberapa";
    $("gallery-bulk-count").textContent = String(galleryBulkSelected.size);
    $("gallery-bulk-edit").disabled = galleryBulkSelected.size <= 0;
  }

  function setGalleryBulkMode(enabled, { clear = false } = {}) {
    galleryBulkMode = Boolean(enabled);
    if (clear || !galleryBulkMode) galleryBulkSelected.clear();
    renderGalleryPhotos();
  }

  function toggleGalleryBulkPhoto(photo, selected) {
    const number = Number(photo.nomor);
    if (selected) galleryBulkSelected.add(number);
    else galleryBulkSelected.delete(number);
    updateGalleryBulkUi();
    const card = document.querySelector(`[data-gallery-photo-number="${number}"]`);
    if (card) card.classList.toggle("bulk-selected", galleryBulkSelected.has(number));
  }

  function renderGalleryPhotos() {
    const list = $("gallery-photo-list"); list.replaceChildren();
    $("gallery-photo-count").textContent = `${galleryPhotoTotal} foto`;
    if (!galleryPhotos.length) list.appendChild(emptyBox("Belum ada foto."));
    for (const photo of galleryPhotos) {
      const number = Number(photo.nomor);
      const card = document.createElement("article");
      card.className = `photo-card${galleryBulkMode ? " bulk-mode" : ""}${galleryBulkSelected.has(number) ? " bulk-selected" : ""}`;
      card.dataset.galleryPhotoNumber = String(number);

      if (galleryBulkMode) {
        const picker = document.createElement("label"); picker.className = "photo-select-wrap"; picker.title = `Pilih ${photo.id}`;
        const check = document.createElement("input"); check.type = "checkbox"; check.checked = galleryBulkSelected.has(number); check.setAttribute("aria-label", `Pilih ${photo.id}`);
        check.addEventListener("change", () => toggleGalleryBulkPhoto(photo, check.checked));
        picker.appendChild(check); card.appendChild(picker);
      }

      const img = document.createElement("img"); img.className = "photo-thumb"; img.loading = "lazy"; img.src = photo.url; img.alt = photo.id;
      if (galleryBulkMode) img.addEventListener("click", () => toggleGalleryBulkPhoto(photo, !galleryBulkSelected.has(number)));
      const body = document.createElement("div"); body.className = "photo-body";
      const title = document.createElement("div"); title.className = "photo-title"; title.textContent = photo.id;
      const caption = document.createElement("div"); caption.className = "photo-caption"; caption.textContent = photo.keterangan || "Tanpa keterangan";
      const meta = document.createElement("div"); meta.className = "photo-meta"; meta.textContent = `${photo.grupAsal} · ${photo.uploader} · ${dateTimeFmt.format(new Date(photo.tanggal || Date.now()))}`;
      const actions = document.createElement("div"); actions.className = "photo-actions"; actions.append(button("Edit", "ghost", () => openGalleryPhotoEdit(photo)), button("Hapus", "danger-soft", () => deleteGalleryPhoto(photo)));
      body.append(title, caption, meta, actions); card.append(img, body); list.appendChild(card);
    }
    $("gallery-load-more").hidden = galleryPhotos.length >= galleryPhotoTotal;
    updateGalleryBulkUi();
  }

  function setGalleryUploadProgress(percent, label = "") {
    const wrap = $("gallery-upload-progress");
    if (!wrap) return;
    const value = Math.max(0, Math.min(100, Math.round(Number(percent || 0))));
    wrap.hidden = false;
    $("gallery-upload-progress-bar").style.width = `${value}%`;
    $("gallery-upload-progress-percent").textContent = `${value}%`;
    if (label) $("gallery-upload-progress-label").textContent = label;
  }

  function openGalleryPhotoUpload() {
    if (!activeGallery) return;
    $("gallery-upload-form").reset();
    $("gallery-upload-date").value = todayJakarta();
    $("gallery-upload-progress").hidden = true;
    $("gallery-upload-progress-bar").style.width = "0%";
    $("gallery-upload-progress-percent").textContent = "0%";
    setStatus($("gallery-upload-status"));
    $("gallery-upload-dialog").showModal();
  }

  async function submitGalleryPhotoUpload(event) {
    event.preventDefault();
    if (!activeGallery) return;
    const files = [...($("gallery-upload-files").files || [])];
    const caption = $("gallery-upload-caption").value.trim();
    const date = $("gallery-upload-date").value;
    if (!caption) return setStatus($("gallery-upload-status"), "Judul/keterangan wajib diisi.", "error");
    if (!date) return setStatus($("gallery-upload-status"), "Tanggal dokumentasi wajib diisi.", "error");
    if (!files.length) return setStatus($("gallery-upload-status"), "Pilih minimal satu foto.", "error");
    if (files.length > 50) return setStatus($("gallery-upload-status"), "Maksimal 50 foto sekali tambah.", "error");

    const submit = $("gallery-upload-submit");
    submit.disabled = true;
    const chunkSize = 10;
    let batchId = "";
    let savedTotal = 0;
    let duplicateTotal = 0;
    let failedTotal = 0;
    let processed = 0;

    try {
      for (let offset = 0; offset < files.length; offset += chunkSize) {
        const chunk = files.slice(offset, offset + chunkSize);
        const prepared = [];
        for (let i = 0; i < chunk.length; i++) {
          const absolute = offset + i + 1;
          const progress = 5 + Math.round((absolute / files.length) * 45);
          setGalleryUploadProgress(progress, `Menyiapkan foto ${absolute}/${files.length}…`);
          prepared.push(await prepareEvidenceFile(chunk[i]));
        }

        const isLast = offset + chunk.length >= files.length;
        setGalleryUploadProgress(
          50 + Math.round(((offset + chunk.length) / files.length) * 35),
          `Mengunggah ${Math.min(offset + chunk.length, files.length)}/${files.length} foto…`
        );
        setStatus($("gallery-upload-status"), "Mengirim foto ke penyimpanan Galeri…");
        const result = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/foto`, {
          method: "POST",
          body: JSON.stringify({
            files: prepared,
            keterangan: caption,
            tanggal: date,
            batchId,
            finalize: isLast
          })
        });
        batchId = result.batchId || batchId;
        savedTotal += Number(result.jumlah || 0);
        duplicateTotal += Number(result.duplicate || 0);
        failedTotal += Number(result.failed || 0);
        processed += chunk.length;
        setGalleryUploadProgress(
          50 + Math.round((processed / files.length) * 35),
          `${processed}/${files.length} foto diproses…`
        );
      }

      setGalleryUploadProgress(92, "Memperbarui Galeri publik…");
      await loadGallery(activeGallery);
      const notes = [];
      if (savedTotal) notes.push(`${savedTotal} foto berhasil ditambahkan`);
      if (duplicateTotal) notes.push(`${duplicateTotal} foto yang sama dilewati`);
      if (failedTotal) notes.push(`${failedTotal} gagal`);
      setGalleryUploadProgress(100, "Selesai");
      setStatus($("gallery-upload-status"), notes.join(" · ") || "Selesai.", failedTotal ? "error" : "success");
      setTimeout(() => { if ($("gallery-upload-dialog").open) $("gallery-upload-dialog").close(); }, 650);
    } catch (error) {
      setStatus($("gallery-upload-status"), `${error.message}${savedTotal ? ` · ${savedTotal} foto sudah tersimpan` : ""}`, "error");
    } finally {
      submit.disabled = false;
    }
  }

  function openGalleryPhotoEdit(photo) {
    $("gallery-edit-number").value = photo.nomor;
    $("gallery-edit-id").textContent = photo.id;
    $("gallery-edit-caption").value = photo.keterangan || "";
    $("gallery-edit-date").value = timestampToDate(photo.tanggal || Date.now());
    setStatus($("gallery-edit-status"));
    $("gallery-edit-dialog").showModal();
  }

  function openGalleryBulkEdit() {
    if (!galleryBulkSelected.size) return;
    const first = galleryPhotos.find(photo => galleryBulkSelected.has(Number(photo.nomor)));
    $("gallery-bulk-dialog-count").textContent = `${galleryBulkSelected.size} foto`;
    $("gallery-bulk-caption").value = first?.keterangan || "";
    $("gallery-bulk-date").value = first ? timestampToDate(first.tanggal || Date.now()) : todayJakarta();
    setStatus($("gallery-bulk-status"));
    $("gallery-bulk-dialog").showModal();
  }

  function syncGalleryAccessOptions() {
    const isPrivate = $("gallery-access-visibility").value === "private";
    $("gallery-private-options").hidden = !isPrivate;
  }

  function openGalleryAccessDialog() {
    if (!galleryDetail) return;
    $("gallery-access-visibility").value = galleryDetail.visibility === "private" ? "private" : "public";
    $("gallery-access-hours").value = String(galleryDetail.privateSessionHours || 12);
    $("gallery-access-password").value = "";
    $("gallery-access-password").placeholder = galleryDetail.hasPrivatePassword ? "Kosongkan untuk memakai sandi yang sekarang" : "Buat sandi Galeri";
    $("gallery-private-note").textContent = galleryDetail.hasPrivatePassword
      ? "Galeri sudah memiliki sandi. Kosongkan kolom sandi jika tidak ingin menggantinya."
      : "Saat pertama kali menjadikan Galeri privat, Anda wajib membuat sandi.";
    syncGalleryAccessOptions();
    setStatus($("gallery-access-status"));
    $("gallery-access-dialog").showModal();
  }

  async function deleteGalleryPhoto(photo) {
    if (!confirm(`Hapus ${photo.id} dari Galeri ${galleryDetail?.nama || activeGallery}?\n\nFile juga akan dihapus dari penyimpanan Galeri.`)) return;
    await api(`/api/galeri/${encodeURIComponent(activeGallery)}/foto/${encodeURIComponent(photo.nomor)}`, { method: "DELETE", body: "{}" });
    galleryBulkSelected.delete(Number(photo.nomor));
    await loadGallery(activeGallery);
  }

  async function loadGalleryAdmins() {
    const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/admin`);
    const list = $("gallery-admin-list"); list.replaceChildren();
    const rows = [{ ...data.owner, roleLabel:"Owner Galeri", owner:true }, ...(data.admins || []).map(row => ({ ...row, roleLabel:"Admin Galeri", owner:false }))];
    for (const person of rows) {
      const row = document.createElement("article"); row.className = "manager-card";
      const avatar = document.createElement("div"); avatar.className = "manager-avatar"; avatar.textContent = String(person.name || "P").trim().slice(0,1).toUpperCase();
      const meta = document.createElement("div"); meta.className = "manager-meta";
      const name = document.createElement("strong"); name.textContent = person.name || person.label || "Pengguna PROxyz";
      const detail = document.createElement("span"); detail.textContent = `${person.roleLabel}${person.phone ? ` · +${person.phone}` : ""}`;
      meta.append(name,detail); row.append(avatar,meta);
      if (data.role === "owner") {
        const actions = document.createElement("div"); actions.className = "manager-actions";
        actions.append(button("Nama", "ghost compact", () => openGalleryManagerName(person)));
        if (!person.owner) actions.append(button("Hapus", "danger-soft compact", () => removeGalleryAdmin(person)));
        row.append(actions);
      }
      list.appendChild(row);
    }
    if (!(data.admins || []).length) { const note = document.createElement("div"); note.className = "empty"; note.textContent = "Belum ada Admin Galeri tambahan."; list.appendChild(note); }
  }

  function openGalleryAdminDialog() {
    $("gallery-admin-form").reset();
    setStatus($("gallery-admin-status"));
    $("gallery-admin-dialog").showModal();
    setTimeout(() => $("gallery-admin-phone").focus(), 80);
  }

  function openGalleryManagerName(person) {
    $("gallery-manager-name-ref").value = person.ref || "";
    $("gallery-manager-name-input").value = person.name && !String(person.name).startsWith("+") ? person.name : "";
    setStatus($("gallery-manager-name-status"));
    $("gallery-manager-name-dialog").showModal();
    setTimeout(() => $("gallery-manager-name-input").focus(), 80);
  }

  async function removeGalleryAdmin(admin) {
    if (!confirm(`Hapus ${admin.name || admin.label || admin.phone} dari Admin Galeri?`)) return;
    await api(`/api/galeri/${encodeURIComponent(activeGallery)}/admin/${encodeURIComponent(admin.ref)}`, { method: "DELETE", body: "{}" });
    await loadGalleryAdmins();
  }


  function setGalleryVideoFormLocked(locked) {
    const form = $("gallery-video-form");
    if (!form) return;
    form.hidden = Boolean(locked);
    form.querySelectorAll("input, select, textarea, button").forEach(el => {
      el.disabled = Boolean(locked);
    });
  }

  function showGalleryVideoBusyCard({ stage = "Memproses", title = "PROxyz sedang bekerja…", detail = "", percent = 0, indeterminate = false } = {}) {
    const card = $("gallery-video-busy-card");
    if (!card) return;
    card.hidden = false;
    $("gallery-video-busy-stage").textContent = stage;
    $("gallery-video-busy-title").textContent = title;
    $("gallery-video-busy-detail").textContent = detail;
    const value = Math.max(0, Math.min(100, Number(percent || 0)));
    $("gallery-video-busy-percent").textContent = indeterminate ? "…" : `${Math.round(value)}%`;
    const track = $("gallery-video-busy-track");
    track.classList.toggle("indeterminate", Boolean(indeterminate));
    $("gallery-video-busy-bar").style.width = indeterminate ? "38%" : `${value}%`;
  }

  function hideGalleryVideoBusyCard() {
    const card = $("gallery-video-busy-card");
    if (card) card.hidden = true;
  }

  function resetGalleryVideoProgress() {
    const wrap = $("gallery-video-progress-wrap");
    if (wrap) wrap.hidden = true;
    if ($("gallery-video-progress-bar")) $("gallery-video-progress-bar").style.width = "0%";
    if ($("gallery-video-progress-percent")) $("gallery-video-progress-percent").textContent = "0%";
    if ($("gallery-video-progress-label")) $("gallery-video-progress-label").textContent = "Menyiapkan…";
  }

  function finishGalleryVideoProcessing({ clearFile = true, clearStatus = true } = {}) {
    galleryVideoProcessingJobId = "";
    galleryVideoUploadBusy = false;
    setGalleryVideoFormLocked(false);
    hideGalleryVideoBusyCard();
    resetGalleryVideoProgress();
    if (clearStatus) setStatus($("gallery-video-status"));
    const submit = $("gallery-video-submit");
    if (submit) submit.disabled = false;
    if (clearFile && $("gallery-video-file")) $("gallery-video-file").value = "";
  }

  function showGalleryReviewLoader(title = "Menyiapkan pilihan foto…", detail = "", percent = 0, indeterminate = false) {
    const loader = $("gallery-video-review-loader");
    if (!loader) return;
    loader.hidden = false;
    $("gallery-video-review-loader-title").textContent = title;
    $("gallery-video-review-loader-detail").textContent = detail;
    const value = Math.max(0, Math.min(100, Number(percent || 0)));
    $("gallery-video-review-loader-percent").textContent = indeterminate ? "…" : `${Math.round(value)}%`;
    const track = $("gallery-video-review-loader-track");
    track.classList.toggle("indeterminate", Boolean(indeterminate));
    $("gallery-video-review-loader-bar").style.width = indeterminate ? "38%" : `${value}%`;
  }

  function hideGalleryReviewLoader() {
    const loader = $("gallery-video-review-loader");
    if (loader) loader.hidden = true;
  }


  function clearGalleryVideoObjectUrls() {
    galleryVideoImageLoadToken += 1;
    for (const url of galleryVideoObjectUrls) URL.revokeObjectURL(url);
    galleryVideoObjectUrls = [];
  }

  function stopGalleryVideoPolling() {
    if (galleryVideoPollTimer) clearInterval(galleryVideoPollTimer);
    galleryVideoPollTimer = null;
  }

  function galleryVideoStatusLabel(status) {
    return ({
      uploading: "Upload",
      queued: "Antrean",
      processing: "Memproses",
      publishing: "Menyimpan",
      review: "Siap dipilih",
      published: "Sudah disimpan",
      failed: "Gagal"
    })[status] || status || "—";
  }

  function galleryVideoStatusClass(status) {
    if (status === "review") return "ready";
    if (status === "published") return "published";
    if (status === "failed") return "failed";
    if (["uploading", "queued", "processing", "publishing"].includes(status)) return "working";
    return "";
  }

  function upsertGalleryVideoJob(job) {
    if (!job) return;
    const index = galleryVideoJobs.findIndex(row => row.id === job.id);
    if (index >= 0) galleryVideoJobs[index] = job;
    else galleryVideoJobs.unshift(job);
    galleryVideoJobs.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  }

  function switchGalleryTab(tab) {
    const wanted = ["foto", "video", "draft"].includes(tab) ? tab : "foto";
    document.querySelectorAll("[data-gallery-tab]").forEach(el => el.classList.toggle("active", el.dataset.galleryTab === wanted));
    for (const name of ["foto", "video", "draft"]) $("gallery-" + name + "-panel").hidden = name !== wanted;
    if (wanted === "video" && !$("gallery-video-date").value) $("gallery-video-date").value = todayJakarta();
    if (wanted === "draft") loadGalleryVideoJobs().catch(showError);
  }

  function updateGalleryDraftBadge() {
    const active = galleryVideoJobs.filter(job => !["published"].includes(job.status)).length;
    const badge = $("gallery-draft-badge");
    badge.textContent = String(active);
    badge.hidden = active <= 0;
  }

  async function loadGalleryVideoJobs() {
    if (!activeGallery) return;
    const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review`);
    galleryVideoJobs = Array.isArray(data.draft) ? data.draft : [];
    updateGalleryDraftBadge();
    renderGalleryVideoJobs();
    if (activeGalleryVideoJob) {
      const fresh = galleryVideoJobs.find(row => row.id === activeGalleryVideoJob.id);
      if (fresh) activeGalleryVideoJob = fresh;
    }
  }

  function renderGalleryVideoJobs() {
    const list = $("gallery-video-draft-list");
    list.replaceChildren();
    if (!galleryVideoJobs.length) {
      list.appendChild(emptyBox("Belum ada hasil video sementara. Buat dari tab Video → Foto."));
      return;
    }

    for (const job of galleryVideoJobs) {
      const card = document.createElement("article");
      card.className = "video-draft-card";

      const top = document.createElement("div");
      top.className = "video-draft-top";
      const titleWrap = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = job.title || "Dokumentasi video";
      const sub = document.createElement("span");
      const dateText = job.eventDate ? dateFmt.format(new Date(`${job.eventDate}T12:00:00+07:00`)) : "Tanpa tanggal";
      sub.textContent = `${dateText} · ${job.sourceFileName || "video"} · ${formatBytes(job.sourceSize)}`;
      titleWrap.append(title, sub);
      const status = document.createElement("span");
      status.className = `video-status ${galleryVideoStatusClass(job.status)}`.trim();
      status.textContent = galleryVideoStatusLabel(job.status);
      top.append(titleWrap, status);

      const progress = document.createElement("div");
      progress.className = "draft-progress";
      const bar = document.createElement("span");
      const visibleProgress = job.status === "publishing" ? Number(job.publishProgress || 0) : Number(job.progress || 0);
      bar.style.width = `${Math.max(0, Math.min(100, visibleProgress))}%`;
      progress.appendChild(bar);

      const info = document.createElement("p");
      info.className = "video-draft-message";
      const faceClusters = new Set((job.candidates || []).map(row => row.faceCluster).filter(Boolean)).size;
      const faceInfo = job.faceMode === "event-face-diversity"
        ? ` · ${faceClusters || "?"} kelompok orang/subjek`
        : job.faceMode && job.faceMode !== "pending" ? " · variasi waktu dan gambar" : "";
      const eventInfo = job.eventCount ? ` · ${job.eventCount} kejadian` : "";
      const perFaceInfo = job.maxPerFace ? ` · maks ${job.maxPerFace} pilihan/orang` : "";
      info.textContent = `${job.message || ""}${eventInfo}${job.candidateCount ? ` · ${job.candidateCount} pilihan foto` : ""}${faceInfo}${perFaceInfo}`;

      const actions = document.createElement("div");
      actions.className = "item-actions";
      if (job.status === "review") actions.appendChild(button("Pilih foto", "primary compact", () => openGalleryVideoReview(job).catch(showError)));
      if (job.status === "failed") actions.appendChild(button("Proses ulang", "ghost compact", () => retryGalleryVideoJob(job).catch(showError)));
      if (["review", "failed", "published", "uploading"].includes(job.status) && !galleryVideoUploadBusy) {
        actions.appendChild(button("Hapus hasil sementara", "danger-soft compact", () => deleteGalleryVideoJob(job).catch(showError)));
      }
      if (["queued", "processing", "uploading", "publishing"].includes(job.status)) {
        const refresh = button("Cek status", "ghost compact", () => refreshGalleryVideoJob(job.id).catch(showError));
        actions.appendChild(refresh);
      }

      card.append(top, progress, info, actions);
      list.appendChild(card);
    }
  }

  async function refreshGalleryVideoJob(jobId) {
    if (!activeGallery || !jobId) return null;
    const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(jobId)}`);
    const job = data.draft;
    upsertGalleryVideoJob(job);
    updateGalleryDraftBadge();
    renderGalleryVideoJobs();
    return job;
  }

  function startGalleryVideoPolling(jobId) {
    stopGalleryVideoPolling();
    galleryVideoProcessingJobId = jobId;
    const poll = async () => {
      try {
        const job = await refreshGalleryVideoJob(jobId);
        if (!job) return;
        const progress = Math.max(36, Number(job.progress || 36));
        const detail = job.message || (job.status === "queued" ? "Menunggu giliran pemrosesan…" : "Menganalisis video dan mencari momen terbaik…");
        setGalleryVideoProgress(progress, detail);
        showGalleryVideoBusyCard({
          stage: job.status === "queued" ? "Antrean pemrosesan" : "Analisis video",
          title: job.status === "queued" ? "Video sudah diterima PROxyz" : "Mencari kejadian & foto terbaik…",
          detail,
          percent: progress,
          indeterminate: false
        });
        if (job.status === "review") {
          stopGalleryVideoPolling();
          setGalleryVideoProgress(100, "Foto siap dipilih.");
          finishGalleryVideoProcessing({ clearFile: true });
          switchGalleryTab("draft");
          await openGalleryVideoReview(job);
        } else if (job.status === "failed") {
          stopGalleryVideoPolling();
          setStatus($("gallery-video-status"), job.message || "Pemrosesan video gagal.", "error");
          finishGalleryVideoProcessing({ clearFile: false, clearStatus: false });
        }
      } catch (error) {
        stopGalleryVideoPolling();
        setStatus($("gallery-video-status"), `${error.message} Hasil mungkin masih diproses; cek tab Foto sementara.`, "error");
        finishGalleryVideoProcessing({ clearFile: false, clearStatus: false });
      }
    };
    poll();
    galleryVideoPollTimer = setInterval(poll, 2200);
  }

  function setGalleryVideoProgress(percent, label) {
    const value = Math.max(0, Math.min(100, Number(percent || 0)));
    $("gallery-video-progress-wrap").hidden = false;
    $("gallery-video-progress-bar").style.width = `${value}%`;
    $("gallery-video-progress-percent").textContent = `${Math.round(value)}%`;
    $("gallery-video-progress-label").textContent = label || "Memproses…";
  }

  async function uploadGalleryVideoChunk(job, index, blob, attempt = 1) {
    try {
      const response = await apiRaw(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}/chunk?index=${index}`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: blob
      });
      return await response.json();
    } catch (error) {
      if (attempt < 3) {
        await new Promise(resolve => setTimeout(resolve, 800 * attempt));
        return uploadGalleryVideoChunk(job, index, blob, attempt + 1);
      }
      throw error;
    }
  }

  async function submitGalleryVideo(event) {
    event.preventDefault();
    if (galleryVideoUploadBusy || galleryVideoProcessingJobId) return;
    const file = $("gallery-video-file").files?.[0];
    const title = $("gallery-video-title").value.trim();
    const eventDate = $("gallery-video-date").value;
    const targetPerEvent = Number($("gallery-video-target").value || 30);
    const maxPerFace = Number($("gallery-video-max-per-face").value || 3);
    const maxTotalPhotos = Number($("gallery-video-max-total").value || 250);
    const intervalSec = Number($("gallery-video-interval").value || 0.5);
    if (!activeGallery) return setStatus($("gallery-video-status"), "Pilih Galeri terlebih dahulu.", "error");
    if (!file) return setStatus($("gallery-video-status"), "Pilih video terlebih dahulu.", "error");
    if (!title) return setStatus($("gallery-video-status"), "Nama kegiatan wajib diisi.", "error");
    if (!eventDate) return setStatus($("gallery-video-status"), "Tanggal kegiatan wajib diisi.", "error");

    galleryVideoUploadBusy = true;
    const submit = $("gallery-video-submit");
    submit.disabled = true;
    setStatus($("gallery-video-status"));
    setGalleryVideoFormLocked(true);
    showGalleryVideoBusyCard({
      stage: "Menyiapkan upload",
      title: "Mengirim video ke PROxyz…",
      detail: `${file.name} · ${formatBytes(file.size)}`,
      percent: 0
    });
    setGalleryVideoProgress(0, "Menyiapkan upload…");

    try {
      const created = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review`, {
        method: "POST",
        body: JSON.stringify({
          title,
          eventDate,
          fileName: file.name,
          mimeType: file.type || "video/mp4",
          fileSize: file.size,
          targetPerEvent,
          maxPerFace,
          maxTotalPhotos,
          intervalSec
        })
      });
      const job = created.draft;
      galleryVideoProcessingJobId = job.id;
      upsertGalleryVideoJob(job);
      renderGalleryVideoJobs();
      const chunkSize = Math.max(1024 * 1024, Number(created.chunkMaxBytes || 12 * 1024 * 1024));
      const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));

      for (let index = 0; index < totalChunks; index += 1) {
        const start = index * chunkSize;
        const end = Math.min(file.size, start + chunkSize);
        const blob = file.slice(start, end);
        await uploadGalleryVideoChunk(job, index, blob);
        const ratio = end / Math.max(1, file.size);
        const percent = Math.min(35, ratio * 35);
        const label = `Bagian ${index + 1}/${totalChunks} · ${formatBytes(end)} / ${formatBytes(file.size)}`;
        setGalleryVideoProgress(percent, `Upload ${label}`);
        showGalleryVideoBusyCard({
          stage: "Upload video",
          title: "Mengirim video ke PROxyz…",
          detail: label,
          percent
        });
      }

      showGalleryVideoBusyCard({
        stage: "Upload selesai",
        title: "Menyiapkan analisis video…",
        detail: "Video sudah terkirim. PROxyz mulai memisahkan kejadian dan mencari foto terbaik.",
        percent: 36,
        indeterminate: false
      });

      const completed = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}/complete`, {
        method: "POST",
        body: "{}"
      });
      upsertGalleryVideoJob(completed.draft);
      updateGalleryDraftBadge();
      renderGalleryVideoJobs();
      const progress = Math.max(36, completed.draft.progress || 36);
      setGalleryVideoProgress(progress, "Upload selesai. PROxyz memproses video…");
      showGalleryVideoBusyCard({
        stage: "Analisis video",
        title: "Mencari kejadian & foto terbaik…",
        detail: completed.draft.message || "Mendeteksi perpindahan kejadian, wajah/subjek, dan variasi momen.",
        percent: progress,
        indeterminate: false
      });
      galleryVideoUploadBusy = false;
      startGalleryVideoPolling(job.id);
    } catch (error) {
      galleryVideoUploadBusy = false;
      galleryVideoProcessingJobId = "";
      setGalleryVideoFormLocked(false);
      hideGalleryVideoBusyCard();
      submit.disabled = false;
      setStatus($("gallery-video-status"), error.message, "error");
      renderGalleryVideoJobs();
    }
  }

  async function fetchGalleryCandidateBlob(jobId, candidateId) {
    const response = await apiRaw(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(jobId)}/candidate/${encodeURIComponent(candidateId)}`);
    return response.blob();
  }

  function updateGalleryVideoSelection() {
    $("gallery-video-selected-count").textContent = String(galleryVideoSelected.size);
    const publish = $("gallery-video-publish");
    publish.disabled = galleryVideoSelected.size <= 0;
    publish.textContent = galleryVideoSelected.size > 0
      ? `Simpan ${galleryVideoSelected.size} foto terpilih`
      : "Pilih foto untuk disimpan";
    document.querySelectorAll(".candidate-card[data-candidate-id]").forEach(card => {
      const selected = galleryVideoSelected.has(card.dataset.candidateId);
      card.classList.toggle("selected", selected);
      const input = card.querySelector("input[type=checkbox]");
      if (input) input.checked = selected;
    });
  }

  async function loadGalleryCandidateImages(job, token) {
    const cards = [...document.querySelectorAll(".candidate-card[data-candidate-id]")];
    let cursor = 0;
    let completed = 0;
    const total = cards.length;
    if (!total) {
      showGalleryReviewLoader("Review siap", "Tidak ada pilihan foto pada hasil sementara ini.", 100);
      return;
    }
    showGalleryReviewLoader("Memuat pilihan foto…", `0 dari ${total} foto`, 0);
    const worker = async () => {
      while (cursor < cards.length) {
        const card = cards[cursor++];
        if (token !== galleryVideoImageLoadToken) return;
        const id = card.dataset.candidateId;
        const img = card.querySelector("img");
        try {
          const blob = await fetchGalleryCandidateBlob(job.id, id);
          if (token !== galleryVideoImageLoadToken) return;
          const url = URL.createObjectURL(blob);
          galleryVideoObjectUrls.push(url);
          img.src = url;
          img.classList.remove("loading");
          card.classList.remove("is-loading");
        } catch (_) {
          img.alt = "Gagal memuat foto";
          img.classList.remove("loading");
          card.classList.remove("is-loading");
          card.classList.add("image-error");
        } finally {
          completed += 1;
          const percent = (completed / Math.max(1, total)) * 100;
          showGalleryReviewLoader(
            completed >= total ? "Foto siap dipilih" : "Memuat pilihan foto…",
            `${completed} dari ${total} foto${completed >= total ? " sudah siap dipilih" : ""}`,
            percent
          );
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, cards.length) }, worker));
  }

  function formatVideoTime(seconds) {
    const total = Math.max(0, Math.round(Number(seconds || 0)));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  async function renameGalleryVideoEvent(job, eventRow) {
    const current = eventRow?.label || eventRow?.id || "Kejadian";
    const next = prompt("Nama kejadian:", current);
    if (next === null || !next.trim() || next.trim() === current) return;
    const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}/event/${encodeURIComponent(eventRow.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ label: next.trim() })
    });
    upsertGalleryVideoJob(data.draft);
    activeGalleryVideoJob = data.draft;
    renderGalleryVideoJobs();
    await openGalleryVideoReview(data.draft);
  }

  async function openGalleryVideoReview(job) {
    if (!job || job.status !== "review") throw new Error("Foto sementara belum siap dipilih.");
    if (galleryVideoReviewBusy) return;
    galleryVideoReviewBusy = true;
    activeGalleryVideoJob = job;
    clearGalleryVideoObjectUrls();
    $("gallery-video-review").hidden = false;
    showGalleryReviewLoader("Menyiapkan pilihan foto…", "Menyusun kejadian dan pilihan foto.", 0, false);
    const token = galleryVideoImageLoadToken;
    galleryVideoSelected = new Set((job.candidates || []).map(row => row.id));

    $("gallery-video-review-title").textContent = job.title || "Dokumentasi video";
    const faceClusters = new Set((job.candidates || []).map(row => row.faceCluster).filter(Boolean));
    const mode = job.faceMode === "event-face-diversity"
      ? `Maks ${job.maxPerFace || 3} pilihan/orang per kejadian`
      : "Variasi waktu dan gambar";
    $("gallery-video-review-meta").textContent = `${job.eventDate || ""} · ${mode} · ${job.sourceWidth || "?"}×${job.sourceHeight || "?"} · ${number.format(job.durationSec || 0)} dtk`;
    $("gallery-video-event-count").textContent = String(job.eventCount || (job.events || []).length || 1);
    $("gallery-video-candidate-count").textContent = String(job.candidateCount || (job.candidates || []).length);
    $("gallery-video-face-count").textContent = job.faceMode === "event-face-diversity" ? String(faceClusters.size || 0) : "—";
    $("gallery-video-publish-caption").value = job.title || "Dokumentasi video";
    $("gallery-video-publish-date").value = job.eventDate || todayJakarta();
    setStatus($("gallery-video-publish-status"));

    const list = $("gallery-video-candidates");
    list.replaceChildren();

    const events = Array.isArray(job.events) && job.events.length
      ? [...job.events].sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
      : [{ id: "E01", order: 1, label: "Kejadian 01", startSec: 0, endSec: job.durationSec || 0 }];

    for (const eventRow of events) {
      const eventCandidates = (job.candidates || [])
        .filter(row => (row.eventId || "E01") === eventRow.id)
        .sort((a, b) => Number(a.timestampSec || 0) - Number(b.timestampSec || 0));
      if (!eventCandidates.length) continue;

      const group = document.createElement("section");
      group.className = "candidate-event-group";
      group.dataset.eventId = eventRow.id;

      const head = document.createElement("div");
      head.className = "candidate-event-head";
      const text = document.createElement("div");
      const heading = document.createElement("h3");
      heading.textContent = eventRow.label || eventRow.id;
      const meta = document.createElement("p");
      const eventFaces = new Set(eventCandidates.map(row => row.faceCluster).filter(Boolean));
      meta.className = "muted small";
      meta.textContent = `${formatVideoTime(eventRow.startSec)}–${formatVideoTime(eventRow.endSec)} · ${eventCandidates.length} pilihan foto${eventFaces.size ? ` · ${eventFaces.size} orang/subjek` : ""}`;
      text.append(heading, meta);

      const tools = document.createElement("div");
      tools.className = "candidate-event-tools";
      tools.append(
        button("Pilih kejadian", "ghost compact", () => {
          for (const row of eventCandidates) galleryVideoSelected.add(row.id);
          updateGalleryVideoSelection();
        }),
        button("Kosongkan", "ghost compact", () => {
          for (const row of eventCandidates) galleryVideoSelected.delete(row.id);
          updateGalleryVideoSelection();
        }),
        button("Ganti nama", "ghost compact", () => renameGalleryVideoEvent(job, eventRow).catch(showError))
      );
      head.append(text, tools);

      const grid = document.createElement("div");
      grid.className = "candidate-grid candidate-event-grid";

      for (const candidate of eventCandidates) {
        const card = document.createElement("label");
        card.className = "candidate-card selected is-loading";
        card.dataset.candidateId = candidate.id;

        const media = document.createElement("div");
        media.className = "candidate-media";
        const img = document.createElement("img");
        img.className = "candidate-thumb loading";
        img.alt = candidate.id;
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        check.addEventListener("change", () => {
          if (check.checked) galleryVideoSelected.add(candidate.id);
          else galleryVideoSelected.delete(candidate.id);
          updateGalleryVideoSelection();
        });
        const mark = document.createElement("span");
        mark.className = "candidate-check";
        mark.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i>';
        media.append(img, check, mark);

        const body = document.createElement("div");
        body.className = "candidate-body";
        const title = document.createElement("strong");
        title.textContent = `${candidate.id} · ${formatVideoTime(candidate.timestampSec)}`;
        const metaLine = document.createElement("span");
        metaLine.textContent = Number(candidate.faceCount || 0) > 0
          ? `${candidate.faceCount} orang/subjek terdeteksi`
          : "Momen atau objek berbeda";
        const reason = document.createElement("small");
        reason.textContent = candidate.reason || "Momen unik";
        body.append(title, metaLine, reason);
        card.append(media, body);
        grid.appendChild(card);
      }

      group.append(head, grid);
      list.appendChild(group);
    }

    updateGalleryVideoSelection();
    $("gallery-video-review").scrollIntoView({ behavior: "smooth", block: "start" });
    try {
      await loadGalleryCandidateImages(job, token);
      if (token === galleryVideoImageLoadToken) {
        await new Promise(resolve => setTimeout(resolve, 180));
        hideGalleryReviewLoader();
      }
    } finally {
      galleryVideoReviewBusy = false;
    }
  }

  function closeGalleryVideoReview() {
    activeGalleryVideoJob = null;
    galleryVideoSelected.clear();
    galleryVideoReviewBusy = false;
    hideGalleryReviewLoader();
    clearGalleryVideoObjectUrls();
    $("gallery-video-candidates").replaceChildren();
    $("gallery-video-review").hidden = true;
  }

  async function publishGalleryVideoSelection() {
    const job = activeGalleryVideoJob;
    if (!job || job.status !== "review") return;
    const ids = [...galleryVideoSelected];
    if (!ids.length) return setStatus($("gallery-video-publish-status"), "Pilih minimal satu foto.", "error");
    if (!confirm(`Simpan ${ids.length} foto ke Galeri ${galleryDetail?.nama || activeGallery}?\n\nFoto akan disimpan dan kemudian tampil di Galeri publik.`)) return;

    const buttonEl = $("gallery-video-publish");
    buttonEl.disabled = true;
    buttonEl.dataset.originalText = buttonEl.textContent;
    buttonEl.textContent = `Menyimpan ${ids.length} foto…`;
    showGalleryReviewLoader("Menyimpan ke Galeri…", `Menyiapkan ${ids.length} foto terpilih.`, 0, false);
    setStatus($("gallery-video-publish-status"), "Menyiapkan penyimpanan foto…");

    try {
      const started = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}/publish`, {
        method: "POST",
        body: JSON.stringify({
          selectedIds: ids,
          caption: $("gallery-video-publish-caption").value.trim() || job.title,
          eventDate: $("gallery-video-publish-date").value || job.eventDate
        })
      });
      if (started.draft) {
        upsertGalleryVideoJob(started.draft);
        activeGalleryVideoJob = started.draft;
        renderGalleryVideoJobs();
      }

      let finished = null;
      while (true) {
        await new Promise(resolve => setTimeout(resolve, 650));
        const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}`);
        const fresh = data.draft;
        if (!fresh) throw new Error("Status penyimpanan tidak ditemukan.");
        upsertGalleryVideoJob(fresh);
        activeGalleryVideoJob = fresh;
        renderGalleryVideoJobs();

        const progress = Math.max(0, Math.min(100, Number(fresh.publishProgress || 0)));
        const total = Number(fresh.publishTotal || ids.length);
        const done = Number(fresh.publishDone || 0);
        const detail = fresh.publishMessage || `${done} dari ${total} foto diproses.`;
        showGalleryReviewLoader("Menyimpan ke Galeri…", detail, progress, false);
        setStatus($("gallery-video-publish-status"), `${detail} ${Math.round(progress)}%`);

        if (fresh.status === "published" || fresh.publishStatus === "done") {
          finished = fresh;
          break;
        }
        if (fresh.publishStatus === "failed") {
          throw new Error(fresh.publishMessage || "Penyimpanan foto gagal.");
        }
      }

      showGalleryReviewLoader("Selesai", finished.publishMessage || "Foto berhasil disimpan ke Galeri.", 100, false);
      setStatus($("gallery-video-publish-status"), finished.publishMessage || "Foto berhasil disimpan ke Galeri.", "success");
      await new Promise(resolve => setTimeout(resolve, 450));
      // Setelah berhasil disimpan, hasil sementara tidak lagi diperlukan.
      // Hapus job + file sementara, sementara foto yang sudah masuk Galeri tetap aman.
      try {
        await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}`, { method: "DELETE", body: "{}" });
      } catch (cleanupError) {
        console.warn("[Admin Galeri] Hasil sementara belum dapat dibersihkan otomatis:", cleanupError.message);
      }
      closeGalleryVideoReview();
      resetGalleryVideoProgress();
      setStatus($("gallery-video-status"));
      await loadGallery(activeGallery);
      await loadGalleryVideoJobs();
      switchGalleryTab("foto");
    } catch (error) {
      hideGalleryReviewLoader();
      setStatus($("gallery-video-publish-status"), error.message, "error");
      buttonEl.disabled = false;
      buttonEl.textContent = buttonEl.dataset.originalText || "Simpan foto terpilih";
      updateGalleryVideoSelection();
    }
  }

  async function retryGalleryVideoJob(job) {
    if (!confirm(`Proses ulang draft “${job.title || job.id}”?`)) return;
    const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}/retry`, { method: "POST", body: "{}" });
    upsertGalleryVideoJob(data.draft);
    renderGalleryVideoJobs();
    startGalleryVideoPolling(job.id);
  }

  async function deleteGalleryVideoJob(job) {
    if (!confirm(`Hapus draft video “${job.title || job.id}”?\n\nVideo sumber dan foto sementara akan dihapus. Foto yang sudah disimpan di Galeri tidak ikut dihapus.`)) return;
    await api(`/api/galeri/${encodeURIComponent(activeGallery)}/video-review/${encodeURIComponent(job.id)}`, { method: "DELETE", body: "{}" });
    if (activeGalleryVideoJob?.id === job.id) closeGalleryVideoReview();
    await loadGalleryVideoJobs();
  }
  // ---------- CREATOR ----------
  const CREATOR_PLATFORM_META = {
    tiktok:{label:"TikTok",icon:"fa-brands fa-tiktok"},
    youtube:{label:"YouTube",icon:"fa-brands fa-youtube"},
    instagram:{label:"Instagram",icon:"fa-brands fa-instagram"}
  };
  const CREATOR_STATUS_LABEL = {ide:"Ide",produksi:"Produksi",siap:"Siap Posting",jadwal:"Terjadwal",posting:"Diposting"};

  function creatorPlatformIcon(platform){ return CREATOR_PLATFORM_META[platform]?.icon || "fa-solid fa-share-nodes"; }
  function creatorPlatformLabel(platform){ return CREATOR_PLATFORM_META[platform]?.label || platform || "Platform"; }
  function creatorEscapeHtml(value){ return String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;"); }
  function creatorRelativeTime(ts){ const n=Number(ts||0); if(!n)return "Belum pernah"; const d=Math.max(0,Date.now()-n); if(d<60000)return "Baru saja"; if(d<3600000)return `${Math.floor(d/60000)} mnt lalu`; if(d<86400000)return `${Math.floor(d/3600000)} jam lalu`; return new Date(n).toLocaleDateString("id-ID",{day:"numeric",month:"short"}); }
  function creatorCompact(n){ return new Intl.NumberFormat("id-ID",{notation:Number(n)>=10000?"compact":"standard",maximumFractionDigits:1}).format(Number(n)||0); }

  async function loadCreator(){
    setStatus($("creator-status"),"Memuat Creator…");
    const data=await api("/api/creator"); creatorData=data; renderCreator();
    setStatus($("creator-status"),"Creator siap digunakan.","success");
  }

  function renderCreator(){
    const d=creatorData?.dashboard||{}; const counts=d.counts||{};
    $("creator-total").textContent=wholeNumber.format(d.total||0);
    $("creator-ready").textContent=wholeNumber.format(counts.siap||0);
    $("creator-scheduled").textContent=wholeNumber.format(counts.jadwal||0);
    $("creator-posted").textContent=wholeNumber.format(counts.posting||0);
    renderCreatorConnectionSummary(); renderCreatorContents(); renderCreatorPerformance(); renderCreatorAccounts();
  }

  function creatorEmpty(text){ const el=document.createElement("div"); el.className="creator-empty"; el.innerHTML=`<i class="fa-solid fa-clapperboard"></i><span>${creatorEscapeHtml(text)}</span>`; return el; }

  function creatorConnection(platform){ return (creatorData?.connections||[]).find(row=>row.platform===platform)||{platform,label:creatorPlatformLabel(platform),configured:false,connected:false,missing:[]}; }

  function renderCreatorConnectionSummary(){
    const row=$("creator-connection-summary"); if(!row)return; row.replaceChildren();
    for(const platform of ["tiktok","youtube","instagram"]){
      const c=creatorConnection(platform); const chip=document.createElement("button"); chip.type="button"; chip.className=`creator-network-chip ${c.connected?"connected":c.configured?"ready":"setup"}`;
      chip.innerHTML=`<i class="${creatorPlatformIcon(platform)}"></i><span>${creatorPlatformLabel(platform)}</span><b>${c.connected?"Terhubung":c.configured?"Siap":"Setup"}</b>`;
      chip.addEventListener("click",()=>{switchCreatorTab("akun"); document.getElementById(`creator-connect-${platform}`)?.scrollIntoView({behavior:"smooth",block:"center"});}); row.append(chip);
    }
  }

  function renderCreatorContents(){
    const list=$("creator-content-list"); if(!list)return; list.replaceChildren();
    const rows=creatorData?.contents||[]; if(!rows.length){list.append(creatorEmpty("Belum ada konten. Tambahkan ide pertama dari form di atas."));return;}
    for(const row of rows){
      const card=document.createElement("article"); card.className="creator-content-card";
      const head=document.createElement("div"); head.className="creator-content-head";
      const copy=document.createElement("div"); copy.className="creator-content-copy";
      const id=document.createElement("span"); id.className="creator-content-id"; id.textContent=row.id;
      const title=document.createElement("strong"); title.textContent=row.title||"Tanpa judul";
      const platforms=document.createElement("div"); platforms.className="creator-platforms";
      for(const p of row.platforms||[]){const chip=document.createElement("span");chip.innerHTML=`<i class="${creatorPlatformIcon(p)}"></i>${creatorPlatformLabel(p)}`;platforms.append(chip);}
      copy.append(id,title,platforms); head.append(copy);
      const del=document.createElement("button"); del.type="button"; del.className="icon-button creator-delete"; del.title="Hapus konten"; del.innerHTML='<i class="fa-solid fa-trash-can"></i>'; del.addEventListener("click",()=>deleteCreatorContent(row)); head.append(del);
      card.append(head);
      const controls=document.createElement("div"); controls.className="creator-content-controls";
      const status=document.createElement("select"); status.dataset.creatorStatus=row.id; status.setAttribute("aria-label","Status konten");
      for(const [key,label] of Object.entries(CREATOR_STATUS_LABEL)){const o=document.createElement("option");o.value=key;o.textContent=label;if(row.status===key)o.selected=true;status.append(o);}
      const schedule=document.createElement("input"); schedule.type="datetime-local"; schedule.dataset.creatorSchedule=row.id; schedule.value=creatorDateTimeLocal(row.scheduledFor); schedule.setAttribute("aria-label","Jadwal posting");
      const save=document.createElement("button"); save.type="button"; save.className="ghost compact"; save.innerHTML='<i class="fa-solid fa-floppy-disk"></i><span>Simpan</span>'; save.addEventListener("click",()=>saveCreatorContent(row.id,status.value,schedule.value,save));
      const metric=document.createElement("button"); metric.type="button"; metric.className="primary compact"; metric.innerHTML='<i class="fa-solid fa-chart-line"></i><span>Performa</span>'; metric.addEventListener("click",()=>openCreatorMetric(row));
      controls.append(status,schedule,save,metric); card.append(controls);
      if(row.notes){const notes=document.createElement("p");notes.className="muted small creator-content-notes";notes.textContent=row.notes;card.append(notes);}
      list.append(card);
    }
  }

  function creatorDateTimeLocal(value){
    const text=String(value||"").trim(); if(!text)return "";
    if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text))return text.slice(0,16);
    const m=text.match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/); if(m)return `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}`;
    return "";
  }

  async function saveCreatorContent(id,status,scheduledFor,button){
    const original=button.innerHTML; button.disabled=true; button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i><span>Menyimpan</span>';
    try{await api(`/api/creator/contents/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify({status,scheduledFor})});await loadCreator();}
    catch(error){setStatus($("creator-status"),error.message,"error");}
    finally{button.disabled=false;button.innerHTML=original;}
  }

  async function deleteCreatorContent(row){
    if(!confirm(`Hapus ${row.id} · ${row.title}?\n\nCatatan performanya juga akan dihapus.`))return;
    await api(`/api/creator/contents/${encodeURIComponent(row.id)}`,{method:"DELETE",body:"{}"}); await loadCreator();
  }

  function renderCreatorPerformance(){
    const list=$("creator-performance-list"); if(!list)return; list.replaceChildren();
    const rows=creatorData?.performance||[]; if(!rows.length){list.append(creatorEmpty("Belum ada data performa. Catat views setelah konten diposting."));return;}
    rows.slice(0,30).forEach((row,index)=>{
      const card=document.createElement("article");card.className="creator-performance-card";
      card.innerHTML=`<span class="creator-rank">${index+1}</span><span class="creator-performance-platform"><i class="${creatorPlatformIcon(row.platform)}"></i></span><div><strong>${creatorEscapeHtml(row.title||row.contentId)}</strong><span>${creatorPlatformLabel(row.platform)} · ${wholeNumber.format(row.views||0)} views</span></div><div class="creator-performance-score"><strong>${number.format(row.engagement||0)}%</strong><span>engagement</span></div>`;
      list.append(card);
    });
  }

  async function connectCreatorPlatform(platform,button){
    const original=button.innerHTML; button.disabled=true; button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> Menyiapkan…';
    try{ const data=await api(`/api/creator/connect/${platform}`,{method:"POST",body:"{}"}); if(!data.authUrl)throw new Error("URL otorisasi tidak tersedia."); location.href=data.authUrl; }
    catch(error){ setStatus($("creator-account-status"),error.message,"error"); button.disabled=false; button.innerHTML=original; }
  }

  async function syncCreatorPlatform(platform,button){
    const original=button.innerHTML; button.disabled=true; button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i>';
    try{await api(`/api/creator/sync/${platform}`,{method:"POST",body:"{}"});setStatus($("creator-account-status"),`${creatorPlatformLabel(platform)} berhasil disinkronkan.`,"success");await loadCreator();}
    catch(error){setStatus($("creator-account-status"),error.message,"error");}
    finally{button.disabled=false;button.innerHTML=original;}
  }

  async function disconnectCreatorPlatform(platform){
    if(!confirm(`Putuskan koneksi ${creatorPlatformLabel(platform)} dari PROxyz Creator?`))return;
    try{await api(`/api/creator/disconnect/${platform}`,{method:"POST",body:"{}"});setStatus($("creator-account-status"),`${creatorPlatformLabel(platform)} diputuskan.`,"success");await loadCreator();}
    catch(error){setStatus($("creator-account-status"),error.message,"error");}
  }

  function renderCreatorAccounts(){
    const list=$("creator-account-list"); if(!list)return; list.replaceChildren();
    const manualRows=creatorData?.dashboard?.accounts||[];
    const connections=creatorData?.connections||[];
    $("creator-account-count").textContent=`${connections.filter(c=>c.connected).length}/3 terhubung`;
    for(const platform of ["tiktok","youtube","instagram"]){
      const c=creatorConnection(platform); const profile=c.profile||{}; const manual=manualRows.find(r=>r.platform===platform);
      const card=document.createElement("article"); card.className=`creator-connect-card ${c.connected?"connected":""}`; card.id=`creator-connect-${platform}`;
      const avatar=profile.avatar ? `<img src="${creatorEscapeHtml(profile.avatar)}" alt="">` : `<i class="${creatorPlatformIcon(platform)}"></i>`;
      const headline=c.connected ? (profile.name||manual?.name||creatorPlatformLabel(platform)) : creatorPlatformLabel(platform);
      const handle=profile.handle ? `@${profile.handle}` : manual?.handle ? `@${manual.handle}` : c.configured ? "Siap dihubungkan" : "Belum dikonfigurasi";
      const stats=c.connected ? `<div class="creator-account-stats"><span><b>${creatorCompact(profile.followers||0)}</b>Follower/Sub</span><span><b>${creatorCompact(profile.posts||0)}</b>Konten</span>${profile.views!==undefined?`<span><b>${creatorCompact(profile.views||0)}</b>Views</span>`:""}</div>` : "";
      card.innerHTML=`<div class="creator-connect-head"><span class="creator-account-avatar">${avatar}</span><div class="creator-connect-copy"><div><strong>${creatorEscapeHtml(headline)}</strong><span class="creator-connection-badge ${c.connected?"ok":c.configured?"ready":"setup"}">${c.connected?'<i class="fa-solid fa-circle-check"></i> Terhubung':c.configured?'Siap dihubungkan':'Perlu setup API'}</span></div><span>${creatorEscapeHtml(handle)}</span></div></div>${stats}<div class="creator-connect-meta"><span><i class="fa-solid fa-clock"></i> ${c.connected?`Sync ${creatorRelativeTime(c.lastSyncAt)}`:(c.missing?.length?creatorEscapeHtml(c.missing.join(" · ")):"OAuth resmi")}</span>${c.error?`<span class="creator-sync-error">${creatorEscapeHtml(c.error)}</span>`:""}</div><div class="creator-connect-actions"></div>`;
      const actions=card.querySelector(".creator-connect-actions");
      if(c.connected){
        const sync=document.createElement("button");sync.type="button";sync.className="primary compact";sync.innerHTML='<i class="fa-solid fa-rotate"></i> Sinkronkan';sync.addEventListener("click",()=>syncCreatorPlatform(platform,sync));actions.append(sync);
        if(profile.url){const open=document.createElement("a");open.className="ghost compact button-link";open.href=profile.url;open.target="_blank";open.rel="noopener";open.innerHTML='<i class="fa-solid fa-arrow-up-right-from-square"></i> Buka akun';actions.append(open);}
        const off=document.createElement("button");off.type="button";off.className="ghost compact danger-text";off.innerHTML='<i class="fa-solid fa-link-slash"></i>';off.title="Putuskan koneksi";off.addEventListener("click",()=>disconnectCreatorPlatform(platform));actions.append(off);
      }else{
        const connect=document.createElement("button");connect.type="button";connect.className="primary compact";connect.disabled=!c.configured;connect.innerHTML=`<i class="fa-solid fa-link"></i> ${c.configured?"Hubungkan":"Setup API dulu"}`;connect.addEventListener("click",()=>connectCreatorPlatform(platform,connect));actions.append(connect);
      }
      list.append(card);
    }
  }

  function switchCreatorTab(tab){
    creatorTab=tab; document.querySelectorAll("[data-creator-tab]").forEach(b=>b.classList.toggle("active",b.dataset.creatorTab===tab));
    for(const name of ["konten","analitik","akun"]){const panel=$(`creator-${name}-panel`);if(panel)panel.hidden=name!==tab;}
  }

  async function generateCreatorIdeas(){
    const topic=$("creator-idea-topic").value.trim()||"konten"; setStatus($("creator-idea-status"),"Menyusun ide…");
    try{const data=await api(`/api/creator/ideas?topic=${encodeURIComponent(topic)}`);const list=$("creator-idea-list");list.replaceChildren();for(const idea of data.ideas||[]){const card=document.createElement("article");card.className="creator-idea-card";const n=document.createElement("span");n.className="creator-idea-no";n.textContent=idea.no;const copy=document.createElement("div");const hook=document.createElement("strong");hook.textContent=idea.hook;const meta=document.createElement("span");meta.textContent=`${idea.format} · ${idea.cta}`;copy.append(hook,meta);const use=document.createElement("button");use.type="button";use.className="ghost compact";use.textContent="Jadikan konten";use.addEventListener("click",()=>{$("creator-content-title").value=idea.hook;switchCreatorTab("konten");$("creator-content-title").focus();});card.append(n,copy,use);list.append(card);}setStatus($("creator-idea-status"),`${(data.ideas||[]).length} ide dibuat.`,"success");}catch(error){setStatus($("creator-idea-status"),error.message,"error");}
  }

  function openCreatorMetric(row){
    $("creator-metric-content-id").value=row.id; $("creator-metric-title").textContent=`${row.id} · ${row.title}`; $("creator-metric-platform").value=(row.platforms||[])[0]||"tiktok"; for(const id of ["creator-metric-views","creator-metric-likes","creator-metric-comments","creator-metric-followers"])$(id).value=""; setStatus($("creator-metric-status")); $("creator-metric-dialog").showModal();
  }


  // ---------- EVENTS ----------
  hydrateAdminIcons();
  $("whatsapp-login-start").addEventListener("click", async () => {
    setStatus($("auth-status"), "Membuka chat pribadi bot PROxyz…");
    try {
      const result = await api("/api/auth/whatsapp-entry");
      if (!result?.waUrl) throw new Error("Alamat WhatsApp bot belum tersedia.");
      setStatus($("auth-status"), "Kirim pesan Login di WhatsApp. Bot akan membalas link masuk.", "success");
      window.location.href = result.waUrl;
    } catch (error) {
      setStatus($("auth-status"), error.message || "WhatsApp PROxyz belum tersedia.", "error");
    }
  });
  $("phone-form").addEventListener("submit", async event => {
    event.preventDefault(); setStatus($("auth-status"), "Mengirim kode…");
    try { const result = await api("/api/auth/request", { method: "POST", body: JSON.stringify({ phone: $("phone").value }) }); challengeId = result.challengeId; challengeExpiresAt = Number(result.expiresAt) || Date.now() + 300000; saveOtpChallenge($("phone").value); $("phone-form").hidden = true; $("otp-form").hidden = false; $("otp").value = ""; $("otp").focus(); setStatus($("auth-status"), "Kode OTP sudah dikirim ke WhatsApp.", "success"); } catch (error) { setStatus($("auth-status"), error.message, "error"); }
  });

  $("otp").addEventListener("input", () => {
    const input = $("otp");
    const digits = String(input.value || "").replace(/\D/g, "").slice(0, 6);
    if (input.value !== digits) input.value = digits;
  });
  $("otp-form").addEventListener("submit", async event => {
    event.preventDefault(); setStatus($("auth-status"), "Memeriksa kode…");
    try { if (!challengeId) throw new Error("Kirim kode OTP terlebih dahulu."); await api("/api/auth/verify", { method: "POST", body: JSON.stringify({ challengeId, code: $("otp").value }) }); clearOtpChallenge(); setStatus($("auth-status")); await bootstrapSession(); } catch (error) { if (/kedaluwarsa|tidak ditemukan|berakhir/i.test(error.message)) clearOtpChallenge(); setStatus($("auth-status"), error.message, "error"); }
  });
  $("change-phone").addEventListener("click", () => { clearOtpChallenge(); setStatus($("auth-status")); });
  $("auth-retry")?.addEventListener("click", () => bootstrapSession());
  window.addEventListener("online", () => { if (sessionRecoveryMode) bootstrapSession(); });
  window.addEventListener("pageshow", event => { if (event.persisted && sessionRecoveryMode) bootstrapSession(); });
  $("logout").addEventListener("click", async () => { try { await api("/api/auth/logout", { method: "POST", body: "{}" }); } catch (_) {} clearSession(); });
  // Kompetisi events
  $("competition-select").addEventListener("change",()=>loadCompetition($("competition-select").value).catch(showError));
  $("competition-refresh").addEventListener("click",()=>loadCompetition(activeCompetition).catch(showError));
  $("competition-create").addEventListener("click",openCompetitionCreate);
  $("competition-empty-create")?.addEventListener("click",openCompetitionCreate);
  $("close-competition-create").addEventListener("click",()=>$("competition-create-dialog").close());
  $("competition-create-format").addEventListener("change",syncCompetitionCreateOptions);
  $("competition-setting-format").addEventListener("change",syncCompetitionSettingOptions);
  $("competition-setting-scoring").addEventListener("change",syncCompetitionSettingOptions);
  $("competition-create-sport").addEventListener("change",syncCompetitionCreateOptions);
  $("competition-create-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("competition-create-status"),"Membuat kompetisi…");try{const body={nama:$("competition-create-name").value,sport:$("competition-create-sport").value,cabangNama:$("competition-create-custom-sport").value.trim(),participantType:$("competition-create-participant-type").value,format:$("competition-create-format").value,groupCount:Number($("competition-create-groups").value||4),advancePerGroup:Number($("competition-create-advance").value||2),thirdPlace:true};const data=await api("/api/kompetisi",{method:"POST",body:JSON.stringify(body)});$("competition-create-dialog").close();await refreshCompetitionProfile();await loadCompetitionIndex();if(data.kompetisi?.id){activeCompetition=data.kompetisi.id;await loadCompetition(activeCompetition);}}catch(error){setStatus($("competition-create-status"),error.message,"error");}});
  $("competition-participant-form").addEventListener("submit",async event=>{event.preventDefault();const text=$("competition-participant-input").value.trim();if(!text)return;setStatus($("competition-participant-status"),"Menambahkan…");try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/participants`,{method:"POST",body:JSON.stringify({text})});$("competition-participant-input").value="";await loadCompetition(activeCompetition);setStatus($("competition-participant-status"),"Peserta ditambahkan.","success");}catch(error){setStatus($("competition-participant-status"),error.message,"error");}});
  $("competition-generate").addEventListener("click",async()=>{if((competitionDetail?.matches||[]).length&&!confirm("Generate ulang hanya dapat dilakukan bila belum ada skor pertandingan. Lanjutkan?"))return;await competitionAction("generate");});
  document.querySelectorAll("[data-competition-tab]").forEach(el=>el.addEventListener("click",()=>switchCompetitionTab(el.dataset.competitionTab)));
  $("competition-settings-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("competition-settings-status"),"Menyimpan…");try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}`,{method:"PATCH",body:JSON.stringify({nama:$("competition-setting-name").value.trim(),cabangNama:$("competition-setting-sport-name").value.trim(),format:$("competition-setting-format").value,groupCount:Number($("competition-setting-groups").value||2),advancePerGroup:Number($("competition-setting-advance").value||2),legs:Number($("competition-setting-legs").value||1),scoringMode:$("competition-setting-scoring").value,bestOf:Number($("competition-setting-bestof").value||1),allowDraw:$("competition-setting-draw").checked,thirdPlace:$("competition-setting-third").checked})});await refreshCompetitionProfile();await loadCompetition(activeCompetition);setStatus($("competition-settings-status"),"Pengaturan disimpan.","success");}catch(error){setStatus($("competition-settings-status"),error.message,"error");}});
  $("competition-reset").addEventListener("click",async()=>{if(!confirm("Reset semua jadwal, skor, fase, dan pembagian grup? Peserta tetap disimpan."))return;try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/reset-schedule`,{method:"POST",body:"{}"});await loadCompetition(activeCompetition);}catch(error){showError(error);}});
  $("competition-manager-add").addEventListener("click",()=>{setStatus($("competition-manager-status"));$("competition-manager-phone").value="";$("competition-manager-name").value="";$("competition-manager-dialog").showModal();});
  $("close-competition-manager").addEventListener("click",()=>$("competition-manager-dialog").close());
  $("competition-manager-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("competition-manager-status"),"Menambahkan…");try{await api(`/api/kompetisi/${encodeURIComponent(activeCompetition)}/admin`,{method:"POST",body:JSON.stringify({phone:$("competition-manager-phone").value,name:$("competition-manager-name").value})});$("competition-manager-dialog").close();await loadCompetition(activeCompetition);}catch(error){setStatus($("competition-manager-status"),error.message,"error");}});

  // Creator events
  document.querySelectorAll("[data-creator-tab]").forEach(el=>el.addEventListener("click",()=>switchCreatorTab(el.dataset.creatorTab)));
  $("creator-refresh").addEventListener("click",()=>loadCreator().catch(showError));
  $("creator-idea-generate").addEventListener("click",()=>generateCreatorIdeas().catch(showError));
  $("creator-idea-topic").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();generateCreatorIdeas().catch(showError);}});
  $("creator-content-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("creator-content-status"),"Menyimpan konten…");try{const platforms=[...document.querySelectorAll("[data-creator-platform]:checked")].map(el=>el.value);await api("/api/creator/contents",{method:"POST",body:JSON.stringify({title:$("creator-content-title").value.trim(),platforms,notes:$("creator-content-notes").value.trim()})});$("creator-content-title").value="";$("creator-content-notes").value="";setStatus($("creator-content-status"),"Konten ditambahkan.","success");await loadCreator();}catch(error){setStatus($("creator-content-status"),error.message,"error");}});
  $("creator-account-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("creator-account-status"),"Menyimpan akun…");try{await api("/api/creator/accounts",{method:"POST",body:JSON.stringify({platform:$("creator-account-platform").value,handle:$("creator-account-handle").value.trim(),name:$("creator-account-name").value.trim()})});$("creator-account-handle").value="";$("creator-account-name").value="";setStatus($("creator-account-status"),"Akun ditambahkan.","success");await loadCreator();}catch(error){setStatus($("creator-account-status"),error.message,"error");}});
  $("close-creator-metric").addEventListener("click",()=>$("creator-metric-dialog").close());
  $("creator-metric-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("creator-metric-status"),"Menyimpan performa…");try{const id=$("creator-metric-content-id").value;await api(`/api/creator/contents/${encodeURIComponent(id)}/metrics`,{method:"POST",body:JSON.stringify({platform:$("creator-metric-platform").value,views:Number($("creator-metric-views").value||0),likes:Number($("creator-metric-likes").value||0),comments:Number($("creator-metric-comments").value||0),followers:Number($("creator-metric-followers").value||0)})});$("creator-metric-dialog").close();await loadCreator();switchCreatorTab("analitik");}catch(error){setStatus($("creator-metric-status"),error.message,"error");}});

  document.querySelectorAll(".app-tab").forEach(el => el.addEventListener("click", () => switchView(el.dataset.view)));
  $("app-tabs-toggle").addEventListener("click", () => {
    closeAdminAccountMenu();
    const dock = $("app-tabs");
    const expanded = !dock.classList.contains("is-expanded");
    dock.classList.toggle("is-expanded", expanded);
    $("app-tabs-toggle").setAttribute("aria-expanded", String(expanded));
  });
  $("admin-settings-open").addEventListener("click", openAdminSettings);
  $("admin-settings-close").addEventListener("click", () => $("admin-settings-dialog").close());
  $("admin-settings-edit-name").addEventListener("click", () => { $("admin-settings-dialog").close(); openUserNameDialog(null, true); });
  $("admin-settings-reset-order").addEventListener("click", () => { adminSettingsDraftOrder = ADMIN_APP_KEYS.filter(key => appAvailability()[key]); renderAdminSettingsAppOrder(); });
  $("kas-groups-refresh").addEventListener("click", () => loadKasSettingsGroups());
  $("kas-group-list").addEventListener("click", event => {
    const install = event.target.closest("[data-group-install]");
    if (!install || install.disabled) return;
    installActiveKasToGroup(install.dataset.groupInstall, install);
  });
  $("admin-settings-app-list").addEventListener("click", event => {
    const button = event.target.closest("[data-move]");
    const row = event.target.closest("[data-app-key]");
    if (!button || !row) return;
    const index = adminSettingsDraftOrder.indexOf(row.dataset.appKey);
    if (index < 0) return;
    const nextIndex = button.dataset.move === "up" ? index - 1 : index + 1;
    if (nextIndex < 0 || nextIndex >= adminSettingsDraftOrder.length) return;
    [adminSettingsDraftOrder[index], adminSettingsDraftOrder[nextIndex]] = [adminSettingsDraftOrder[nextIndex], adminSettingsDraftOrder[index]];
    renderAdminSettingsAppOrder();
  });
  $("admin-settings-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!adminSettingsDraftOrder.length) return;
    setStatus($("admin-settings-status"), "Menyimpan pengaturan…");
    try {
      const data = await api("/api/me/preferences", { method:"PATCH", body:JSON.stringify({ appOrder:adminSettingsDraftOrder, defaultApp:adminSettingsDraftOrder[0] }) });
      me.adminWebPreferences = data.preferences;
      applyAdminAppOrder(normalizedAdminAppOrder());
      syncProxyzAppSwitcherLabel();
      setStatus($("admin-settings-status"), "Pengaturan disimpan.", "success");
      setTimeout(() => { if ($("admin-settings-dialog").open) $("admin-settings-dialog").close(); }, 350);
    } catch (error) { setStatus($("admin-settings-status"), error.message, "error"); }
  });
  $("close-user-name").addEventListener("click", () => $("user-name-dialog").close());
  $("users-refresh").addEventListener("click", () => loadUsers().catch(showError));
  $("users-search").addEventListener("input", renderUsers);
  $("user-name-form").addEventListener("submit", async event => {
    event.preventDefault();
    const userId = $("user-name-id").value;
    const name = $("user-name-input").value.trim();
    const isSelf = userId === me.userId;
    setStatus($("user-name-status"), "Menyimpan…");
    try {
      if (isSelf) {
        const data = await api("/api/me/name", { method: "PATCH", body: JSON.stringify({ name }) });
        me = data.user;
        renderMe();
      } else {
        await api("/api/users/name", { method: "PATCH", body: JSON.stringify({ userId, name }) });
        await loadUsers();
      }
      $("user-name-dialog").close();
    } catch (error) { setStatus($("user-name-status"), error.message, "error"); }
  });

  // Kas events
  $("kas-select").addEventListener("change", () => loadKas($("kas-select").value).catch(showError));
  document.querySelectorAll("[data-kas-tab]").forEach(btn => btn.addEventListener("click", () => setKasTab(btn.dataset.kasTab)));
  $("kas-report-month").addEventListener("click", () => { setKasReportMonth(); loadKasReport().catch(showError); });
  $("kas-report-year").addEventListener("click", () => { setKasReportYear(); loadKasReport().catch(showError); });
  $("kas-report-month-select").addEventListener("change", updateKasReportShortcutLabels);
  $("kas-report-year-select").addEventListener("change", updateKasReportShortcutLabels);
  $("kas-report-load").addEventListener("click", () => loadKasReport().catch(showError));
  $("kas-report-groups-all").addEventListener("change", event => {
    const checked = Boolean(event.target.checked);
    document.querySelectorAll('#kas-report-group-list input[data-kas-report-group-id]').forEach(input => { input.checked = checked; });
    updateKasReportGroupSelectAll();
  });
  $("kas-report-group-list").addEventListener("change", event => {
    if (event.target.matches('input[data-kas-report-group-id]')) updateKasReportGroupSelectAll();
  });
  $("kas-report-wa-pdf").addEventListener("click", () => sendKasReportWhatsApp("pdf_self").catch(showError));
  $("kas-report-wa-pdf-target").addEventListener("click", () => sendKasReportWhatsApp("pdf_group").catch(showError));
  $("kas-report-wa-complete").addEventListener("click", () => sendKasReportWhatsApp("complete_group").catch(showError));
  $("kas-report-wa-simple").addEventListener("click", () => sendKasReportWhatsApp("simple_group").catch(showError));
  $("kas-schedule-add").addEventListener("click", () => openKasScheduleDialog());
  $("kas-auto-settings-save")?.addEventListener("click", saveKasAutomationSettings);
  $("close-kas-schedule").addEventListener("click", () => { kasScheduleEditing = null; $("kas-schedule-dialog").close(); });
  $("kas-schedule-form").addEventListener("submit", submitKasSchedule);
  $("kas-schedule-amount").addEventListener("input", () => formatNominalInput($("kas-schedule-amount")));
  $("kas-manager-add").addEventListener("click", openKasManagerDialog);
  $("close-kas-manager").addEventListener("click", () => $("kas-manager-dialog").close());
  $("kas-manager-form").addEventListener("submit", submitKasManager);
  $("kas-web-access-save").addEventListener("click", () => saveKasWebAccess().catch(showError));
  $("kas-viewer-add").addEventListener("click", openKasViewerDialog);
  $("close-kas-viewer").addEventListener("click", () => $("kas-viewer-dialog").close());
  $("kas-viewer-form").addEventListener("submit", submitKasViewer);
  $("kas-category-add").addEventListener("click", () => openKasCategoryDialog("keluar"));
  $("close-kas-category").addEventListener("click", () => { kasCategoryEditing = null; $("kas-category-dialog").close(); });
  $("kas-category-form").addEventListener("submit", submitKasCategory);
  $("close-evidence-dialog").addEventListener("click", () => $("evidence-dialog").close());
  $("upload-evidence").addEventListener("click", uploadEvidence);
  $("refresh").addEventListener("click", () => loadKas(activeKas).catch(showError));
  $("kas-fab").addEventListener("click", () => {
    const menu = $("kas-fab-menu");
    menu.hidden = !menu.hidden;
    $("kas-fab").setAttribute("aria-expanded", String(!menu.hidden));
  });
  $("kas-fab-income").addEventListener("click", () => {
    $("kas-fab-menu").hidden = true;
    $("kas-fab").setAttribute("aria-expanded", "false");
    openKasCreate("masuk");
  });
  $("kas-fab-expense").addEventListener("click", () => {
    $("kas-fab-menu").hidden = true;
    $("kas-fab").setAttribute("aria-expanded", "false");
    openKasCreate("keluar");
  });
  $("tx-type").addEventListener("change", updateKasCategories);
  $("tx-amount").addEventListener("input", () => formatNominalInput($("tx-amount")));
  $("tx-amount-thousand").addEventListener("click", () => {
    const digits = nominalDigits($("tx-amount").value);
    if (!digits) { $("tx-amount").focus(); return; }
    $("tx-amount").value = formatNominalText(`${digits}000`);
    $("tx-amount").focus();
  });
  $("close-dialog").addEventListener("click", () => $("tx-dialog").close());
  $("load-more").addEventListener("click", () => loadKasTransactions(false).catch(showError));
  let kasSearchTimer; $("search").addEventListener("input", () => { clearTimeout(kasSearchTimer); kasSearchTimer = setTimeout(() => loadKasTransactions(true).catch(showError), 300); });
  $("tx-form").addEventListener("submit", async event => {
    event.preventDefault();
    const ref = $("tx-ref").value;
    const nominal = parseNominalText($("tx-amount").value);
    if (!nominal) return setStatus($("form-status"), "Nominal belum valid.", "error");
    const isEdit = Boolean(ref);
    const payload = { jenis: $("tx-type").value, nominal, kategori: $("tx-category").value, keteranganDasar: $("tx-description").value.trim(), varian: $("tx-variant").value.trim(), catatan: $("tx-note").value.trim(), label: parseTags($("tx-tags").value), tanggal: transactionTimestampFromForm($("tx-date").value, isEdit ? kasEditingTimestamp : 0) };
    if (ref) payload.alasan = $("tx-reason").value.trim() || "Edit melalui Web PROxyz";
    const submitScrollY = window.scrollY || window.pageYOffset || 0;
    setStatus($("form-status"), "Menyimpan…");
    try {
      await api(ref ? `/api/kas/${encodeURIComponent(activeKas)}/transaksi/${encodeURIComponent(ref)}` : `/api/kas/${encodeURIComponent(activeKas)}/transaksi`, { method: ref ? "PUT" : "POST", body: JSON.stringify(payload) });
      $("tx-dialog").close();
      if (isEdit) { kasPendingScrollY = submitScrollY; kasPendingFocusRef = ref; }
      else { kasPendingScrollY = null; kasPendingFocusRef = ""; }
      await loadKas(activeKas);
      if (isEdit) restoreKasTransactionViewport();
    } catch (error) { setStatus($("form-status"), error.message, "error"); }
  });

  function btReportSection(title, subtitle = "") {
    const section = document.createElement("section");
    section.className = "bt-report-section";
    const head = document.createElement("div");
    head.className = "bt-report-section-head";
    const heading = document.createElement("h3");
    heading.textContent = title;
    head.appendChild(heading);
    if (subtitle) {
      const note = document.createElement("span");
      note.textContent = subtitle;
      head.appendChild(note);
    }
    section.appendChild(head);
    return section;
  }

  function btReportRow(labelText, valueText, detailText = "", tone = "") {
    const row = document.createElement("div");
    row.className = `bt-report-row${tone ? ` is-${tone}` : ""}`;
    const left = document.createElement("div");
    left.className = "bt-report-row-label";
    const label = document.createElement("span");
    label.textContent = labelText;
    left.appendChild(label);
    if (detailText) {
      const detail = document.createElement("small");
      detail.textContent = detailText;
      left.appendChild(detail);
    }
    const value = document.createElement("b");
    value.textContent = valueText;
    row.append(left, value);
    return row;
  }

  function btManageField({ name, label, type = "text", value = "", required = false, options = [], min, max, step, placeholder = "", disabled = false, help = "" }) {
    const wrap = document.createElement("label");
    wrap.className = "bt-manage-field";
    const title = document.createElement("span"); title.textContent = label; wrap.appendChild(title);
    let input;
    if (type === "select") {
      input = document.createElement("select");
      for (const option of options) input.appendChild(new Option(option.label, option.value));
      input.value = String(value ?? "");
    } else if (type === "textarea") {
      input = document.createElement("textarea"); input.rows = 3; input.value = String(value ?? "");
    } else {
      input = document.createElement("input"); input.type = type; input.value = type === "checkbox" ? "" : String(value ?? "");
      if (type === "checkbox") input.checked = Boolean(value);
    }
    input.name = name; input.dataset.btField = name; input.required = required; input.disabled = disabled;
    if (min !== undefined) input.min = String(min); if (max !== undefined) input.max = String(max); if (step !== undefined) input.step = String(step);
    if (placeholder) input.placeholder = placeholder;
    wrap.appendChild(input);
    if (help) { const note = document.createElement("small"); note.textContent = help; wrap.appendChild(note); }
    return wrap;
  }

  function openBtManage(type, row = null) {
    const dialog = $("bt-manage-dialog"), fields = $("bt-manage-fields");
    fields.replaceChildren(); $("bt-manage-status").textContent = "";
    btManageState = { type, row };
    const season = btCurrentSeason();
    const targets = btDetail?.targets || {};
    let title = "Kelola Bertunas", specs = [];
    if (type === "season") {
      title = "Buat musim tanam";
      specs = [
        { name: "namaMusim", label: "Nama musim", value: `Musim ${(btDetail?.seasons || []).length + 1}`, required: true },
        { name: "komoditas", label: "Tanaman pertama (opsional)", placeholder: "Contoh: Cabai" },
        { name: "category", label: "Kategori tanaman pertama", type: "select", value: "hortikultura", options: [{ value: "pangan", label: "Tanaman pangan" }, { value: "hortikultura", label: "Hortikultura" }, { value: "lainnya", label: "Lainnya" }] },
        { name: "preset", label: "Sistem usaha", type: "select", value: "1", options: [{ value: "1", label: "Catatan usaha" }, { value: "pangan1", label: "Pangan · Potong modal" }, { value: "pangan2", label: "Pangan · Bagi peran" }, { value: "horti", label: "Hortikultura · Modal kembali + laba" }] }
      ];
    } else if (type === "crop-create" || type === "crop-edit") {
      title = type === "crop-create" ? "Tambah tanaman" : `Edit ${row?.komoditas || "tanaman"}`;
      specs = [
        { name: "komoditas", label: "Nama tanaman", value: row?.komoditas || "", required: true },
        { name: "category", label: "Kategori", type: "select", value: row?.category || "lainnya", options: [{ value: "pangan", label: "Tanaman pangan" }, { value: "hortikultura", label: "Hortikultura" }, { value: "lainnya", label: "Lainnya" }] },
        { name: "plantingDate", label: "Tanggal tanam", type: "date", value: row?.plantingDate || "", help: "Kosongkan jika tanaman belum ditanam." }
      ];
    } else if (type === "target") {
      title = "Atur target musim";
      specs = [
        { name: "harvestKg", label: "Target panen (kg)", type: "number", min: 0, step: "0.01", value: targets.harvestKg || 0 },
        { name: "revenue", label: "Target omzet (Rp)", type: "number", min: 0, step: 1, value: targets.revenue || 0 },
        { name: "profit", label: "Target laba (Rp)", type: "number", min: 0, step: 1, value: targets.profit || 0 },
        { name: "expense", label: "Batas biaya (Rp)", type: "number", min: 0, step: 1, value: targets.expense || 0, help: "Jika ada total anggaran, batas biaya mengikuti anggaran." }
      ];
    } else if (type === "budget-create" || type === "budget-edit") {
      title = type === "budget-create" ? "Tambah anggaran" : `Edit anggaran #${row?.nomor || ""}`;
      specs = [
        { name: "category", label: "Kategori biaya", type: "select", value: row?.category || "Benih", options: (btDetail?.expenseCategories || ["Bibit", "Pupuk", "Pestisida", "Tenaga kerja", "Operasional", "Lainnya"]).map(x => ({ value: x, label: x })) },
        { name: "description", label: "Keterangan", value: row?.description || "", required: true },
        { name: "amount", label: "Nominal anggaran (Rp)", type: "number", min: 1, step: 1, value: row?.amount || "", required: true },
        { name: "note", label: "Catatan", type: "textarea", value: row?.note || "" }
      ];
    } else if (type === "tunas-config") {
      const t = btTunasData || {};
      title = "Pengaturan Tunas";
      specs = [
        { name: "enabled", label: "Aktifkan Tunas", type: "checkbox", value: t.enabled },
        { name: "unitValue", label: "Nilai per unit (Rp)", type: "number", min: 1, step: 1, value: t.unitValue || 100000, disabled: Boolean(t.locked || t.soldUnits > 0), help: t.locked || t.soldUnits > 0 ? "Nilai unit terkunci karena sudah ada investor." : "" },
        { name: "issuedUnits", label: "Jumlah unit diterbitkan", type: "number", min: t.soldUnits || 0, step: 1, value: t.issuedUnits || 0 },
        { name: "managerRatio", label: "Rasio pengelola", type: "number", min: 0, step: "0.01", value: t.managerRatio ?? 1 },
        { name: "investorRatio", label: "Rasio investor", type: "number", min: 0.01, step: "0.01", value: t.investorRatio ?? 2 }
      ];
    } else if (type === "tunas-buy") {
      title = "Catat pembelian Tunas";
      specs = [
        { name: "investorName", label: "Nama investor", required: true },
        { name: "units", label: "Jumlah unit", type: "number", min: 1, step: 1, required: true }
      ];
    } else if (type === "settings") {
      title = "Pengaturan lahan dan usaha";
      specs = [
        { name: "nama", label: "Nama lahan / usaha", value: btDetail.nama || "", required: true },
        { name: "lokasi", label: "Lokasi", value: btDetail.lokasi || "" },
        { name: "luas", label: "Luas lahan", value: btDetail.luas || "", placeholder: "Contoh: 300 m²" },
        { name: "pengelola", label: "Nama peran pengelola", value: btDetail.roleNames?.pengelola || "Pengelola" },
        { name: "lahan", label: "Nama peran pemilik lahan", value: btDetail.roleNames?.lahan || "Pemilik Lahan" },
        { name: "sharingMode", label: "Sistem bagi hasil", type: "select", value: btDetail.sharing?.key || "catatan", options: [{ value: "catatan", label: "Catatan usaha" }, { value: "pangan1", label: "Pangan · Potong modal" }, { value: "pangan2", label: "Pangan · Bagi peran" }, { value: "horti", label: "Hortikultura · Modal kembali + laba" }, { value: "custom", label: "Rasio custom" }] },
        { name: "sharingRatio", label: "Rasio custom (opsional)", value: btDetail.sharing?.key === "custom" && btDetail.sharing?.roles ? `${btDetail.sharing.roles.pengelola || 0}:${btDetail.sharing.roles.modal || 0}:${btDetail.sharing.roles.lahan || 0}` : "", placeholder: "Contoh: 4:4:2", help: "Isi jika ingin menggunakan rasio custom. Gunakan format pengelola:modal:lahan." }
      ];
    } else if (type === "admin") {
      title = "Tambah Admin Bertunas";
      specs = [
        { name: "phone", label: "Nomor WhatsApp", type: "tel", placeholder: "08xxxxxxxxxx", required: true },
        { name: "name", label: "Nama admin", required: true }
      ];
    }
    $("bt-manage-title").textContent = title;
    $("bt-manage-eyebrow").textContent = `Musim ${season?.nama || "terpilih"}`;
    for (const spec of specs) fields.appendChild(btManageField(spec));
    dialog.showModal();
  }

  async function submitBtManage(event) {
    if (event.submitter?.hasAttribute("data-dialog-dismiss")) return;
    event.preventDefault();
    if (!btManageState || !activeBertunas) return;
    const { type, row } = btManageState;
    const body = { seasonId: btSelectedSeason() };
    for (const input of $("bt-manage-fields").querySelectorAll("[data-bt-field]")) {
      if (input.disabled) continue;
      if (type === "tunas-config" && input.name !== "enabled" && !$("bt-manage-fields").querySelector('[name="enabled"]')?.checked) continue;
      body[input.name] = input.type === "checkbox" ? input.checked : (input.type === "number" ? Number(input.value || 0) : input.value.trim());
    }
    setStatus($("bt-manage-status"), "Menyimpan perubahan…");
    try {
      let endpoint = "", method = "POST", payload = body;
      if (type === "season") endpoint = "musim";
      else if (type === "crop-create") endpoint = "tanaman";
      else if (type === "crop-edit") { endpoint = `tanaman/${encodeURIComponent(row.id)}`; method = "PUT"; }
      else if (type === "target") { endpoint = "target"; method = "PUT"; }
      else if (type === "budget-create") endpoint = "anggaran";
      else if (type === "budget-edit") { endpoint = `anggaran/${encodeURIComponent(row.id)}`; method = "PUT"; payload = { seasonId: btSelectedSeason(), changes: { category: body.category, description: body.description, amount: body.amount, note: body.note } }; }
      else if (type === "tunas-config") { endpoint = "tunas"; method = "PUT"; }
      else if (type === "tunas-buy") endpoint = "tunas/beli";
      else if (type === "settings") { endpoint = "pengaturan"; method = "PUT"; }
      else if (type === "admin") endpoint = "pengelola";
      if (!endpoint) throw new Error("Jenis perubahan tidak dikenali.");
      if (type === "season" && !body.komoditas) delete body.komoditas;
      if (type === "crop-create" || type === "crop-edit") body.plantingDate = body.plantingDate || null;
      if (type === "tunas-config" && body.enabled === false) payload = { seasonId: btSelectedSeason(), enabled: false };
      if (type === "tunas-config" && Number(body.issuedUnits || 0) <= 0) delete payload.issuedUnits;
      const result = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/${endpoint}`, { method, body: JSON.stringify(payload) });
      $("bt-manage-dialog").close(); btManageState = null;
      if (type === "season") {
        await loadBertunas(activeBertunas, false);
        if (result.season?.id) { $("bt-season").value = result.season.id; await reloadBertunasForContext({ resetCrop: true }); }
      } else {
        await reloadBertunasForContext({ resetCrop: type.startsWith("crop-") });
      }
      if (type === "tunas-buy" || type === "tunas-config") await renderBtTunas();
      if (type === "settings" || type === "admin" || type.startsWith("budget-") || type === "target") await renderBtSettings();
    } catch (error) { setStatus($("bt-manage-status"), error.message || "Perubahan gagal disimpan.", "error"); }
  }

  async function deleteBtCrop(crop) {
    const name = crop?.komoditas || `Tanaman ${crop?.id || ""}`;
    if (!confirm(`Hapus permanen ${name}?

Penghapusan hanya diizinkan jika belum ada transaksi, panen, aktivitas, jadwal, anggaran, atau riwayat penyelesaian. Jika sudah memiliki riwayat, gunakan Arsipkan agar laporan lama tetap utuh.`)) return;
    try {
      await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/tanaman/${encodeURIComponent(crop.id)}`, {
        method: "DELETE",
        body: JSON.stringify({ seasonId: btSelectedSeason() })
      });
      if (btCropScope === crop.id) btCropScope = BT_ALL_CROPS;
      await reloadBertunasForContext();
    } catch (error) {
      showError(error);
    }
  }

  async function archiveBtCrop(crop) {
    const archive = crop.status !== "arsip";
    const message = archive
      ? `Arsipkan ${crop.komoditas}? Data biaya, panen, aktivitas, dan laporan tetap disimpan.`
      : `Pulihkan ${crop.komoditas} ke daftar tanaman aktif?`;
    if (!confirm(message)) return;
    try {
      const action = archive ? "arsip" : "pulihkan";
      await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/tanaman/${encodeURIComponent(crop.id)}/${action}`, { method: "POST", body: JSON.stringify({ seasonId: btSelectedSeason() }) });
      if (btCropScope === crop.id && archive) btCropScope = BT_ALL_CROPS;
      await reloadBertunasForContext();
    } catch (error) { showError(error); }
  }

  async function finishBtSeason() {
    const season = btCurrentSeason(); if (!season || season.status === "selesai") return;
    if (!confirm(`Selesaikan ${season.nama}? Laporan dan pembagian hasil akan dibekukan sebagai snapshot. Pastikan seluruh biaya dan panen sudah benar.`)) return;
    try {
      const result = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/musim/${encodeURIComponent(season.id)}/selesai`, { method: "POST", body: "{}" });
      await reloadBertunasForContext({ resetCrop: true });
      alert(result.message || "Musim berhasil diselesaikan.");
    } catch (error) { showError(error); }
  }

  async function reopenBtSeason() {
    const season = btCurrentSeason(); if (!season || season.status !== "selesai") return;
    if (!confirm(`Buka kembali ${season.nama}? Snapshot penyelesaian akan dibatalkan. Pembukaan kembali ditolak jika sudah ada pembagian yang berstatus dibayar.`)) return;
    try {
      const result = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/musim/${encodeURIComponent(season.id)}/buka-kembali`, { method: "POST", body: "{}" });
      await reloadBertunasForContext({ resetCrop: true });
      alert(result.message || "Musim dibuka kembali.");
    } catch (error) { showError(error); }
  }

  async function renderBtTunas() {
    const host = $("bt-tunas-summary"); if (!host || !activeBertunas) return;
    host.replaceChildren(); setStatus($("bt-tunas-status"), "Memuat data Tunas…");
    try {
      const q = new URLSearchParams({ season: btSelectedSeason() });
      const result = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/tunas?${q}`);
      btTunasData = result.tunas || {};
      const t = btTunasData, owner = btDetail.role === "owner", closed = btCurrentSeason()?.status === "selesai";
      const metrics = [
        ["Status", t.enabled ? "Aktif" : "Nonaktif"], ["Unit diterbitkan", number.format(t.issuedUnits || 0)],
        ["Terjual", number.format(t.soldUnits || 0)], ["Tersedia", number.format(t.availableUnits || 0)],
        ["Nilai per unit", rupiah.format(t.unitValue || 0)], ["Modal Tunas", rupiah.format(t.capital || 0)]
      ];
      const grid = document.createElement("div"); grid.className = "bt-tunas-metrics";
      metrics.forEach(([label, value]) => { const card = document.createElement("article"); card.className = "bt-tunas-metric"; const a = document.createElement("span"); a.textContent = label; const b = document.createElement("b"); b.textContent = value; card.append(a,b); grid.appendChild(card); });
      host.appendChild(grid);
      const actions = document.createElement("div"); actions.className = "bt-settings-actions";
      if (owner && !closed) { const config = document.createElement("button"); config.className = "ghost compact"; config.textContent = "Pengaturan Tunas"; config.addEventListener("click", () => openBtManage("tunas-config")); actions.appendChild(config); }
      if (t.enabled && !closed && t.availableUnits > 0) { const buy = document.createElement("button"); buy.className = "primary compact"; buy.textContent = "Catat investor"; buy.addEventListener("click", () => openBtManage("tunas-buy")); actions.appendChild(buy); }
      host.appendChild(actions);
      const holderSection = document.createElement("section"); holderSection.className = "bt-settings-section";
      const h = document.createElement("h3"); h.textContent = "Pemilik Tunas"; holderSection.appendChild(h);
      if (!(t.holders || []).length) holderSection.appendChild(btReportEmpty("Belum ada investor Tunas."));
      else (t.holders || []).forEach(row => holderSection.appendChild(btSimpleRow(row.investorName, `${number.format(row.units)} unit`, rupiah.format(row.amount))));
      host.appendChild(holderSection);
      const txSection = document.createElement("section"); txSection.className = "bt-settings-section";
      const txHead = document.createElement("h3"); txHead.textContent = "Riwayat investasi"; txSection.appendChild(txHead);
      if (!(t.transactions || []).length) txSection.appendChild(btReportEmpty("Belum ada pembelian Tunas."));
      else (t.transactions || []).slice().reverse().slice(0, 12).forEach(row => txSection.appendChild(btSimpleRow(row.investorName || "Investor", `${row.date || "-"} · ${number.format(row.units || 0)} unit`, rupiah.format(row.amount || 0))));
      host.appendChild(txSection);
      const settlement = result.settlement || {};
      if (settlement.row) {
        const paySection = document.createElement("section"); paySection.className = "bt-settings-section";
        const ph = document.createElement("h3"); ph.textContent = "Pembagian hasil musim"; paySection.appendChild(ph);
        paySection.appendChild(btSimpleRow("Total pembagian", rupiah.format(settlement.total || 0), `Dibayar ${rupiah.format(settlement.paid || 0)} · Belum ${rupiah.format(settlement.unpaid || 0)}`));
        (settlement.payments || []).forEach(row => {
          const line = btSimpleRow(row.name || row.role || `Penerima #${row.id}`, row.status === "dibayar" ? "Sudah dibayar" : "Belum dibayar", rupiah.format(row.amount || 0));
          if (owner) { const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "ghost compact"; toggle.textContent = row.status === "dibayar" ? "Batalkan status" : "Tandai dibayar"; toggle.addEventListener("click", async () => { try { const state = row.status === "dibayar" ? "belum" : "bayar"; await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/musim/${encodeURIComponent(btSelectedSeason())}/pembayaran/${encodeURIComponent(row.id)}/${state}`, { method: "POST", body: "{}" }); await renderBtTunas(); } catch (error) { showError(error); } }); line.appendChild(toggle); }
          paySection.appendChild(line);
        });
        host.appendChild(paySection);
      }
      setStatus($("bt-tunas-status"), "Data Tunas berhasil dimuat.", "success");
    } catch (error) { setStatus($("bt-tunas-status"), error.message || "Data Tunas gagal dimuat.", "error"); }
  }

  function btSimpleRow(title, subtitle = "", value = "") {
    const row = document.createElement("div"); row.className = "bt-simple-row";
    const info = document.createElement("div"); info.className = "bt-simple-row-info";
    const strong = document.createElement("strong"); strong.textContent = title;
    const small = document.createElement("small"); small.textContent = subtitle;
    info.append(strong, small);
    const side = document.createElement("div"); side.className = "bt-simple-row-side";
    const amount = document.createElement("b"); amount.textContent = value; side.appendChild(amount);
    row.append(info, side); return row;
  }

  async function renderBtSettings() {
    const host = $("bt-settings-content"); if (!host || !activeBertunas) return;
    host.replaceChildren(); setStatus($("bt-settings-status"), "Memuat pengaturan…");
    const owner = btDetail.role === "owner", closed = btCurrentSeason()?.status === "selesai";
    $("bt-settings-edit").hidden = !owner; $("bt-settings-edit").disabled = closed; $("bt-target-edit").disabled = closed; $("bt-budget-add").disabled = closed; $("bt-admin-add").hidden = !owner;
    try {
      const q = new URLSearchParams({ season: btSelectedSeason() });
      const data = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/anggaran?${q}`);
      btBudgets = data.anggaran || [];
      const land = document.createElement("section"); land.className = "bt-settings-section";
      const heading = document.createElement("h3"); heading.textContent = "Identitas lahan"; land.appendChild(heading);
      land.appendChild(btSimpleRow(btDetail.nama || "Bertunas", btDetail.lokasi || "Lokasi belum diatur", btDetail.luas || "Luas belum diatur"));
      land.appendChild(btSimpleRow("Peran usaha", `${btDetail.roleNames?.pengelola || "Pengelola"} · ${btDetail.roleNames?.lahan || "Pemilik Lahan"}`, btDetail.sharing?.label || "Catatan usaha"));
      host.appendChild(land);
      const target = document.createElement("section"); target.className = "bt-settings-section";
      const th = document.createElement("h3"); th.textContent = "Target musim"; target.appendChild(th);
      const tg = btDetail.targets || {};
      target.appendChild(btSimpleRow("Target panen", tg.harvestKg ? `${number.format(tg.harvestKg)} kg` : "Belum diatur", ""));
      target.appendChild(btSimpleRow("Target omzet", tg.revenue ? rupiah.format(tg.revenue) : "Belum diatur", ""));
      target.appendChild(btSimpleRow("Target laba", tg.profit ? rupiah.format(tg.profit) : "Belum diatur", ""));
      target.appendChild(btSimpleRow("Batas biaya", tg.expense ? rupiah.format(tg.expense) : "Mengikuti anggaran / belum diatur", ""));
      host.appendChild(target);
      const budget = document.createElement("section"); budget.className = "bt-settings-section";
      const bh = document.createElement("h3"); bh.textContent = `Anggaran (${btBudgets.filter(x => !x.deletedAt).length})`; budget.appendChild(bh);
      const activeBudgets = btBudgets.slice().reverse();
      if (!activeBudgets.length) budget.appendChild(btReportEmpty("Belum ada anggaran yang dicatat."));
      activeBudgets.forEach(row => {
        const line = btSimpleRow(`${row.category || "Biaya"} · ${row.description || "-"}`, row.deletedAt ? "Diarsipkan" : (row.note || "Anggaran musim"), rupiah.format(row.amount || 0));
        if (!closed) {
          const edit = document.createElement("button"); edit.className = "ghost compact"; edit.textContent = "Edit"; edit.disabled = Boolean(row.deletedAt); edit.addEventListener("click", () => openBtManage("budget-edit", row)); line.appendChild(edit);
          const toggle = document.createElement("button"); toggle.className = row.deletedAt ? "ghost compact" : "danger-soft compact"; toggle.textContent = row.deletedAt ? "Pulihkan" : "Arsipkan"; toggle.addEventListener("click", () => changeBtBudgetStatus(row)); line.appendChild(toggle);
        }
        budget.appendChild(line);
      });
      host.appendChild(budget);
      if (owner) {
        const admins = document.createElement("section"); admins.className = "bt-settings-section";
        const ah = document.createElement("h3"); ah.textContent = "Admin Bertunas"; admins.appendChild(ah);
        if (!(btDetail.admins || []).length) admins.appendChild(btReportEmpty("Belum ada admin tambahan."));
        (btDetail.admins || []).forEach(row => {
          const line = btSimpleRow(row.name || "Admin", row.phone || row.jid, "");
          const remove = document.createElement("button"); remove.className = "danger-soft compact"; remove.textContent = "Hapus"; remove.addEventListener("click", async () => { if (!confirm(`Hapus akses admin ${row.name || row.phone}?`)) return; try { await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/pengelola/${encodeURIComponent(row.jid)}?season=${encodeURIComponent(btSelectedSeason())}`, { method: "DELETE", body: "{}" }); await reloadBertunasForContext(); await renderBtSettings(); } catch (error) { showError(error); } }); line.appendChild(remove); admins.appendChild(line);
        });
        host.appendChild(admins);
      }
      setStatus($("bt-settings-status"), "Pengaturan berhasil dimuat.", "success");
    } catch (error) { setStatus($("bt-settings-status"), error.message || "Pengaturan gagal dimuat.", "error"); }
  }

  async function changeBtBudgetStatus(row) {
    const restore = Boolean(row.deletedAt);
    if (!restore && !confirm(`Arsipkan anggaran ${row.description || row.category}? Catatan transaksi biaya tetap tersimpan.`)) return;
    try {
      const suffix = restore ? "/pulihkan" : "";
      await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/anggaran/${encodeURIComponent(row.id)}${suffix}`, { method: restore ? "POST" : "DELETE", body: JSON.stringify({ seasonId: btSelectedSeason() }) });
      await renderBtSettings();
    } catch (error) { showError(error); }
  }

  function printBtReport() {
    const panel = $("bt-laporan-panel");
    if (!panel || !btReportData) { setStatus($("bt-report-status"), "Muat laporan terlebih dahulu sebelum mencetak.", "error"); return; }
    const popup = window.open("", "_blank");
    if (!popup) { setStatus($("bt-report-status"), "Popup diblokir browser. Izinkan popup untuk mencetak laporan.", "error"); return; }
    const clone = panel.cloneNode(true);
    clone.querySelector(".bt-report-actions")?.remove(); clone.querySelector("#bt-report-status")?.remove();
    const doc = popup.document;
    doc.open();
    doc.write('<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Laporan Usaha Bertunas</title><style>body{font:14px/1.5 Arial,sans-serif;color:#182230;margin:24px}h1{font-size:22px;margin:0 0 4px}h2{font-size:18px}h3{font-size:15px}.muted{color:#667085}.bt-report-section,.bt-report-metric,.bt-report-crop-card{border:1px solid #dfe4ea;border-radius:9px;padding:12px;margin:9px 0;break-inside:avoid}.bt-report-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid #eee}.bt-report-row:last-child{border:0}.bt-report-crop-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.bt-report-crop-stats{display:grid;grid-template-columns:1fr 1fr;gap:6px}.bt-report-crop-stats>div{border:1px solid #eee;padding:7px;border-radius:6px}.bt-report-metric{display:inline-block;width:21%;vertical-align:top}.bt-report-metric b{display:block;font-size:18px}.bt-report-progress-track{height:6px;background:#eee}.bt-report-progress-fill{height:6px;background:#27845b}@media print{body{margin:12mm}.bt-report-section,.bt-report-crop-card,.bt-report-metric{break-inside:avoid}}</style></head><body></body></html>');
    doc.close();
    doc.title = `Laporan ${btReportData.season?.name || "Bertunas"}`;
    const heading = doc.createElement("h1"); heading.textContent = "Laporan Usaha Bertunas";
    const subheading = doc.createElement("p"); subheading.textContent = `${btReportData.land?.name || ""} · ${btReportData.season?.name || ""}`;
    doc.body.append(heading, subheading, clone);
    setTimeout(() => { try { popup.print(); } catch (_) {} }, 350);
  }

  function btReportEmpty(text) {
    const empty = document.createElement("p");
    empty.className = "bt-report-empty";
    empty.textContent = text;
    return empty;
  }

  function renderBtReportDetails(data) {
    const host = $("bt-report-details");
    if (!host) return;
    host.replaceChildren();
    const s = data.summary || {};
    const financial = btReportSection("Rincian keuangan", "Seluruh transaksi dalam musim terpilih");
    [
      ["Modal masuk", rupiah.format(s.capital || 0)],
      ["Biaya usaha", rupiah.format(s.expense || 0), `${number.format(s.expenseCount || 0)} transaksi biaya`],
      ["Pendapatan panen", rupiah.format(s.harvestRevenue || 0)],
      ["Pendapatan lain", rupiah.format(s.otherIncome || 0)],
      ["Total pendapatan", rupiah.format(s.revenue || 0)],
      ["Kas tercatat", rupiah.format(s.cash || 0)],
      ["Modal belum terpakai", rupiah.format(s.unusedCapital || 0)],
      [s.profit >= 0 ? "Laba usaha" : "Rugi usaha", rupiah.format(Math.abs(s.profit || 0)), "Pendapatan dikurangi biaya", s.profit > 0 ? "positive" : s.profit < 0 ? "negative" : ""]
    ].forEach(row => financial.appendChild(btReportRow(...row)));
    host.appendChild(financial);

    const expenses = btReportSection("Rincian biaya", `${(data.expenseBreakdown || []).length} kategori biaya`);
    if (!(data.expenseBreakdown || []).length) expenses.appendChild(btReportEmpty("Belum ada biaya yang tercatat pada musim ini."));
    else (data.expenseBreakdown || []).forEach(item => {
      expenses.appendChild(btReportRow(item.category || "Lainnya", rupiah.format(item.total || 0), `${number.format(item.count || 0)} transaksi · ${number.format(item.percent || 0)}% dari total biaya`));
    });
    host.appendChild(expenses);

    const harvest = data.harvest || {};
    const harvestSection = btReportSection("Panen dan produktivitas", "Akumulasi seluruh tanaman pada musim ini");
    [
      ["Jumlah pencatatan panen", `${number.format(harvest.count || 0)} kali`],
      ["Total berat panen", `${number.format(harvest.weightKg || 0)} kg`],
      ["Nilai penjualan panen", rupiah.format(harvest.revenue || 0)],
      ["Rata-rata harga jual", `${rupiah.format(harvest.averagePrice || 0)}/kg`],
      ["Biaya tercatat per kg", `${rupiah.format(harvest.expensePerKg || 0)}/kg`],
      ["Laba/rugi per kg", `${rupiah.format(Math.abs(harvest.profitPerKg || 0))}/kg`, "Berdasarkan biaya dan pendapatan yang tercatat", (harvest.profitPerKg || 0) > 0 ? "positive" : (harvest.profitPerKg || 0) < 0 ? "negative" : ""]
    ].forEach(row => harvestSection.appendChild(btReportRow(...row)));
    host.appendChild(harvestSection);

    const cropsSection = btReportSection("Kinerja setiap tanaman", `${(data.crops || []).length} tanaman pada musim terpilih`);
    const cropGrid = document.createElement("div");
    cropGrid.className = "bt-report-crop-grid";
    if (!(data.crops || []).length) cropGrid.appendChild(btReportEmpty("Belum ada tanaman pada musim ini."));
    (data.crops || []).forEach(crop => {
      const card = document.createElement("article");
      card.className = "bt-report-crop-card";
      const top = document.createElement("div");
      top.className = "bt-report-crop-top";
      const title = document.createElement("strong");
      title.textContent = crop.name || "Tanaman";
      const status = document.createElement("span");
      status.className = "bt-report-status-pill";
      status.textContent = crop.status || "aktif";
      top.append(title, status);
      const meta = document.createElement("p");
      meta.className = "muted small";
      const planting = crop.plantingDate ? `Tanam ${crop.plantingDate}` : "Tanggal tanam belum diatur";
      const hst = crop.hst === null || crop.hst === undefined ? "" : ` · ${btHstLabel(crop.hst)}`;
      meta.textContent = `${planting}${hst}`;
      const stats = document.createElement("div");
      stats.className = "bt-report-crop-stats";
      [
        ["Biaya", rupiah.format(crop.expense || 0)],
        ["Panen", `${number.format(crop.weightKg || 0)} kg`],
        ["Omzet panen", rupiah.format(crop.revenue || 0)],
        ["Laba/rugi", rupiah.format(Math.abs(crop.profit || 0))]
      ].forEach(([labelText, valueText]) => {
        const item = document.createElement("div");
        const label = document.createElement("span");
        label.textContent = labelText;
        const value = document.createElement("b");
        value.textContent = valueText;
        item.append(label, value);
        stats.appendChild(item);
      });
      const foot = document.createElement("p");
      foot.className = "bt-report-crop-foot";
      foot.textContent = `${number.format(crop.harvestCount || 0)} panen · ${number.format(crop.activityCount || 0)} aktivitas · ${number.format(crop.schedule?.pending || 0)} jadwal aktif · ${number.format(crop.schedule?.done || 0)} selesai`;
      card.append(top, meta, stats, foot);
      cropGrid.appendChild(card);
    });
    cropsSection.appendChild(cropGrid);
    host.appendChild(cropsSection);

    const cultivation = data.cultivation || {};
    const cultureSection = btReportSection("Aktivitas dan jadwal", "Perkembangan pekerjaan budidaya");
    const schedule = cultivation.schedule || {};
    [
      ["Total aktivitas", `${number.format(cultivation.activityCount || 0)} aktivitas`],
      ["Total jadwal", `${number.format(schedule.total || 0)} jadwal`],
      ["Jadwal aktif", `${number.format(schedule.pending || 0)} jadwal`],
      ["Jadwal selesai", `${number.format(schedule.done || 0)} jadwal`],
      ["Jadwal dilewati", `${number.format(schedule.skipped || 0)} jadwal`],
      ["Jadwal terlambat", `${number.format(schedule.overdue || 0)} jadwal`, "Perlu ditindaklanjuti", (schedule.overdue || 0) > 0 ? "negative" : ""]
    ].forEach(row => cultureSection.appendChild(btReportRow(...row)));
    const groups = cultivation.activityBreakdown || [];
    if (groups.length) {
      const groupNote = document.createElement("p");
      groupNote.className = "bt-report-inline-note";
      groupNote.textContent = `Jenis aktivitas: ${groups.map(item => `${item.category} (${item.count})`).join(" · ")}`;
      cultureSection.appendChild(groupNote);
    }
    host.appendChild(cultureSection);

    const budget = data.budget || {};
    const targets = data.targets || {};
    const progress = data.targetProgress || {};
    const targetSection = btReportSection("Anggaran dan target", "Membandingkan rencana dengan realisasi");
    [
      ["Anggaran biaya", budget.planned > 0 ? rupiah.format(budget.planned) : "Belum diatur"],
      ["Realisasi biaya", rupiah.format(budget.actual || 0)],
      ["Sisa anggaran", budget.planned > 0 ? rupiah.format(budget.remaining || 0) : "—"],
      ["Penggunaan anggaran", budget.planned > 0 ? `${number.format(budget.usagePercent || 0)}%` : "—"],
      ["Target panen", targets.harvestKg > 0 ? `${number.format(targets.harvestKg)} kg` : "Belum diatur"],
      ["Target omzet", targets.revenue > 0 ? rupiah.format(targets.revenue) : "Belum diatur"],
      ["Target laba", targets.profit > 0 ? rupiah.format(targets.profit) : "Belum diatur"]
    ].forEach(row => targetSection.appendChild(btReportRow(...row)));
    const actualProgress = progress.percent || {};
    const progressRows = [
      ["Panen", actualProgress.harvestKg],
      ["Omzet", actualProgress.revenue],
      ["Laba", actualProgress.profit],
      ["Biaya", actualProgress.expense]
    ].filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)));
    if (progressRows.length) {
      const progressWrap = document.createElement("div");
      progressWrap.className = "bt-report-progress-list";
      progressRows.forEach(([labelText, value]) => {
        const line = document.createElement("div");
        line.className = "bt-report-progress-item";
        const label = document.createElement("span");
        label.textContent = `${labelText} · ${number.format(value)}%`;
        const track = document.createElement("div");
        track.className = "bt-report-progress-track";
        const fill = document.createElement("div");
        fill.className = "bt-report-progress-fill";
        fill.style.width = `${Math.max(0, Math.min(100, Number(value)))}%`;
        track.appendChild(fill);
        line.append(label, track);
        progressWrap.appendChild(line);
      });
      targetSection.appendChild(progressWrap);
    }
    host.appendChild(targetSection);

    const recentTransactions = data.latestTransactions || [];
    const txSection = btReportSection("Transaksi terbaru", "Maksimal 8 transaksi terakhir pada musim ini");
    if (!recentTransactions.length) txSection.appendChild(btReportEmpty("Belum ada transaksi keuangan."));
    recentTransactions.forEach(row => {
      const isIn = ["capital", "harvest", "income"].includes(row.type);
      const label = row.type === "capital" ? "Modal" : row.type === "harvest" ? `Panen ${number.format(row.weightKg || 0)} kg` : row.type === "income" ? "Pendapatan lain" : (row.category || "Biaya");
      txSection.appendChild(btReportRow(`${row.date || "Tanggal tidak tersedia"} · ${label}`, rupiah.format(row.amount || 0), `${row.cropName || "Umum / Lahan"}${row.description ? ` · ${row.description}` : ""}`, isIn ? "positive" : "negative"));
    });
    host.appendChild(txSection);

    const recentActivities = data.latestActivities || [];
    const activitySection = btReportSection("Aktivitas budidaya terbaru", "Maksimal 8 aktivitas terakhir");
    if (!recentActivities.length) activitySection.appendChild(btReportEmpty("Belum ada aktivitas budidaya."));
    recentActivities.forEach(row => {
      activitySection.appendChild(btReportRow(`${row.date || "Tanggal tidak tersedia"} · ${row.category || "Aktivitas"}`, row.description || "Tanpa keterangan", `${row.cropName || "Umum / Lahan"}${row.note ? ` · ${row.note}` : ""}`));
    });
    host.appendChild(activitySection);
  }

  async function renderBtReport() {
    const host = $("bt-report-summary");
    const detailHost = $("bt-report-details");
    if (!host || !detailHost || !activeBertunas) return;
    host.replaceChildren();
    detailHost.replaceChildren();
    const seasonId = btSelectedSeason();
    const context = $("bt-report-context");
    const status = $("bt-report-status");
    setStatus(status, "Memuat laporan lengkap…");
    if (context) context.textContent = `Laporan lengkap ${btCurrentSeason()?.nama || "musim terpilih"}. Seluruh tanaman, transaksi, biaya, panen, aktivitas, dan jadwal pada musim ini dihitung bersama.`;

    try {
      const query = new URLSearchParams();
      if (seasonId) query.set("season", seasonId);
      const response = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/laporan?${query}`);
      const data = response.laporan || {};
      btReportData = data;
      btReportMessage = response.pesan || "";
      const summary = data.summary || {};
      const profit = Number(summary.profit || 0);
      const metrics = [
        { label: "Total biaya", value: rupiah.format(summary.expense || 0) },
        { label: "Total pendapatan", value: rupiah.format(summary.revenue || 0) },
        { label: profit >= 0 ? "Laba usaha" : "Rugi usaha", value: rupiah.format(Math.abs(profit)), tone: profit > 0 ? "positive" : profit < 0 ? "negative" : "neutral" },
        { label: "Total panen", value: `${number.format(summary.weightKg || 0)} kg` }
      ];
      for (const metric of metrics) {
        const card = document.createElement("div");
        card.className = "bt-report-metric";
        const label = document.createElement("span");
        label.textContent = metric.label;
        const value = document.createElement("b");
        value.className = `bt-report-value${metric.tone ? ` is-${metric.tone}` : ""}`;
        value.textContent = metric.value;
        card.append(label, value);
        host.appendChild(card);
      }
      renderBtReportDetails(data);
      setStatus(status, `Laporan ${data.season?.name || "musim"} berhasil dimuat.`, "success");
    } catch (error) {
      btReportData = null;
      btReportMessage = "";
      setStatus(status, error.message || "Laporan gagal dimuat.", "error");
      throw error;
    }
  }

  async function sendBtReport() {
    const sendButton = $("bt-report-send");
    const status = $("bt-report-status");
    if (!activeBertunas || !btSelectedSeason()) return setStatus(status, "Pilih musim terlebih dahulu.", "error");
    sendButton.disabled = true;
    const original = sendButton.innerHTML;
    sendButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Mengirim…</span>';
    setStatus(status, "Mengirim laporan lengkap ke WhatsApp akun yang sedang login…");
    try {
      const result = await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/laporan/kirim`, {
        method: "POST",
        body: JSON.stringify({ seasonId: btSelectedSeason() })
      });
      setStatus(status, result.message || "Laporan berhasil dikirim ke WhatsApp.", "success");
    } catch (error) {
      setStatus(status, error.message || "Laporan gagal dikirim.", "error");
    } finally {
      sendButton.disabled = false;
      sendButton.innerHTML = original;
    }
  }

  async function copyBtReport() {
    const status = $("bt-report-status");
    try {
      if (!btReportMessage) await renderBtReport();
      if (!btReportMessage) throw new Error("Isi laporan belum tersedia.");
      if (!navigator.clipboard?.writeText) throw new Error("Fitur salin tidak tersedia pada browser ini.");
      await navigator.clipboard.writeText(btReportMessage);
      setStatus(status, "Teks laporan lengkap berhasil disalin.", "success");
    } catch (error) {
      setStatus(status, error.message || "Laporan gagal disalin.", "error");
    }
  }


  const BT_TAB_NAMES = ["transaksi", "aktivitas", "jadwal", "laporan", "tunas", "pengaturan"];

  function setBtTab(name, { render = true } = {}) {
    const tab = BT_TAB_NAMES.includes(String(name)) ? String(name) : "aktivitas";
    activeBtTab = tab;
    const nav = document.querySelector("#bertunas-view .bt-sticky-tabs");
    nav?.querySelectorAll("button[data-bt-tab]").forEach(buttonEl => {
      const active = buttonEl.dataset.btTab === tab;
      buttonEl.type = "button";
      buttonEl.classList.toggle("active", active);
      buttonEl.setAttribute("aria-selected", String(active));
      buttonEl.setAttribute("aria-pressed", String(active));
      buttonEl.tabIndex = active ? 0 : -1;
    });
    for (const panelName of BT_TAB_NAMES) {
      const panel = $("bt-" + panelName + "-panel");
      if (!panel) continue;
      const active = panelName === tab;
      panel.hidden = !active;
      panel.style.display = active ? "" : "none";
      panel.setAttribute("aria-hidden", String(!active));
    }
    if (!render) return;
    if (tab === "laporan") renderBtReport().catch(showError);
    else if (tab === "tunas") renderBtTunas().catch(showError);
    else if (tab === "pengaturan") renderBtSettings().catch(showError);
  }

  // Delegasi event pada nav (capture) agar tab tetap dapat dipakai meski isi
  // kartu/list dirender ulang. Tombol eksplisit type=button tidak memicu submit.
  const btTabsNav = document.querySelector("#bertunas-view .bt-sticky-tabs");
  btTabsNav?.addEventListener("click", event => {
    const target = event.target?.closest?.("button[data-bt-tab]");
    if (!target || !btTabsNav.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    setBtTab(target.dataset.btTab);
  }, true);

  // Bertunas events
  $("bertunas-select").addEventListener("change", () => loadBertunas($("bertunas-select").value).catch(showError));
  $("bt-season").addEventListener("change", () => reloadBertunasForContext({ resetCrop: true }).catch(showError));
  $("bt-refresh").addEventListener("click", () => reloadBertunasForContext().catch(showError));
  $("bt-report-send").addEventListener("click", sendBtReport);
  $("bt-report-copy").addEventListener("click", copyBtReport);
  $("bt-report-print").addEventListener("click", printBtReport);
  $("bt-season-new").addEventListener("click", () => openBtManage("season"));
  $("bt-season-finish").addEventListener("click", finishBtSeason);
  $("bt-season-reopen").addEventListener("click", reopenBtSeason);
  $("bt-crop-new").addEventListener("click", () => openBtManage("crop-create"));
  $("bt-tunas-refresh").addEventListener("click", () => renderBtTunas());
  $("bt-settings-edit").addEventListener("click", () => openBtManage("settings"));
  $("bt-target-edit").addEventListener("click", () => openBtManage("target"));
  $("bt-budget-add").addEventListener("click", () => openBtManage("budget-create"));
  $("bt-admin-add").addEventListener("click", () => openBtManage("admin"));
  $("bt-manage-close").addEventListener("click", () => $("bt-manage-dialog").close());
  $("bt-manage-cancel").addEventListener("click", () => $("bt-manage-dialog").close());
  $("bt-manage-form").addEventListener("submit", submitBtManage);
  $("bt-fab").onclick=()=>$("bt-fab-menu").hidden=!$("bt-fab-menu").hidden;document.querySelectorAll("[data-bt-create]").forEach(b=>b.onclick=()=>{$("bt-fab-menu").hidden=true;openBtCreate(b.dataset.btCreate);});
  // Kontrol set tanggal tanam tidak ada pada markup Admin terbaru.
  // Guard ini mencegah TypeError pada level atas yang sebelumnya menghentikan
  // seluruh IIFE sebelum bootstrapSession() sempat memulihkan sesi Admin.
  const btSetPlantingButton = $("bt-set-planting");
  if (btSetPlantingButton) {
    btSetPlantingButton.onclick = async () => {
      if (btIsAllCrops()) return alert("Pilih satu tanaman terlebih dahulu.");
      const d = prompt("Tanggal tanam (YYYY-MM-DD):", btCurrentCrop()?.plantingDate || todayJakarta());
      if (d) {
        await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/tanam`, {
          method: "POST",
          body: JSON.stringify({ seasonId: btSelectedSeason(), cropId: btCropScope, date: d })
        });
        await reloadBertunasForContext();
      }
    };
  }
  $("bt-close-dialog").addEventListener("click", () => $("bt-dialog").close());
  // Penutupan native melalui formmethod=dialog tetap menjadi jalur utama;
  // listener capture ini menjadi fallback jika browser mengirim event klik tanpa submit.
  document.addEventListener("click", event => {
    const control = event.target?.closest?.("#bt-close-dialog, #bt-manage-close, #bt-manage-cancel");
    if (!control) return;
    const dialog = control.closest("dialog");
    if (!dialog?.open) return;
    event.preventDefault();
    dialog.close();
  }, true);
  $("bt-dialog").addEventListener("close", () => { btFormState = null; });
  $("bt-manage-dialog").addEventListener("close", () => { btManageState = null; });
  document.querySelectorAll(".subtab[data-bt-tab]").forEach(el => el.addEventListener("click", () => {
    document.querySelectorAll(".subtab[data-bt-tab]").forEach(x => x.classList.toggle("active", x === el));
    for(const name of ["transaksi","aktivitas","jadwal","laporan","tunas","pengaturan"])$("bt-"+name+"-panel").hidden=name!==el.dataset.btTab;if(el.dataset.btTab==="laporan")renderBtReport().catch(showError);if(el.dataset.btTab==="tunas")renderBtTunas().catch(showError);if(el.dataset.btTab==="pengaturan")renderBtSettings().catch(showError);
  }));
  $("bt-form").addEventListener("submit", async event => {
    if (event.submitter?.hasAttribute("data-dialog-dismiss")) return;
    event.preventDefault(); if (!btFormState) return; setStatus($("bt-form-status"), "Menyimpan…");
    try {
      if (btFormState.mode === "create") {
        const body = { seasonId: btSelectedSeason() };
        const type = btFormState.type;
        const target = $("bt-field-targetCrop")?.value ?? "";
        document.querySelectorAll("#bt-fields [data-name]").forEach(el => {
          if (el.dataset.name === "targetCrop") return;
          if (el.dataset.name === "weight") {
            const raw = el.value.trim();
            if (!/^\d+(?:[.,]\d+)?$/.test(raw)) throw new Error("Berat tidak valid. Gunakan angka desimal seperti 20,6 kg.");
            body.weight = raw;
          } else {
            body[el.dataset.name] = el.type === "number" ? Number(el.value) : el.value.trim();
          }
        });
        Object.assign(body, btResolveTargetCrop(type, target));
        if (body.allCrops && ["activity", "schedule"].includes(type)) {
          const endpoint = type === "activity" ? "aktivitas" : "jadwal";
          for (const crop of btActiveCrops()) {
            const one = { ...body, cropId: crop.id };
            delete one.allCrops;
            await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/${endpoint}`, { method: "POST", body: JSON.stringify(one) });
          }
          $("bt-dialog").close();
          await reloadBertunasForContext();
          return;
        }
        delete body.allCrops;
        const endpoint = type === "expense" ? "biaya" : type === "harvest" ? "panen" : type === "activity" ? "aktivitas" : "jadwal";
        await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/${endpoint}`, { method: "POST", body: JSON.stringify(body) });
      } else {
        const field = $("bt-field-editField").value;
        const value = $("bt-field-editValue").value;
        const row = btFormState.row;
        const endpoint = btFormState.type === "transaksi" ? "transaksi" : btFormState.type === "aktivitas" ? "aktivitas" : "jadwal";
        await api(`/api/bertunas/${encodeURIComponent(activeBertunas)}/${endpoint}/${encodeURIComponent(row.ref || row.nomor)}`, { method: "PUT", body: JSON.stringify({ ...btRowContextBody(row), changes: { [field]: value } }) });
      }
      $("bt-dialog").close(); await reloadBertunasForContext();
    } catch (error) { setStatus($("bt-form-status"), error.message, "error"); }
  });


  function keepRismaInputVisible(dialogId) {
    const dialog=$(dialogId);
    if(!dialog)return;
    dialog.addEventListener("focusin",event=>{
      const target=event.target;
      if(!target?.matches?.("input,select,textarea"))return;
      setTimeout(()=>{
        try{ target.scrollIntoView({block:"center",behavior:"smooth"}); }catch(_){ }
      },180);
    });
  }
  keepRismaInputVisible("risma-week-dialog");
  keepRismaInputVisible("risma-coupon-add-dialog");
  keepRismaInputVisible("risma-participant-dialog");

  // RISMA events
  document.querySelectorAll("[data-risma-tab]").forEach(el => el.addEventListener("click", () => switchRismaTab(el.dataset.rismaTab)));
  $("risma-refresh").addEventListener("click", () => loadRisma().catch(showError));
  $("risma-period-new").addEventListener("click", () => { $("risma-period-form").reset(); setStatus($("risma-period-status")); $("risma-period-dialog").showModal(); });
  $("risma-period-close").addEventListener("click", async () => { if(!rismaDetail?.activePeriod || !confirm(`Tutup periode Ramadan ${rismaDetail.activePeriod.hijriYear} H? Data tetap tersimpan.`))return; try{ await api(`/api/risma/period/${encodeURIComponent(rismaDetail.activePeriod.id)}/close`,{method:"POST",body:"{}"}); await loadRisma(); }catch(error){showError(error);} });
  $("close-risma-period").addEventListener("click",()=>$("risma-period-dialog").close());
  $("risma-period-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("risma-period-status"),"Membuat periode…");try{await api("/api/risma/period",{method:"POST",body:JSON.stringify({hijriYear:$("risma-period-year").value})});$("risma-period-dialog").close();await loadRisma();}catch(error){setStatus($("risma-period-status"),error.message,"error");}});

  $("close-risma-week").addEventListener("click",()=>$("risma-week-dialog").close());
  $("risma-week-publish-skip").addEventListener("click",()=>{rismaPendingPublishWeek=0;$("risma-week-publish-dialog").close();});
  $("risma-week-publish-send").addEventListener("click",sendRismaWeekUpdateToGroup);
  $("risma-week-new-toggle").addEventListener("click",()=>{rismaWeekNewParticipantMode=!rismaWeekNewParticipantMode;rismaWeekEditIndex=-1;$("risma-week-person-name").value="";syncRismaWeekBuilder();});
  $("risma-week-person-select").addEventListener("change",()=>{$("risma-week-excused").value="0";syncRismaWeekBuilder();});
  $("risma-week-gender").addEventListener("change",syncRismaWeekBuilder);
  $("risma-week-excused").addEventListener("change",()=>syncRismaWeekAttendanceOptions());
  $("risma-week-add-entry").addEventListener("click",addRismaWeekDraft);
  $("risma-week-form").addEventListener("submit",async event=>{
    event.preventDefault();
    const week=$("risma-week-number").value;
    if(!rismaWeekDraft.length){setStatus($("risma-week-status"),"Tambahkan minimal satu peserta sebelum menyimpan.","error");return;}
    setStatus($("risma-week-status"),"Menyimpan poin…");
    try{
      const data=await api(`/api/risma/week/${week}`,{method:"PUT",body:JSON.stringify({entries:rismaWeekPayloadEntries()})});
      const auto=data.autoPublication;
      $("risma-week-dialog").close();
      await loadRisma();
      if(auto?.attempted){
        const message=auto.sent>0
          ? `Minggu ${week} tersimpan. Update otomatis terkirim ke ${auto.sent} grup${auto.failed?`, ${auto.failed} gagal`:""}.`
          : `Minggu ${week} tersimpan, tetapi update otomatis belum terkirim${auto.message?`: ${auto.message}`:"."}`;
        setStatus($("risma-publish-status"),message,auto.sent>0?"success":"error");
        setStatus($("risma-auto-status"),message,auto.sent>0?"success":"error");
      }
      if(data.publicationPrompt) openRismaWeekPublishPrompt(week);
    }catch(error){setStatus($("risma-week-status"),error.message,"error");}
  });

  $("close-risma-participant").addEventListener("click",()=>$("risma-participant-dialog").close());
  $("risma-participant-disqualified").addEventListener("change",()=>{$("risma-participant-dq-reason-wrap").hidden=!$("risma-participant-disqualified").checked;});
  $("risma-participant-form").addEventListener("submit",async event=>{
    event.preventDefault();setStatus($("risma-participant-status"),"Menyimpan…");
    try{
      await api(`/api/risma/participant/${encodeURIComponent($("risma-participant-id").value)}`,{method:"PATCH",body:JSON.stringify({
        name:$("risma-participant-name").value,
        gender:$("risma-participant-gender").value,
        disqualified:rismaDetail?.role==="owner"?$("risma-participant-disqualified").checked:undefined,
        disqualifiedReason:$("risma-participant-dq-reason").value
      })});
      $("risma-participant-dialog").close();await loadRisma();
    }catch(error){setStatus($("risma-participant-status"),error.message,"error");}
  });

  function fillRismaCouponParticipantSelect(){
    const select=$("risma-coupon-add-person-select");if(!select)return;
    const current=rismaCouponEditIndex>=0?rismaCouponDraft[rismaCouponEditIndex]?.id:select.value;
    const used=new Set(rismaCouponDraft.map((row,index)=>index===rismaCouponEditIndex?"":String(row.id||"")).filter(Boolean));
    select.replaceChildren();select.appendChild(new Option("Pilih peserta…",""));
    for(const row of (rismaDetail?.scores||[]).filter(row=>!row.disqualified)){
      if(used.has(String(row.id)))continue;
      select.appendChild(new Option(row.name,String(row.id)));
    }
    if(current&&[...select.options].some(opt=>opt.value===String(current)))select.value=String(current);
  }

  function syncRismaCouponBuilder(){
    const input=$("risma-coupon-add-name"),select=$("risma-coupon-add-person-select"),toggle=$("risma-coupon-add-new-toggle"),label=$("risma-coupon-add-person-label");
    if(!input||!select||!toggle||!label)return;
    if(rismaCouponNewParticipantMode){input.hidden=false;select.hidden=true;toggle.textContent="Pilih peserta lama";label.firstChild.textContent="Nama penerima baru\n            ";}
    else{input.hidden=true;select.hidden=false;toggle.textContent="+ Nama baru";label.firstChild.textContent="Pilih penerima\n            ";fillRismaCouponParticipantSelect();}
    $("risma-coupon-add").disabled=!rismaDetail?.activePeriod;
  }

  function renderRismaCouponDraft(){
    const list=$("risma-coupon-draft-list"),count=$("risma-coupon-draft-count");if(!list||!count)return;
    list.replaceChildren();count.textContent=`${rismaCouponDraft.length} penerima`;
    if(!rismaCouponDraft.length){list.appendChild(emptyBox("Belum ada penerima di daftar input."));return;}
    rismaCouponDraft.forEach((row,index)=>{const card=document.createElement("article");card.className="risma-week-draft-card";const info=document.createElement("div");const title=document.createElement("strong");title.textContent=row.name;const meta=document.createElement("span");meta.textContent=`${row.count} kupon`;info.append(title,meta);const actions=document.createElement("div");actions.className="risma-draft-actions";actions.append(rismaIconButton("Ubah","fa-pen","ghost compact",()=>{rismaCouponEditIndex=index;rismaCouponNewParticipantMode=!row.id;$("risma-coupon-add-name").value=row.name;$("risma-coupon-add-count").value=String(row.count);$("risma-coupon-add-person-select").value=row.id||"";syncRismaCouponBuilder();}),rismaIconButton("Hapus","fa-trash-can","danger-soft compact",()=>{rismaCouponDraft.splice(index,1);rismaCouponEditIndex=-1;renderRismaCouponDraft();syncRismaCouponBuilder();}));card.append(info,actions);list.append(card);});
  }

  function addRismaCouponDraft(){
    const id=rismaCouponNewParticipantMode?"":String($("risma-coupon-add-person-select")?.value||"").trim();
    const name=rismaCouponNewParticipantMode?String($("risma-coupon-add-name")?.value||"").trim():String($("risma-coupon-add-person-select")?.selectedOptions?.[0]?.textContent||"").trim();
    const count=Number($("risma-coupon-add-count")?.value||1);
    if(!name){setStatus($("risma-coupon-add-status"),"Pilih penerima atau masukkan nama baru.","error");return;}
    if(!Number.isInteger(count)||count<1){setStatus($("risma-coupon-add-status"),"Jumlah kupon tidak valid.","error");return;}
    const duplicate=rismaCouponDraft.some((row,index)=>index!==rismaCouponEditIndex&&(id&&String(row.id)===id||(!id&&String(row.name).toLowerCase()===name.toLowerCase())));
    if(duplicate){setStatus($("risma-coupon-add-status"),"Penerima sudah ada di daftar input.","error");return;}
    const row={id,name,count};if(rismaCouponEditIndex>=0)rismaCouponDraft[rismaCouponEditIndex]=row;else rismaCouponDraft.push(row);
    rismaCouponEditIndex=-1;$("risma-coupon-add-name").value="";$("risma-coupon-add-person-select").value="";setStatus($("risma-coupon-add-status"));syncRismaCouponBuilder();renderRismaCouponDraft();
  }

  function openRismaCouponAdd(){
    $("risma-coupon-add-form").reset();rismaCouponDraft=[];rismaCouponEditIndex=-1;rismaCouponNewParticipantMode=false;
    const t=$("risma-coupon-add-type"),manualTypes=["ngaji","jumat","taraweh","tadarus"];
    t.replaceChildren(...(rismaDetail?.couponTypes||[]).filter(x=>x?.enabled!==false&&manualTypes.includes(String(x.type))).map(x=>new Option(x.label||x.type,x.type)));
    if([...t.options].some(o=>o.value===rismaCouponType))t.value=rismaCouponType;else if(t.options.length)t.value=t.options[0].value;
    fillRismaCouponCountSelect($("risma-coupon-add-count"),1);syncRismaCouponBuilder();renderRismaCouponDraft();setStatus($("risma-coupon-add-status"));$("risma-coupon-add-dialog").showModal();
  }

  async function saveRismaCouponDraft(){
    if(!rismaCouponDraft.length){setStatus($("risma-coupon-add-status"),"Tambahkan minimal satu penerima.","error");return;}
    const selectedType=$("risma-coupon-add-type")?.value||rismaCouponType;let allowSimilar=false;
    while(true){
      try{
        setStatus($("risma-coupon-add-status"),"Menyimpan penerima…");
        const text=rismaCouponDraft.map(row=>`${row.name} ${row.count}`).join("\n");
        const data=await api(`/api/risma/coupon/${encodeURIComponent(selectedType)}`,{method:"POST",body:JSON.stringify({text,allowSimilar})});
        if(data.needsConfirmation&&!allowSimilar){const names=(data.similar||[]).map(x=>x.input?.name).filter(Boolean).join(", ");if(!confirm(`Ada nama yang mirip${names?`: ${names}`:""}. Tetap tambahkan semua?`))return;allowSimilar=true;continue;}
        rismaCouponType=selectedType;if($("risma-coupon-type"))$("risma-coupon-type").value=selectedType;$("risma-coupon-add-dialog").close();await loadRisma();return;
      }catch(error){setStatus($("risma-coupon-add-status"),error.message,"error");return;}
    }
  }

  $("risma-coupon-type").addEventListener("change",()=>{rismaCouponType=$("risma-coupon-type").value;renderRismaCoupons();});
  $("risma-coupon-add").addEventListener("click",openRismaCouponAdd);
  $("close-risma-coupon-add").addEventListener("click",()=>$("risma-coupon-add-dialog").close());
  $("risma-coupon-add-form").addEventListener("submit",async event=>{event.preventDefault();await saveRismaCouponDraft();});
  $("risma-coupon-add-entry").addEventListener("click",addRismaCouponDraft);
  $("risma-coupon-add-new-toggle").addEventListener("click",()=>{rismaCouponEditIndex=-1;rismaCouponNewParticipantMode=!rismaCouponNewParticipantMode;syncRismaCouponBuilder();});
  $("risma-coupon-add-type").addEventListener("change",()=>{rismaCouponType=$("risma-coupon-add-type").value;});
  $("close-risma-coupon-edit").addEventListener("click",()=>$("risma-coupon-edit-dialog").close());
  $("risma-coupon-edit-form").addEventListener("submit",async event=>{event.preventDefault();const no=$("risma-coupon-edit-no").value;setStatus($("risma-coupon-edit-status"),"Menyimpan…");try{await api(`/api/risma/coupon/${encodeURIComponent(rismaCouponType)}/${no}`,{method:"PATCH",body:JSON.stringify({name:$("risma-coupon-edit-name").value,count:Number($("risma-coupon-edit-count").value),allowSimilar:true})});$("risma-coupon-edit-dialog").close();await loadRisma();}catch(error){setStatus($("risma-coupon-edit-status"),error.message,"error");}});

  $("risma-publish-rank-preview").addEventListener("click",()=>previewRismaPublication("rank","risma-publish-status"));
  $("risma-publish-rank").addEventListener("click",publishRismaRank);
  $("risma-publish-rank-pdf").addEventListener("click",()=>sendRismaPublicationPdf("rank","risma-publish-status"));
  $("risma-publish-rules-preview").addEventListener("click",()=>previewRismaPublication("rules","risma-publish-rules-status"));
  $("risma-publish-rules-send").addEventListener("click",()=>sendRismaPublication("rules","risma-publish-rules-status","Kirim Pengumuman Program Ramadan ke semua grup yang terinstal RISMA?"));
  $("risma-publish-rules-pdf").addEventListener("click",()=>sendRismaPublicationPdf("rules","risma-publish-rules-status"));
  $("risma-publish-announce-preview").addEventListener("click",()=>previewRismaPublication("announcement","risma-publish-announce-status"));
  $("risma-publish-announce-send").addEventListener("click",()=>sendRismaPublication("announcement","risma-publish-announce-status","Kirim pengumuman ini ke semua grup yang terinstal RISMA?"));
  $("risma-publish-announce-pdf").addEventListener("click",()=>sendRismaPublicationPdf("announcement","risma-publish-announce-status"));

  /* RISMA V1.5.6 — draft + cetak */
  const RISMA_INVITATION_DRAFT_KEY_V156 = "PROxyz.risma.invitationDraft.v2";

  function clearRismaInvitationDraftAfterIssueV159(){
    try{ localStorage.removeItem(RISMA_INVITATION_DRAFT_KEY_V156); }
    catch(error){ console.warn("[RISMA] Draft undangan tidak dapat dihapus:", error?.message || error); }

    const fields=[
      "risma-publish-invite-event",
      "risma-publish-invite-date",
      "risma-publish-invite-time",
      "risma-publish-invite-place",
      "risma-publish-invite-note"
    ];
    fields.forEach(id=>{
      const el=$(id);
      if(!el)return;
      el.value="";
      el.dispatchEvent(new Event("input",{bubbles:true}));
      el.dispatchEvent(new Event("change",{bubbles:true}));
    });
    rismaInvitationLetterNumber="";
    rismaInvitationDraftKey="";
  }

  function saveRismaInvitationDraftV156(){
    const data = rismaPublicationPayload("invitation");
    const values = [
      data.event, data.date, data.time, data.place, data.note
    ];
    if(!values.some(value => String(value || "").trim())){
      setStatus($("risma-publish-invite-status"), "Draft masih kosong. Isi data undangan terlebih dahulu.", "error");
      return;
    }
    try{
      localStorage.setItem(RISMA_INVITATION_DRAFT_KEY_V156, JSON.stringify({
        version: 2,
        savedAt: Date.now(),
        data: {
          event: data.event || "",
          date: data.date || "",
          time: data.time || "",
          place: data.place || "",
          note: data.note || ""
        }
      }));
      setStatus($("risma-publish-invite-status"), "Draft tersimpan di perangkat ini.", "success");
    }catch(error){
      setStatus($("risma-publish-invite-status"), "Gagal menyimpan draft di perangkat.", "error");
    }
  }

  function loadRismaInvitationDraftV156(){
    try{
      const raw = localStorage.getItem(RISMA_INVITATION_DRAFT_KEY_V156);
      if(!raw) return;
      const data = JSON.parse(raw)?.data || {};
      const fields = {
        event: "risma-publish-invite-event",
        date: "risma-publish-invite-date",
        time: "risma-publish-invite-time",
        place: "risma-publish-invite-place",
        note: "risma-publish-invite-note"
      };
      let restored = false;
      for(const [key,id] of Object.entries(fields)){
        const el = $(id);
        if(el && data[key] != null){
          el.value = String(data[key]);
          if(String(data[key]).trim()) restored = true;
        }
      }
      if(restored){
        setStatus($("risma-publish-invite-status"), "Draft terakhir dipulihkan. Belum dicetak.", "success");
      }
    }catch(error){
      console.warn("[RISMA] Draft V1.5.6 tidak dapat dipulihkan:", error?.message || error);
    }
  }

  async function printRismaInvitationV156(){
    const status = $("risma-publish-invite-status");
    const button = $("risma-publish-invite-print");
    if(!button) return;

    const required = [
      ["risma-publish-invite-event","Kegiatan"],
      ["risma-publish-invite-date","Tanggal"],
      ["risma-publish-invite-time","Waktu"],
      ["risma-publish-invite-place","Tempat"]
    ];
    const missing = required.filter(([id])=>!String($(id)?.value || "").trim()).map(([,label])=>label);
    if(missing.length){
      setStatus(status,`Lengkapi: ${missing.join(", ")}.`,"error");
      return;
    }

    if(!confirm("Terbitkan undangan ini sekarang?\n\nPDF akan langsung dikirim ke WhatsApp admin. Tidak ada file yang di-download ke perangkat. Setelah berhasil, undangan masuk Arsip Publikasi dan menu Bagikan muncul.")) return;

    button.disabled=true;
    setStatus(status,"Menerbitkan undangan dan mengirim PDF ke WhatsApp admin…");
    const issueData=rismaPublicationPayload("invitation");

    try{
      const result=await api("/api/risma/publication/pdf-self",{
        method:"POST",
        body:JSON.stringify({kind:"invitation",data:issueData})
      });

      if(result.archive) upsertRismaArchive(result.archive);
      clearRismaInvitationDraftAfterIssueV159();

      const published=$("risma-publish-invite-published");
      if(published){
        published.hidden=false;
        published.textContent="✓ UNDANGAN TERBIT — PDF sudah dikirim ke WhatsApp admin dan arsip telah diperbarui.";
        published.className="status success";
      }

      setStatus(status,result.message || "Undangan berhasil diterbitkan.","success");

      openRismaShareDialog({
        kind:"invitation",
        data:issueData,
        title:result.title || ("Undangan · "+(issueData.event || "RISMA")),
        text:result.text || "",
        letterNumber:result.letterNumber || issueData.letterNumber || "",
        event:result.event || issueData.event || "",
        fileName:result.fileName || ""
      });
    }catch(error){
      setStatus(status,error?.message || "Gagal menerbitkan undangan.","error");
    }finally{
      button.disabled=false;
    }
  }
  async function runRismaInviteDistribution(action){
    const status=$("risma-publish-invite-status");
    try{
      const payload={kind:"invitation",data:rismaPublicationPayload("invitation")};
      if(action==="text-person"){
        const r=await api("/api/risma/publication/preview",{method:"POST",body:JSON.stringify(payload)});
        if(navigator.share){await navigator.share({title:r.title || "Undangan RISMA",text:r.text || ""});}
        else window.open("https://wa.me/?text="+encodeURIComponent(r.text || "" ),"_blank","noopener,noreferrer");
        setStatus(status,"Teks undangan siap dibagikan.","success"); return;
      }
      if(action==="pdf-person"){
        const r=await apiRaw("/api/risma/publication/file",{method:"POST",body:JSON.stringify(payload)});
        if(!r?.ok) throw new Error("PDF undangan gagal dibuat.");
        const blob=await r.blob();
        const file=new File([blob],"undangan-risma.pdf",{type:"application/pdf"});
        if(navigator.share && (!navigator.canShare || navigator.canShare({files:[file]}))){await navigator.share({title:"Undangan RISMA",files:[file]});setStatus(status,"PDF undangan siap dibagikan.","success");return;}
        throw new Error("Perangkat/browser tidak mendukung Share PDF.");
      }
      const endpoint=action==="pdf-group"?"/api/risma/publication/pdf-group":"/api/risma/publication/share-group";
      const result=await api(endpoint,{method:"POST",body:JSON.stringify(payload)});
      setStatus(status,result.message || "Distribusi berhasil.","success");
    }catch(error){if(error?.name!=="AbortError")setStatus(status,error?.message || "Distribusi gagal.","error");}
  }

  function wireRismaInvitationDraftPrintV156(){
    const draft = $("risma-publish-invite-draft");
    const print = $("risma-publish-invite-print");
    if(draft && !draft.dataset.v156Bound){
      draft.dataset.v156Bound = "1";
      draft.addEventListener("click", saveRismaInvitationDraftV156);
    }
    if(print && !print.dataset.v156Bound){
      print.dataset.v156Bound = "1";
      print.addEventListener("click", printRismaInvitationV156);
    }
    loadRismaInvitationDraftV156();
  }

  wireRismaInvitationDraftPrintV156();
  const invitePdfGroup=$("risma-publish-invite-pdf-group");
  const inviteTextGroup=$("risma-publish-invite-text-group");
  const invitePdfPerson=$("risma-publish-invite-pdf-person");
  const inviteTextPerson=$("risma-publish-invite-text-person");
  if(invitePdfGroup) invitePdfGroup.onclick=()=>runRismaInviteDistribution("pdf-group");
  if(inviteTextGroup) inviteTextGroup.onclick=()=>runRismaInviteDistribution("text-group");
  if(invitePdfPerson) invitePdfPerson.onclick=()=>runRismaInviteDistribution("pdf-person");
  if(inviteTextPerson) inviteTextPerson.onclick=()=>runRismaInviteDistribution("text-person");
  $("risma-publish-invite-preview").addEventListener("click",()=>previewRismaPublication("invitation","risma-publish-invite-status"));
  $("risma-share-pdf-group").addEventListener("click",()=>runRismaShare("pdf-group"));
  $("risma-share-text-group").addEventListener("click",()=>runRismaShare("text-group"));
  $("risma-share-pdf-person").addEventListener("click",()=>runRismaShare("pdf-person"));
  $("risma-share-text-person").addEventListener("click",()=>runRismaShare("text-person"));
  $("risma-share-close").addEventListener("click",closeRismaShareDialog);
  $("risma-share-skip").addEventListener("click",closeRismaShareDialog);
  $("risma-publication-copy").addEventListener("click",async()=>{const text=$("risma-publication-preview-text").value.trim(); if(!text){setStatus($("risma-publication-preview-status"),"Belum ada teks untuk disalin.","error"); return;} try{await navigator.clipboard.writeText(text); setStatus($("risma-publication-preview-status"),"Teks publikasi berhasil disalin.","success");}catch(error){setStatus($("risma-publication-preview-status"),"Gagal menyalin teks.","error");}});
  $("risma-publication-clear").addEventListener("click",()=>{showRismaPublicationPreview("Pratinjau publikasi","",""); $("risma-publication-preview-box").hidden=true; setStatus($("risma-publication-preview-status"));});
  $("risma-owner-period-create").addEventListener("click",rismaOwnerCreatePeriod);
  $("risma-manager-password-save")?.addEventListener("click",saveRismaManagerPassword);
  $("risma-owner-period-close").addEventListener("click",rismaOwnerClosePeriod);
  $("risma-simulation-start").addEventListener("click",()=>rismaSimulationAction("start"));
  $("risma-simulation-seed").addEventListener("click",()=>rismaSimulationAction("seed"));
  $("risma-simulation-reset").addEventListener("click",()=>rismaSimulationAction("reset"));
  $("risma-simulation-end").addEventListener("click",()=>rismaSimulationAction("end"));
  $("risma-simulation-group-save")?.addEventListener("click",saveRismaSimulationGroup);
  $("risma-simulation-group-refresh")?.addEventListener("click", () => {
    void loadRismaGroupCatalog();
  });
  $("risma-intake-group-refresh")?.addEventListener("click", () => {
    void loadRismaGroupCatalog();
  });
  $("risma-simulation-group")?.addEventListener("change",()=>{
    const active = Boolean(rismaDetail?.activePeriod?.isSimulation);
    const selected = Boolean($("risma-simulation-group")?.value);
    if ($("risma-simulation-group-save")) $("risma-simulation-group-save").disabled = active || !selected || rismaDetail?.role !== "owner";
    $("risma-simulation-start").disabled = active || !rismaDetail?.simulationGroupId;
  });
  $("risma-dashboard-quests")?.addEventListener("click",event=>{
    const button = event.target.closest("[data-risma-quick-tab]");
    if (button) switchRismaTab(button.dataset.rismaQuickTab);
  });
  ["ngaji","jumat","poin"].forEach(type=>{
    $(`risma-intake-toggle-${type}`)?.addEventListener("click",()=>toggleRismaIntake(type));
    $(`risma-intake-import-${type}`)?.addEventListener("click",()=>importRismaIntake(type));
    $(`risma-intake-group-${type}`)?.addEventListener("change",()=>{
      const toggle = $(`risma-intake-toggle-${type}`);
      if (toggle) toggle.disabled = Boolean(rismaDetail?.activePeriod?.isSimulation) && String($(`risma-intake-group-${type}`)?.value || "") !== String(rismaDetail?.simulationGroupId || "");
    });
  });
  $("risma-print-coupon-type").addEventListener("change",updateRismaCouponPrintSummary);
  $("risma-print-coupon-layout").addEventListener("change",updateRismaCouponPrintSummary);
  $("risma-print-coupon-sheets").addEventListener("input",updateRismaCouponPrintSummary);
  $("risma-print-coupon-pdf").addEventListener("click",printRismaCouponsPdf);
  $("risma-print-tarawih-attendance-week")?.addEventListener("change",updateRismaTarawihAttendancePrintSummary);
  $("risma-print-tarawih-attendance-pdf")?.addEventListener("click",printRismaTarawihAttendancePdf);
  updateRismaTarawihAttendancePrintSummary();
  $("risma-archive-refresh").addEventListener("click",()=>loadRismaArchives().catch(error=>setStatus($("risma-archive-status"),error.message,"error")));
  $("risma-signature-save").addEventListener("click",saveRismaSignatures);
  $("close-risma-period-summary").addEventListener("click",()=>$("risma-period-summary-dialog").close());
  $("risma-log-source-filter").addEventListener("change",()=>{rismaLogSourceFilter=$("risma-log-source-filter").value;renderRismaLogs();});
  $("risma-log-refresh").addEventListener("click",()=>loadRismaLogs().catch(error=>setStatus($("risma-log-status"),error.message,"error")));
  $("risma-team-rebuild").addEventListener("click",async()=>{if(!confirm("Acak ulang tim berdasarkan poin terbaru? Setelah Minggu 2 diinput fitur ini akan terkunci."))return;setStatus($("risma-team-rebuild-status"),"Menyusun ulang tim…");try{const data=await api("/api/risma/teams/rebuild",{method:"POST",body:"{}"});rismaDetail=data.risma;renderRisma();setStatus($("risma-team-rebuild-status"),"Tim berhasil diacak ulang.","success");}catch(error){setStatus($("risma-team-rebuild-status"),error.message,"error");}});
  $("risma-settings-form").addEventListener("submit",saveRismaSettings);
  $("risma-setting-rank")?.addEventListener("change",renderRismaPrizeFields);
  $("risma-setting-team")?.addEventListener("change",renderRismaPrizeFields);
  function rismaFabResetMenu(){
    const menu=$("risma-fab-menu"); if(!menu) return;
    menu.innerHTML=`
      <button type="button" data-risma-fab-action="coupon"><i class="fa-solid fa-ticket"></i><span>Input Kupon</span></button>
      <button type="button" data-risma-fab-action="point"><i class="fa-solid fa-star"></i><span>Input Poin</span></button>
      <button type="button" data-risma-fab-action="tadarus"><i class="fa-solid fa-book-quran"></i><span>Presensi Tadarus</span></button>`;
    menu.querySelectorAll("[data-risma-fab-action]").forEach(btn=>btn.addEventListener("click",()=>openRismaFabChoice(btn.dataset.rismaFabAction)));
  }

  function openRismaFabChoice(mode){
    const menu=$("risma-fab-menu"); if(!menu) return;
    if(mode==="coupon"){
      const types=["ngaji","jumat","taraweh","tadarus"].filter(type=>(rismaDetail?.couponTypes||[]).some(row=>row.type===type && row.enabled!==false));
      menu.innerHTML=`<div class="risma-fab-title">Pilih jenis kupon</div>${types.map(type=>{const labels={ngaji:"Kupon Ngaji",jumat:"Kupon Jumat",taraweh:"Kupon Tarawih",tadarus:"Kupon Tadarus (manual)"};return `<button type="button" data-risma-coupon-choice="${type}"><i class="fa-solid fa-ticket"></i><span>${labels[type]}</span></button>`;}).join("")}<button type="button" class="risma-fab-back" data-risma-fab-back><i class="fa-solid fa-arrow-left"></i><span>Kembali</span></button>`;
      menu.querySelectorAll("[data-risma-coupon-choice]").forEach(btn=>btn.addEventListener("click",()=>{rismaCouponType=btn.dataset.rismaCouponChoice;if($("risma-coupon-type"))$("risma-coupon-type").value=rismaCouponType;$("risma-coupon-add").click();}));
      menu.querySelector("[data-risma-fab-back]")?.addEventListener("click",rismaFabResetMenu);
      return;
    }
    if(mode==="point"){
      const weeks=Array.isArray(rismaDetail?.weeks)?rismaDetail.weeks:[];
      const latest=weeks.reduce((m,row)=>Math.max(m,Number(row.week)||0),0);
      const owner=rismaDetail?.role==="owner";
      menu.innerHTML=`<div class="risma-fab-title">Pilih minggu berikutnya</div>${[1,2,3,4].map(week=>{const data=weeks.find(row=>Number(row.week)===week);const future=!data&&week>latest+1;const locked=Boolean(data)&&latest>week&&!owner;const already=Boolean(data);const disabled=!rismaDetail?.activePeriod||future||locked||already;const label=already?`Minggu ${week} · sudah diinput`:future?`Minggu ${week} · tunggu minggu ${week-1}`:locked?`Minggu ${week} · terkunci`:`Minggu ${week} · input`;return `<button type="button" ${disabled?"disabled":""} data-risma-week-choice="${week}"><i class="fa-solid ${disabled?"fa-lock":"fa-plus"}"></i><span>${label}</span></button>`;}).join("")}<button type="button" class="risma-fab-back" data-risma-fab-back><i class="fa-solid fa-arrow-left"></i><span>Kembali</span></button>`;
      menu.querySelectorAll("[data-risma-week-choice]").forEach(btn=>btn.addEventListener("click",()=>{switchRismaTab("poin");openRismaWeek(Number(btn.dataset.rismaWeekChoice));$("risma-fab-menu").hidden=true;$("risma-fab").setAttribute("aria-expanded","false");}));
      menu.querySelector("[data-risma-fab-back]")?.addEventListener("click",rismaFabResetMenu);
      return;
    }
    menu.hidden=true;$("risma-fab").setAttribute("aria-expanded","false");
    if(mode==="tadarus") openRismaTadarusAttendance();
  }

  $("risma-poin-next")?.addEventListener("click",()=>{
    const weeks=Array.isArray(rismaDetail?.weeks)?rismaDetail.weeks:[];
    const latest=weeks.reduce((m,row)=>Math.max(m,Number(row.week)||0),0);
    const next=latest+1;
    if(!rismaDetail?.activePeriod){alert("Belum ada periode RISMA aktif.");return;}
    if(next>4){alert("Semua minggu RISMA Game sudah diinput.");return;}
    switchRismaTab("poin"); openRismaWeek(next);
  });

  $("risma-tadarus-attendance-form")?.addEventListener("submit",saveRismaTadarusAttendance);
  $("risma-tadarus-add-entry")?.addEventListener("click",addRismaTadarusDraft);
  $("risma-tadarus-new-toggle")?.addEventListener("click",()=>{rismaTadarusEditIndex=-1;rismaTadarusNewParticipantMode=!rismaTadarusNewParticipantMode;syncRismaTadarusBuilder();});
  $("risma-tadarus-close")?.addEventListener("click",()=>$("risma-tadarus-attendance-dialog").close());
  $("risma-tadarus-fab-attendance")?.addEventListener("click",()=>openRismaTadarusAttendance());
  $("risma-tadarus-open-attendance")?.addEventListener("click",()=>openRismaTadarusAttendance());
  $("risma-tadarus-khatam")?.addEventListener("change",()=>{ syncRismaKhatamControl(); saveRismaTadarusKhatam(); });
  $("risma-tadarus-khatam")?.closest(".risma-khatam-check")?.addEventListener("click",event=>{
    const input=$("risma-tadarus-khatam");
    if(!input || input.disabled || event.target===input) return;
    event.preventDefault();
    input.click();
  });
  rismaFabResetMenu();
  $("risma-fab")?.addEventListener("click",()=>{const menu=$("risma-fab-menu");if(menu.hidden){rismaFabResetMenu();}menu.hidden=!menu.hidden;$("risma-fab").setAttribute("aria-expanded",String(!menu.hidden));});
  $("risma-template-type").addEventListener("change",syncRismaTemplateForm);
  $("risma-template-form").addEventListener("submit",saveRismaTemplate);
  $("risma-template-reset").addEventListener("click",resetRismaTemplate);
  $("risma-manager-add").addEventListener("click",openRismaManager);
  $("close-risma-manager").addEventListener("click",()=>$("risma-manager-dialog").close());
  $("risma-manager-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("risma-manager-status"),"Menambahkan Admin…");try{await api("/api/risma/admin",{method:"POST",body:JSON.stringify({phone:$("risma-manager-phone").value,name:$("risma-manager-name").value})});$("risma-manager-dialog").close();await loadRisma();}catch(error){setStatus($("risma-manager-status"),error.message,"error");}});


  // Ternak events
  document.querySelectorAll("[data-ternak-tab]").forEach(el=>el.addEventListener("click",()=>switchTernakTab(el.dataset.ternakTab)));
  $("ternak-select").addEventListener("change",()=>loadTernak($("ternak-select").value).catch(showError));
  $("ternak-refresh").addEventListener("click",()=>loadTernak(activeTernak).catch(showError));
  $("ternak-search").addEventListener("input",()=>{ternakSearch=$("ternak-search").value.trim();renderTernakItems();});
  $("ternak-kind-create").addEventListener("click",openTernakKind); $("close-ternak-kind").addEventListener("click",()=>$("ternak-kind-dialog").close());
  $("ternak-kind-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("ternak-kind-status"),"Menambahkan jenis…");try{const data=await api("/api/ternak/jenis",{method:"POST",body:JSON.stringify({label:$("ternak-kind-name").value,usahaPrefix:$("ternak-kind-prefix").value,mode:$("ternak-kind-mode").value})});ternakJenis=data.daftar||ternakJenis;$("ternak-kind-dialog").close();await loadTernakIndex(false);}catch(error){setStatus($("ternak-kind-status"),error.message,"error");}});
  $("ternak-create").addEventListener("click",openTernakCreate); $("ternak-empty-create")?.addEventListener("click",openTernakCreate); $("close-ternak-create").addEventListener("click",()=>$("ternak-create-dialog").close());
  $("ternak-create-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("ternak-create-status"),"Membuat usaha…");try{const data=await api("/api/ternak",{method:"POST",body:JSON.stringify({jenis:$("ternak-create-kind").value,nama:$("ternak-create-name").value})});$("ternak-create-dialog").close();activeTernak=data.ternak.id;const meData=await api("/api/me");me=meData.user;await loadTernakIndex(true);}catch(error){setStatus($("ternak-create-status"),error.message,"error");}});
  $("ternak-add-item").addEventListener("click",openTernakItem); $("close-ternak-item").addEventListener("click",()=>$("ternak-item-dialog").close()); $("ternak-item-sex").addEventListener("change",syncTernakItemFunctions);
  $("ternak-item-form").addEventListener("submit",async event=>{event.preventDefault();const d=ternakDetail;const body=d.mode==="individu"?{nama:$("ternak-item-name").value||"-",kelamin:$("ternak-item-sex").value,fungsi:$("ternak-item-function").value,asal:$("ternak-item-origin").value,tanggalMasuk:$("ternak-item-date").value,hargaBeli:parseNominalText($("ternak-item-cost").value)}:{nama:$("ternak-batch-name").value,fungsi:$("ternak-batch-function").value,jumlahAwal:Number($("ternak-batch-count").value),asal:$("ternak-item-origin").value,tanggalMasuk:$("ternak-item-date").value,modalAwal:parseNominalText($("ternak-item-cost").value)};setStatus($("ternak-item-status"),"Menyimpan populasi…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/item`,{method:"POST",body:JSON.stringify(body)});$("ternak-item-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-item-status"),error.message,"error");}});
  $("close-ternak-edit").addEventListener("click",()=>$("ternak-edit-dialog").close()); $("ternak-edit-sex").addEventListener("change",syncTernakEditFunctions);
  $("ternak-edit-form").addEventListener("submit",async event=>{event.preventDefault();const item=(ternakDetail?.items||[]).find(x=>String(x.kode)===String($("ternak-edit-code").value));if(!item)return;const individual=item.tipe==="individu";const body=individual?{nama:$("ternak-edit-name").value||"-",kelamin:$("ternak-edit-sex").value,fungsi:$("ternak-edit-function").value,asal:$("ternak-edit-origin").value,tanggalMasuk:$("ternak-edit-date").value,hargaBeli:parseNominalText($("ternak-edit-cost").value)}:{nama:$("ternak-edit-batch-name").value,fungsi:$("ternak-edit-batch-function").value,asal:$("ternak-edit-origin").value,tanggalMasuk:$("ternak-edit-date").value,modalAwal:parseNominalText($("ternak-edit-cost").value)};setStatus($("ternak-edit-status"),"Menyimpan perubahan…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/item/${encodeURIComponent(item.kode)}`,{method:"PATCH",body:JSON.stringify(body)});$("ternak-edit-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-edit-status"),error.message,"error");}});
  $("ternak-add-feed").addEventListener("click",()=>openTernakActivity("feed")); $("ternak-add-health").addEventListener("click",()=>openTernakActivity("health")); $("close-ternak-activity").addEventListener("click",()=>$("ternak-activity-dialog").close());
  $("ternak-activity-form").addEventListener("submit",async event=>{event.preventDefault();const type=$("ternak-activity-type").value;const body=type==="feed"?{target:$("ternak-activity-target").value,namaPakan:$("ternak-feed-name").value,quantity:$("ternak-feed-quantity").value||"-",biaya:parseNominalText($("ternak-activity-cost").value),tanggal:$("ternak-activity-date").value}:{target:$("ternak-activity-target").value,kategori:$("ternak-health-category").value,keterangan:$("ternak-health-description").value,biaya:parseNominalText($("ternak-activity-cost").value),tanggal:$("ternak-activity-date").value};setStatus($("ternak-activity-status"),"Menyimpan aktivitas…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/${type==="feed"?"feed":"health"}`,{method:"POST",body:JSON.stringify(body)});$("ternak-activity-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-activity-status"),error.message,"error");}});
  $("ternak-add-finance").addEventListener("click",openTernakFinance); $("close-ternak-finance").addEventListener("click",()=>$("ternak-finance-dialog").close()); $("ternak-finance-direction").addEventListener("change",syncTernakFinanceCategories); $("ternak-finance-category").addEventListener("change",()=>$("ternak-finance-custom-wrap").hidden=$("ternak-finance-category").value!=="Lainnya");
  $("ternak-finance-form").addEventListener("submit",async event=>{event.preventDefault();const body={direction:$("ternak-finance-direction").value,category:$("ternak-finance-category").value,rawCategory:$("ternak-finance-custom").value,description:$("ternak-finance-description").value,amount:parseNominalText($("ternak-finance-amount").value),tanggal:$("ternak-finance-date").value};setStatus($("ternak-finance-status"),"Menyimpan transaksi…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/finance`,{method:"POST",body:JSON.stringify(body)});$("ternak-finance-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-finance-status"),error.message,"error");}});
  $("close-ternak-sale").addEventListener("click",()=>$("ternak-sale-dialog").close()); $("ternak-sale-form").addEventListener("submit",async event=>{event.preventDefault();const code=$("ternak-sale-code").value;setStatus($("ternak-sale-status"),"Menyimpan penjualan…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/item/${encodeURIComponent(code)}/sale`,{method:"POST",body:JSON.stringify({jumlah:Number($("ternak-sale-count").value||1),totalHarga:parseNominalText($("ternak-sale-price").value),tanggal:$("ternak-sale-date").value})});$("ternak-sale-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-sale-status"),error.message,"error");}});
  $("close-ternak-status").addEventListener("click",()=>$("ternak-status-dialog").close()); $("ternak-status-form").addEventListener("submit",async event=>{event.preventDefault();const code=$("ternak-status-code").value;setStatus($("ternak-status-status"),"Menyimpan status…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/item/${encodeURIComponent(code)}/status`,{method:"POST",body:JSON.stringify({status:$("ternak-status-value").value,jumlah:Number($("ternak-status-count").value||1)})});$("ternak-status-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-status-status"),error.message,"error");}});
  $("ternak-repro-add").addEventListener("click",openTernakReproduction); $("close-ternak-repro").addEventListener("click",()=>$("ternak-repro-dialog").close()); $("ternak-repro-action").addEventListener("change",syncTernakReproFields);
  $("ternak-repro-form").addEventListener("submit",async event=>{event.preventDefault();const action=$("ternak-repro-action").value;const body={action,target:$("ternak-repro-target").value,male:$("ternak-repro-male").value,jantan:Number($("ternak-repro-male-count").value||0),betina:Number($("ternak-repro-female-count").value||0),jumlahTelur:$("ternak-repro-eggs").value?Number($("ternak-repro-eggs").value):null,jumlahMenetas:Number($("ternak-repro-hatched").value||0),jumlahBenih:Number($("ternak-repro-seeds").value||0),nama:$("ternak-repro-child-name").value,tanggal:$("ternak-repro-date").value};setStatus($("ternak-repro-status"),"Menyimpan reproduksi…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/reproduction`,{method:"POST",body:JSON.stringify(body)});$("ternak-repro-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-repro-status"),error.message,"error");}});
  $("ternak-manager-add").addEventListener("click",openTernakManager); $("close-ternak-manager").addEventListener("click",()=>$("ternak-manager-dialog").close()); $("ternak-manager-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("ternak-manager-status"),"Menambahkan Admin…");try{await api(`/api/ternak/${encodeURIComponent(activeTernak)}/admin`,{method:"POST",body:JSON.stringify({phone:$("ternak-manager-phone").value,name:$("ternak-manager-name").value})});$("ternak-manager-dialog").close();await loadTernak(activeTernak);}catch(error){setStatus($("ternak-manager-status"),error.message,"error");}});

  // Gallery manager dialogs
  $("close-gallery-admin").addEventListener("click",()=>$("gallery-admin-dialog").close());
  $("gallery-admin-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("gallery-admin-status"),"Menambahkan Admin…");try{await api(`/api/galeri/${encodeURIComponent(activeGallery)}/admin`,{method:"POST",body:JSON.stringify({phone:$("gallery-admin-phone").value,name:$("gallery-admin-name").value})});$("gallery-admin-dialog").close();await loadGalleryAdmins();}catch(error){setStatus($("gallery-admin-status"),error.message,"error");}});
  $("close-gallery-manager-name").addEventListener("click",()=>$("gallery-manager-name-dialog").close());
  $("gallery-manager-name-form").addEventListener("submit",async event=>{event.preventDefault();setStatus($("gallery-manager-name-status"),"Menyimpan nama…");try{await api(`/api/galeri/${encodeURIComponent(activeGallery)}/admin/${encodeURIComponent($("gallery-manager-name-ref").value)}/name`,{method:"PATCH",body:JSON.stringify({name:$("gallery-manager-name-input").value})});$("gallery-manager-name-dialog").close();await loadGalleryAdmins();}catch(error){setStatus($("gallery-manager-name-status"),error.message,"error");}});

  // Galeri events
  document.querySelectorAll("[data-gallery-tab]").forEach(el => el.addEventListener("click", () => switchGalleryTab(el.dataset.galleryTab)));
  $("gallery-video-form").addEventListener("submit", submitGalleryVideo);
  $("gallery-video-refresh").addEventListener("click", () => loadGalleryVideoJobs().catch(showError));
  $("gallery-video-close-review").addEventListener("click", closeGalleryVideoReview);
  $("gallery-video-select-all").addEventListener("click", () => { if (!activeGalleryVideoJob) return; galleryVideoSelected = new Set((activeGalleryVideoJob.candidates || []).map(row => row.id)); updateGalleryVideoSelection(); });
  $("gallery-video-clear-all").addEventListener("click", () => { galleryVideoSelected.clear(); updateGalleryVideoSelection(); });
  $("gallery-video-publish").addEventListener("click", publishGalleryVideoSelection);
  $("gallery-select").addEventListener("change", () => loadGallery($("gallery-select").value).catch(showError)); $("refresh-gallery").addEventListener("click", () => loadGallery(activeGallery).catch(showError));
  $("rename-gallery").addEventListener("click", async () => { const next = prompt("Nama Galeri baru:", galleryDetail?.nama || ""); if (next === null || !next.trim()) return; try { await api(`/api/galeri/${encodeURIComponent(activeGallery)}`, { method: "PUT", body: JSON.stringify({ nama: next.trim() }) }); const meData = await api("/api/me"); me = meData.user; fillSelect($("gallery-select"), me.galeri || [], row => `${row.nama} · ${row.role}`);
    fillSelect($("ternak-select"), me.ternak || [], row => `${row.nama} · ${row.jenis || "Ternak"} · ${row.role}`); await loadGallery(activeGallery); } catch (error) { showError(error); } });
  $("gallery-access").addEventListener("click", openGalleryAccessDialog);
  $("gallery-access-visibility").addEventListener("change", syncGalleryAccessOptions);
  $("close-gallery-access").addEventListener("click", () => $("gallery-access-dialog").close());
  $("gallery-access-form").addEventListener("submit", async event => {
    event.preventDefault();
    const visibility = $("gallery-access-visibility").value;
    const password = $("gallery-access-password").value;
    setStatus($("gallery-access-status"), "Menyimpan aturan akses…");
    try {
      const data = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/access`, { method: "PATCH", body: JSON.stringify({ visibility, password, sessionHours: Number($("gallery-access-hours").value || 12) }) });
      galleryDetail = data.galeri;
      $("gallery-access-dialog").close();
      await loadGallery(activeGallery);
    } catch (error) { setStatus($("gallery-access-status"), error.message, "error"); }
  });
  $("add-gallery-admin").addEventListener("click", openGalleryAdminDialog);
  $("gallery-upload-open").addEventListener("click", openGalleryPhotoUpload);
  $("close-gallery-upload").addEventListener("click", () => $("gallery-upload-dialog").close());
  $("gallery-upload-form").addEventListener("submit", submitGalleryPhotoUpload);
  $("gallery-load-more").addEventListener("click", () => loadGalleryPhotos(false).catch(showError)); let gallerySearchTimer; $("gallery-search").addEventListener("input", () => { clearTimeout(gallerySearchTimer); gallerySearchTimer = setTimeout(() => loadGalleryPhotos(true).catch(showError), 300); });
  $("gallery-bulk-toggle").addEventListener("click", () => setGalleryBulkMode(!galleryBulkMode, { clear: true }));
  $("gallery-bulk-select-loaded").addEventListener("click", () => { for (const photo of galleryPhotos) galleryBulkSelected.add(Number(photo.nomor)); renderGalleryPhotos(); });
  $("gallery-bulk-clear").addEventListener("click", () => { galleryBulkSelected.clear(); renderGalleryPhotos(); });
  $("gallery-bulk-edit").addEventListener("click", openGalleryBulkEdit);
  $("close-gallery-bulk").addEventListener("click", () => $("gallery-bulk-dialog").close());
  $("gallery-bulk-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!galleryBulkSelected.size) return setStatus($("gallery-bulk-status"), "Pilih minimal satu foto.", "error");
    const title = $("gallery-bulk-caption").value.trim();
    const date = $("gallery-bulk-date").value;
    setStatus($("gallery-bulk-status"), `Menyimpan ${galleryBulkSelected.size} foto…`);
    try {
      const result = await api(`/api/galeri/${encodeURIComponent(activeGallery)}/foto/bulk`, {
        method: "PUT",
        body: JSON.stringify({ nomor: [...galleryBulkSelected], keterangan: title, tanggal: date })
      });
      setStatus($("gallery-bulk-status"), `${result.jumlah || galleryBulkSelected.size} foto berhasil dikelompokkan.`, "success");
      $("gallery-bulk-dialog").close();
      galleryBulkMode = false;
      galleryBulkSelected.clear();
      await loadGallery(activeGallery);
    } catch (error) {
      setStatus($("gallery-bulk-status"), error.message, "error");
    }
  });
  $("close-gallery-edit").addEventListener("click", () => $("gallery-edit-dialog").close());
  $("gallery-edit-form").addEventListener("submit", async event => {
    event.preventDefault();
    const nomor = $("gallery-edit-number").value;
    setStatus($("gallery-edit-status"), "Menyimpan…");
    try {
      await api(`/api/galeri/${encodeURIComponent(activeGallery)}/foto/${encodeURIComponent(nomor)}`, {
        method: "PUT",
        body: JSON.stringify({
          keterangan: $("gallery-edit-caption").value.trim(),
          tanggal: $("gallery-edit-date").value
        })
      });
      $("gallery-edit-dialog").close();
      await loadGalleryPhotos(true);
    } catch (error) {
      setStatus($("gallery-edit-status"), error.message, "error");
    }
  });

  (async () => {
    try {
      setAdminSplashStatus("Menyiapkan layanan PROxyz...");
      const usedWhatsAppLink = await consumeWhatsAppLoginLink();
      if (!usedWhatsAppLink && !restoreWhatsAppLoginLink()) restoreOtpChallenge();
      await bootstrapSession();
    } catch (error) {
      console.error("[Admin Web] Inisialisasi awal gagal:", error);
      sessionRecoveryMode = true;
      setAdminAuthMode("reconnecting");
      setStatus($("auth-status"), "PROxyz belum dapat menyelesaikan pemeriksaan awal. Coba sambungkan ulang; sesi tersimpan tidak dihapus.", "error");
    } finally {
      await finishAdminSplash();
    }
  })();
  setTimeout(checkAdminBuild, 1500);
  window.addEventListener("pageshow", event => { if (event.persisted) checkAdminBuild(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkAdminBuild(); });


  /* BEGIN ADMIN ACCOUNT NAVBAR V1.0.8 */
  function closeAdminAccountMenu() {
    const menu = $("admin-account-menu");
    const toggle = $("admin-account-toggle");
    if (!menu || !toggle) return;
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }

  function toggleAdminAccountMenu() {
    const menu = $("admin-account-menu");
    const toggle = $("admin-account-toggle");
    if (!menu || !toggle) return;
    const open = menu.hidden;
    if (open) closeProxyzAppSwitcher();
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  const adminAccountToggle = $("admin-account-toggle");
  if (adminAccountToggle) {
    adminAccountToggle.addEventListener("click", event => {
      event.stopPropagation();
      toggleAdminAccountMenu();
    });
  }

  document.addEventListener("click", event => {
    const menu = $("admin-account-menu");
    if (!menu || menu.hidden) return;
    if (menu.contains(event.target) || adminAccountToggle?.contains(event.target)) return;
    closeAdminAccountMenu();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeAdminAccountMenu();
  });

  $("admin-settings-open")?.addEventListener("click", closeAdminAccountMenu);
  $("logout")?.addEventListener("click", closeAdminAccountMenu);
  /* END ADMIN ACCOUNT NAVBAR V1.0.8 */

  /* BEGIN PROxyz NAVBAR JS V092 */
  function syncProxyzAppSwitcherLabel() {
    const label = $("app-active-label");
    if (!label) return;
    const active = document.querySelector("#app-switcher-menu .app-tab.active") || document.querySelector("#app-switcher-menu .app-tab:not([hidden])");
    const text = active?.querySelector(".app-tab-label")?.textContent?.trim() || active?.getAttribute("title") || "Aplikasi";
    label.textContent = text;
  }

  function closeProxyzAppSwitcher() {
    const dock = $("app-tabs");
    const bar = $("app-switcher-bar");
    const toggle = $("app-tabs-toggle");
    if (!dock) return;
    dock.classList.remove("is-expanded");
    bar?.setAttribute("aria-expanded", "false");
    toggle?.setAttribute("aria-expanded", "false");
  }

  function toggleProxyzAppSwitcher() {
    const dock = $("app-tabs");
    const bar = $("app-switcher-bar");
    const toggle = $("app-tabs-toggle");
    if (!dock) return;
    const open = !dock.classList.contains("is-expanded");
    dock.classList.toggle("is-expanded", open);
    bar?.setAttribute("aria-expanded", String(open));
    toggle?.setAttribute("aria-expanded", String(open));
    syncProxyzAppSwitcherLabel();
  }

  const proxyzSwitcherBar = $("app-switcher-bar");
  if (proxyzSwitcherBar) {
    proxyzSwitcherBar.addEventListener("click", event => {
      if (event.target.closest("#app-tabs-toggle") || event.target.closest("#admin-account-toggle")) return;
      closeAdminAccountMenu();
      toggleProxyzAppSwitcher();
    });
    proxyzSwitcherBar.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      toggleProxyzAppSwitcher();
    });
  }

  document.addEventListener("click", event => {
    const dock = $("app-tabs");
    if (dock?.classList.contains("is-expanded") && !dock.contains(event.target)) closeProxyzAppSwitcher();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeProxyzAppSwitcher();
  });

  const proxyzAppMenu = $("app-switcher-menu");
  if (proxyzAppMenu) {
    proxyzAppMenu.addEventListener("click", event => {
      if (!event.target.closest(".app-tab")) return;
      queueMicrotask(() => {
        syncProxyzAppSwitcherLabel();
        closeProxyzAppSwitcher();
      });
    });
    const observer = new MutationObserver(syncProxyzAppSwitcherLabel);
    observer.observe(proxyzAppMenu, { subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  }
  syncProxyzAppSwitcherLabel();
  /* END PROxyz NAVBAR JS V092 */

  /* BEGIN GLOBAL MODULE MANAGER V134 */
  let globalModuleRows = [];
  let globalModuleGroups = [];

  function globalModuleById(id){ return globalModuleRows.find(row => row.id === id) || null; }
  function globalInstance(moduleId, instanceId){ return globalModuleById(moduleId)?.instances?.find(row => row.id === instanceId) || null; }
  function optionEl(value, text){ const opt=document.createElement("option"); opt.value=value; opt.textContent=text; return opt; }

  async function loadGlobalModuleManager({ preserve = true } = {}) {
    const prevModule = preserve ? $("admin-module-group-module")?.value : "";
    const prevCrud = preserve ? $("admin-module-crud-module")?.value : "";
    const data = await api("/api/admin/module-manager");
    globalModuleRows = Array.isArray(data.modules) ? data.modules : [];
    globalModuleGroups = Array.isArray(data.groups) ? data.groups : [];
    renderGlobalModuleSelectors(prevModule, prevCrud);
    renderGlobalGroupManager();
    renderGlobalCrudList();
    ensurePerAppGroupButtons();
  }

  function renderGlobalModuleSelectors(prevModule = "", prevCrud = "") {
    const groupSel = $("admin-module-group-module");
    const crudSel = $("admin-module-crud-module");
    if (!groupSel || !crudSel) return;
    groupSel.replaceChildren(); crudSel.replaceChildren();
    for (const row of globalModuleRows) {
      groupSel.appendChild(optionEl(row.id, row.label));
      crudSel.appendChild(optionEl(row.id, row.label));
    }
    if ([...groupSel.options].some(x=>x.value===prevModule)) groupSel.value=prevModule;
    if ([...crudSel.options].some(x=>x.value===prevCrud)) crudSel.value=prevCrud;
    renderGlobalInstanceOptions();
  }


  function diagnosticsIcon(status){
    if(status==="ok") return "fa-circle-check";
    if(status==="error") return "fa-circle-xmark";
    return "fa-triangle-exclamation";
  }

  function renderAdminDiagnostics(payload){
    const data=payload?.diagnostics||payload||{};
    const checks=Array.isArray(data.checks)?data.checks:[];
    const grid=$("admin-diagnostics-grid"); if(!grid)return;
    grid.replaceChildren();
    for(const item of checks){
      const card=document.createElement("article"); card.className=`admin-diagnostic-card ${item.status||"warn"}`;
      const icon=document.createElement("i"); icon.className=`fa-solid ${diagnosticsIcon(item.status)}`;
      const copy=document.createElement("div"); const title=document.createElement("strong"); title.textContent=item.label||item.id||"Komponen"; const detail=document.createElement("span"); detail.textContent=item.detail||"-"; copy.append(title,detail); card.append(icon,copy); grid.appendChild(card);
    }
    const summary=$("admin-diagnostics-summary"); if(summary){
      const status=data.status||"warn"; summary.className=`admin-diagnostics-summary ${status}`;
      summary.innerHTML=`<i class="fa-solid ${diagnosticsIcon(status)}"></i><span>${status==="ok"?"Semua komponen utama sehat":status==="error"?`${Number(data.errors||0)} masalah perlu diperbaiki`:`${Number(data.warnings||0)} peringatan, tidak ada error fatal`}</span>`;
    }
    setStatus($("admin-diagnostics-status"),`Diperiksa ${new Date(Number(data.checkedAt||Date.now())).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"})} · Media ${data.mediaPipeline||"-"}`, data.status==="error"?"error":"success");
  }

  async function loadAdminDiagnostics(){
    setStatus($("admin-diagnostics-status"),"Memeriksa komponen PROxyz…");
    try{ const data=await api("/api/admin/diagnostics"); renderAdminDiagnostics(data); }
    catch(error){ setStatus($("admin-diagnostics-status"),error.message||"Diagnostik gagal dijalankan.","error"); }
  }

  function renderGlobalInstanceOptions() {
    const moduleId = $("admin-module-group-module")?.value || "";
    const sel = $("admin-module-group-instance"); if (!sel) return;
    const previous = sel.value; sel.replaceChildren();
    const mod = globalModuleById(moduleId);
    for (const row of mod?.instances || []) sel.appendChild(optionEl(row.id, `${row.nama} · ${row.id}`));
    if ([...sel.options].some(x=>x.value===previous)) sel.value=previous;
    const groupSel=$("admin-module-group-group"); if(groupSel){ const pg=groupSel.value; groupSel.replaceChildren(); for(const g of globalModuleGroups) groupSel.appendChild(optionEl(g.id,g.nama)); if([...groupSel.options].some(x=>x.value===pg))groupSel.value=pg; }
    renderGlobalGroupManager();
  }

  function renderGlobalGroupManager() {
    const moduleId=$("admin-module-group-module")?.value||"";
    const instanceId=$("admin-module-group-instance")?.value||"";
    const instance=globalInstance(moduleId,instanceId);
    const box=$("admin-module-installed-groups"); if(!box)return;
    box.replaceChildren();
    const groups=instance?.groups||[];
    if(!groups.length){ const e=document.createElement("div"); e.className="admin-module-empty"; e.textContent="Belum ter-install di grup mana pun."; box.appendChild(e); return; }
    for(const id of groups){ const g=globalModuleGroups.find(x=>x.id===id); const chip=document.createElement("span"); chip.className="admin-module-group-chip"; const icon=document.createElement("i"); icon.className="fa-brands fa-whatsapp"; const text=document.createElement("span"); text.textContent=g?.nama||`Grup · ${id.split("@")[0].slice(-6)}`; chip.append(icon,text); box.appendChild(chip); }
  }

  async function globalGroupAction(action){
    const moduleId=$("admin-module-group-module").value, instanceId=$("admin-module-group-instance").value, groupId=$("admin-module-group-group").value;
    if(!moduleId||!instanceId||!groupId)return setStatus($("admin-module-group-status"),"Pilih aplikasi, data, dan grup.","error");
    setStatus($("admin-module-group-status"),action==="install"?"Meng-install…":"Meng-uninstall…");
    try{ await api("/api/admin/module-manager",{method:"POST",body:JSON.stringify({action,moduleId,instanceId,groupId})}); await loadGlobalModuleManager(); setStatus($("admin-module-group-status"),action==="install"?"Berhasil di-install ke grup.":"Berhasil di-uninstall dari grup.","success"); }
    catch(e){setStatus($("admin-module-group-status"),e.message,"error");}
  }

  function renderGlobalCrudList(){
    const moduleId=$("admin-module-crud-module")?.value||""; const mod=globalModuleById(moduleId); const list=$("admin-module-instance-list"); if(!list)return; list.replaceChildren();
    $("admin-module-create").hidden=!mod?.crud;
    if(!mod?.crud){ const e=document.createElement("div"); e.className="admin-module-empty"; e.textContent=`${mod?.label||"Modul"} adalah aplikasi singleton; pengelolaan utamanya dilakukan di halaman aplikasi, sedangkan install/uninstall grup tersedia di atas.`; list.appendChild(e); return; }
    if(!(mod.instances||[]).length){ const e=document.createElement("div"); e.className="admin-module-empty"; e.textContent=`Belum ada ${mod.instanceLabel||"data"}.`; list.appendChild(e); return; }
    for(const row of mod.instances){
      const card=document.createElement("article"); card.className="admin-module-instance-card";
      const copy=document.createElement("div"); copy.className="admin-module-instance-copy"; const strong=document.createElement("strong"); strong.textContent=row.nama; const small=document.createElement("span"); small.textContent=`${row.id} · ${(row.groups||[]).length} grup`; copy.append(strong,small);
      const actions=document.createElement("div"); actions.className="admin-module-instance-actions";
      const edit=document.createElement("button"); edit.type="button"; edit.className="ghost compact"; edit.innerHTML='<i class="fa-solid fa-pen"></i> Edit'; edit.onclick=()=>openGlobalModuleEditor("edit",moduleId,row.id);
      const del=document.createElement("button"); del.type="button"; del.className="danger-soft compact"; del.innerHTML='<i class="fa-solid fa-trash"></i>'; del.onclick=()=>deleteGlobalModuleInstance(moduleId,row.id,row.nama);
      actions.append(edit,del); card.append(copy,actions); list.appendChild(card);
    }
  }

  function makeEditorField(field, value, mode){
    const label=document.createElement("label"); label.textContent=field.label;
    let input;
    if(field.type==="textarea"){input=document.createElement("textarea"); input.rows=3;}
    else if(field.type==="select"||field.type==="group"){input=document.createElement("select"); const options=field.type==="group"?globalModuleGroups.map(x=>[x.id,x.nama]):(field.options||[]).map(x=>typeof x==="object"?[x.value,x.label]:[x,x]); for(const [v,t] of options)input.appendChild(optionEl(v,t));}
    else {input=document.createElement("input"); input.type=field.type||"text";}
    input.dataset.field=field.key; if(field.required)input.required=true; if(field.placeholder)input.placeholder=field.placeholder; if(field.createOnly&&mode==="edit")input.disabled=true; if(value!==undefined&&value!==null)input.value=String(value); label.appendChild(input); return label;
  }

  function openGlobalModuleEditor(mode,moduleId,instanceId=""){
    const mod=globalModuleById(moduleId); if(!mod?.crud)return; const inst=globalInstance(moduleId,instanceId);
    $("admin-module-editor-mode").value=mode; $("admin-module-editor-module").value=moduleId; $("admin-module-editor-instance").value=instanceId;
    $("admin-module-editor-title").textContent=`${mode==="edit"?"Edit":"Buat"} ${mod.instanceLabel||mod.label}`;
    const fields=$("admin-module-editor-fields"); fields.replaceChildren(); for(const field of mod.fields||[])fields.appendChild(makeEditorField(field,inst?.data?.[field.key],mode));
    setStatus($("admin-module-editor-status")); $("admin-module-editor-dialog").showModal();
  }

  async function submitGlobalModuleEditor(event){
    event.preventDefault(); const mode=$("admin-module-editor-mode").value,moduleId=$("admin-module-editor-module").value,instanceId=$("admin-module-editor-instance").value; const data={};
    $("admin-module-editor-fields").querySelectorAll("[data-field]").forEach(el=>{if(!el.disabled)data[el.dataset.field]=el.value;});
    setStatus($("admin-module-editor-status"),"Menyimpan…");
    try{ await api("/api/admin/module-manager",{method:"POST",body:JSON.stringify({action:mode==="edit"?"edit":"create",moduleId,instanceId,data})}); $("admin-module-editor-dialog").close(); await loadGlobalModuleManager({preserve:false}); setStatus($("admin-module-crud-status"),"Data aplikasi berhasil disimpan.","success"); }
    catch(e){setStatus($("admin-module-editor-status"),e.message,"error");}
  }

  async function deleteGlobalModuleInstance(moduleId,instanceId,nama){
    if(!confirm(`Hapus ${nama}?

Data akan dibuatkan snapshot arsip internal sebelum dihapus.`))return;
    try{await api("/api/admin/module-manager",{method:"POST",body:JSON.stringify({action:"delete",moduleId,instanceId})}); await loadGlobalModuleManager(); setStatus($("admin-module-crud-status"),`${nama} dihapus dan snapshot arsip dibuat.`,"success");}catch(e){setStatus($("admin-module-crud-status"),e.message,"error");}
  }

  function currentInstanceForModule(moduleId){ if(moduleId==="kas")return activeKas; if(moduleId==="gallery")return activeGallery; if(moduleId==="bertunas")return activeBertunas; if(moduleId==="ternak")return activeTernak; if(moduleId==="kompetisi")return activeCompetition; if(moduleId==="risma")return "risma"; return ""; }
  function ensurePerAppGroupButtons(){
    const map={kas:"kas-content",gallery:"gallery-content",bertunas:"bertunas-content",risma:"risma-content",ternak:"ternak-content",kompetisi:"competition-content"};
    for(const [moduleId,contentId] of Object.entries(map)){ const root=$(contentId); if(!root||root.querySelector(`[data-global-group-module="${moduleId}"]`))continue; const btn=document.createElement("button"); btn.type="button"; btn.className="ghost compact per-app-group-settings"; btn.dataset.globalGroupModule=moduleId; btn.innerHTML='<i class="fa-brands fa-whatsapp"></i> Grup'; btn.addEventListener("click",async()=>{ await loadGlobalModuleManager(); $("admin-settings-dialog").showModal(); $("admin-module-group-module").value=moduleId; renderGlobalInstanceOptions(); const id=currentInstanceForModule(moduleId); if(id&&[...$("admin-module-group-instance").options].some(x=>x.value===id))$("admin-module-group-instance").value=id; renderGlobalGroupManager(); $("admin-module-group-module").scrollIntoView({behavior:"smooth",block:"center"}); }); const hero=root.querySelector(".hero-head,.section-head,.kas-hero")||root; hero.appendChild(btn); }
  }

  $("admin-settings-open")?.addEventListener("click",()=>{ loadGlobalModuleManager({preserve:false}).catch(e=>setStatus($("admin-module-group-status"),e.message,"error")); loadAdminDiagnostics().catch(()=>{}); });
  $("admin-module-refresh")?.addEventListener("click",()=>loadGlobalModuleManager().catch(e=>setStatus($("admin-module-group-status"),e.message,"error")));
  $("admin-diagnostics-refresh")?.addEventListener("click",()=>loadAdminDiagnostics());
  $("admin-module-group-module")?.addEventListener("change",renderGlobalInstanceOptions);
  $("admin-module-group-instance")?.addEventListener("change",renderGlobalGroupManager);
  $("admin-module-install")?.addEventListener("click",()=>globalGroupAction("install"));
  $("admin-module-uninstall")?.addEventListener("click",()=>globalGroupAction("uninstall"));
  $("admin-module-crud-module")?.addEventListener("change",renderGlobalCrudList);
  $("admin-module-create")?.addEventListener("click",()=>openGlobalModuleEditor("create",$("admin-module-crud-module").value));
  $("admin-module-editor-close")?.addEventListener("click",()=>$("admin-module-editor-dialog").close());
  $("admin-module-editor-form")?.addEventListener("submit",submitGlobalModuleEditor);
  queueMicrotask(ensurePerAppGroupButtons);
  /* END GLOBAL MODULE MANAGER V134 */

})();
