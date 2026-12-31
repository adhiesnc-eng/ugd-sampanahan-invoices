(function () {
  const DEFAULT_TINDAKAN = [
    "1. Jasa pelayanan dokter (visite)",
    "2. Jasa pelayanan perawat",
    "3. Jasa Pemeriksaan",
    "4. Tindakan medis psg infus",
    "5. dressing / jahit luka"
  ];
  const LAB_ROWS = 6;
  const STORAGE_KEY = "ugd_sampanahan_pwa_records_v1";
  const CUSTOM_BASE_URL = "https://adhiesnc-eng.github.io/ugd-sampanahan-invoices/";

  const KOP_CONFIG = {
    instansi: "PEMERINTAH KABUPATEN KOTABARU",
    dinas: "DINAS KESEHATAN",
    unit: "PUSKESMAS SAMPANAHAN",
    unitVerifikasi: "UGD — UPTD Puskesmas Sampanahan",
    alamat: "Jl. Alam Unda Desa Sampanahan Hilir Kecamatan Sampanahan - Kode Pos 72166",
    tempatCetak: " SAMPANAHAN"
  };

  const FIREBASE_FALLBACK = {
    projectId: "ugd-sampanahan-invoices",
    apiKey: "AIzaSyAZt4JDioO2BIR9TwR6iloyhJFjhWEzck8",
    collectionName: "ugd_sampanahan_invoices"
  };

  let currentRecord = null;
  let deferredPrompt = null;

  const $ = (id) => document.getElementById(id);
  const rp = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");
  const todayISO = () => new Date().toISOString().slice(0, 10);

  function formatDateID(iso) {
    if (!iso) return "-";
    const parts = String(iso).split("-");
    if (parts.length !== 3) return String(iso);
    const [y, m, d] = parts;
    const bulan = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    const monthIdx = parseInt(m, 10) - 1;
    if (monthIdx < 0 || monthIdx > 11) return String(iso);
    return `${parseInt(d, 10)} ${bulan[monthIdx]} ${y}`;
  }

  function makeInitials(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "-";
    return parts.map((p) => p[0].toUpperCase() + "***").join(" ");
  }

  function generateSecureToken() {
    const arr = new Uint8Array(9);
    try {
      if (window.crypto && crypto.getRandomValues) {
        crypto.getRandomValues(arr);
      } else {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
      }
    } catch {
      for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    const hex = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    return `UGD-${hex.slice(0, 6)}-${hex.slice(6, 12)}`;
  }

  function calcAge(birthISO) {
    if (!birthISO) return "";
    const birth = new Date(birthISO);
    if (isNaN(birth.getTime())) return "";
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
    return age >= 0 ? `${age} Tahun` : "";
  }

  function getBaseUrl() {
    try {
      const savedOverride = (localStorage.getItem("ugd_custom_base_url") || "").trim();
      if (savedOverride) return savedOverride.split("?")[0];
    } catch {
      // abaikan jika localStorage diblokir
    }
    if (CUSTOM_BASE_URL && CUSTOM_BASE_URL.trim()) {
      return CUSTOM_BASE_URL.trim().split("?")[0];
    }
    const baseInput = $("verify-base-url");
    const inputVal = baseInput ? baseInput.value.trim() : "";
    if (inputVal) return inputVal.split("?")[0];
    if (location.protocol.startsWith("http")) {
      return location.origin + location.pathname;
    }
    return "https://adhiesnc-eng.github.io/ugd-sampanahan-invoices/";
  }

  // ==================== KOP SURAT (TANPA EDIT INDEX.HTML) ====================
  function applyKopSurat() {
    const line1 = document.querySelector(".kop-line-1");
    const line2 = document.querySelector(".kop-line-2");
    const line3 = document.querySelector(".kop-line-3");
    const addr = document.querySelector(".kop-address");
    const verifySub = document.querySelector(".verify-header p");

    if (line1 && KOP_CONFIG.instansi) line1.textContent = KOP_CONFIG.instansi;
    if (line2 && KOP_CONFIG.dinas) line2.textContent = KOP_CONFIG.dinas;
    if (line3 && KOP_CONFIG.unit) line3.textContent = KOP_CONFIG.unit;
    if (addr && KOP_CONFIG.alamat) addr.textContent = KOP_CONFIG.alamat;

    if (verifySub && KOP_CONFIG.alamat) {
      verifySub.innerHTML = `${KOP_CONFIG.unitVerifikasi || KOP_CONFIG.unit}<br />${KOP_CONFIG.alamat}`;
    }
  }

  // ==================== STORAGE & SYNC (WITH SAFE FALLBACK) ====================
  function hasSyncMethod(name) {
    return Boolean(window.FirebaseSync && typeof window.FirebaseSync[name] === "function");
  }

  function loadAllLocal() {
    if (hasSyncMethod("loadAllLocal")) {
      try {
        return window.FirebaseSync.loadAllLocal() || [];
      } catch {
        // lanjut ke fallback localStorage
      }
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || "[]";
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveAllLocal(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // abaikan jika kuota penuh
    }
  }

  function upsertLocal(record) {
    if (hasSyncMethod("upsertLocal")) {
      try {
        return window.FirebaseSync.upsertLocal(record);
      } catch {
        // lanjut ke fallback localStorage
      }
    }
    const list = loadAllLocal();
    const idx = list.findIndex((x) => x && x.token === record.token);
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    saveAllLocal(list);
    return record;
  }

  function deleteLocal(token) {
    if (hasSyncMethod("deleteLocal")) {
      try {
        return window.FirebaseSync.deleteLocal(token);
      } catch {
        // lanjut ke fallback localStorage
      }
    }
    saveAllLocal(loadAllLocal().filter((x) => x && x.token !== token));
  }

  function getByTokenLocal(token) {
    if (hasSyncMethod("getByTokenLocal")) {
      try {
        return window.FirebaseSync.getByTokenLocal(token);
      } catch {
        // lanjut ke fallback localStorage
      }
    }
    return loadAllLocal().find((x) => x && x.token === token) || null;
  }

  async function pushRecordToCloud(record) {
    if (hasSyncMethod("pushToFirebase")) {
      try {
        return await window.FirebaseSync.pushToFirebase(record);
      } catch {
        // lanjut ke fallback REST
      }
    }
    if (!navigator.onLine) return { ok: false, reason: "offline" };

    const payload = {
      token: record.token,
      unit: KOP_CONFIG.unitVerifikasi || KOP_CONFIG.unit || "UGD — UPTD Puskesmas Sampanahan",
      noSurat: record.noSurat || "",
      statusSurat: record.noSurat ? "RESMI" : "DRAFT / Menunggu No. Surat",
      tglRawat: record.tglRawat || "",
      inisialPasien: record.inisialPasien || makeInitials(record.nama),
      grandTotal: Number(record.grandTotal || 0),
      updatedAt: record.updatedAt || new Date().toISOString(),
      syncedAt: new Date().toISOString()
    };

    const fields = {};
    for (const [k, v] of Object.entries(payload)) {
      if (typeof v === "number") fields[k] = { doubleValue: v };
      else fields[k] = { stringValue: String(v ?? "") };
    }

    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_FALLBACK.projectId)}` +
      `/databases/(default)/documents/${encodeURIComponent(FIREBASE_FALLBACK.collectionName)}` +
      `/${encodeURIComponent(record.token)}?key=${encodeURIComponent(FIREBASE_FALLBACK.apiKey)}`;

    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields })
      });
      if (!res.ok) return { ok: false, reason: "http_error" };
      record.synced = true;
      record.syncedAt = payload.syncedAt;
      upsertLocal(record);
      return { ok: true, syncedAt: record.syncedAt };
    } catch {
      return { ok: false, reason: "network_error" };
    }
  }

  async function fetchRecordFromCloud(token) {
    if (hasSyncMethod("fetchVerificationFromFirebase")) {
      try {
        const res = await window.FirebaseSync.fetchVerificationFromFirebase(token);
        if (res) return res;
      } catch {
        // lanjut ke fallback REST
      }
    }
    if (!navigator.onLine) return null;

    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_FALLBACK.projectId)}` +
      `/databases/(default)/documents/${encodeURIComponent(FIREBASE_FALLBACK.collectionName)}` +
      `/${encodeURIComponent(token)}?key=${encodeURIComponent(FIREBASE_FALLBACK.apiKey)}`;

    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json || !json.fields) return null;
      const unwrap = (v) =>
        v.stringValue ?? (v.doubleValue !== undefined ? Number(v.doubleValue) : v.booleanValue ?? "");
      const out = {};
      for (const k of Object.keys(json.fields)) out[k] = unwrap(json.fields[k]);
      return out;
    } catch {
      return null;
    }
  }

  async function fetchHistoryFromCloud() {
    if (!navigator.onLine) return [];
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_FALLBACK.projectId)}` +
      `/databases/(default)/documents/${encodeURIComponent(FIREBASE_FALLBACK.collectionName)}` +
      `?key=${encodeURIComponent(FIREBASE_FALLBACK.apiKey)}`;

    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const json = await res.json();
      if (!Array.isArray(json.documents)) return [];

      const unwrap = (v) =>
        v.stringValue ?? (v.doubleValue !== undefined ? Number(v.doubleValue) : v.booleanValue ?? "");

      return json.documents.map((doc) => {
        const f = doc.fields || {};
        const item = {};
        for (const k of Object.keys(f)) item[k] = unwrap(f[k]);
        return {
          token: item.token || doc.name.split("/").pop(),
          noSurat: item.noSurat || "",
          nama: item.nama || item.inisialPasien || "-",
          inisialPasien: item.inisialPasien || "-",
          tglRawat: item.tglRawat || "",
          grandTotal: Number(item.grandTotal || 0),
          updatedAt: item.updatedAt || item.syncedAt || "",
          synced: true,
          syncedAt: item.syncedAt || "",
          fromCloud: true
        };
      });
    } catch {
      return [];
    }
  }

  // ==================== FORM & CALCULATION ====================
  function buildDynamicRows() {
    const tBody = $("tindakan-tbody");
    if (tBody) {
      tBody.innerHTML = DEFAULT_TINDAKAN.map(
        (label, i) => `
        <tr>
          <td><input type="text" class="t-name" data-i="${i}" value="${label}" readonly style="background:#f8fafc;" /></td>
          <td><input type="number" min="0" step="1" class="t-qty num" data-i="${i}" value="0" /></td>
          <td><input type="number" min="0" step="500" class="t-rate num" data-i="${i}" value="0" /></td>
          <td class="num"><strong class="t-total" data-i="${i}">Rp 0</strong></td>
        </tr>`
      ).join("");
    }

    const lBody = $("lab-tbody");
    if (lBody) {
      lBody.innerHTML = Array.from({ length: LAB_ROWS }, (_, i) => `
        <tr>
          <td><input type="text" class="l-name" data-i="${i}" placeholder="${i + 1}. Nama pemeriksaan lab..." /></td>
          <td><input type="number" min="0" step="1" class="l-qty num" data-i="${i}" value="0" /></td>
          <td><input type="number" min="0" step="500" class="l-rate num" data-i="${i}" value="0" /></td>
          <td class="num"><strong class="l-total" data-i="${i}">Rp 0</strong></td>
        </tr>`
      ).join("");
    }

    document.querySelectorAll(".t-qty, .t-rate, .l-qty, .l-rate").forEach((el) => {
      el.addEventListener("input", recalculateTotals);
    });
  }

  function recalculateTotals() {
    let grand = 0;
    for (let i = 0; i < DEFAULT_TINDAKAN.length; i++) {
      const qEl = document.querySelector(`.t-qty[data-i="${i}"]`);
      const rEl = document.querySelector(`.t-rate[data-i="${i}"]`);
      const totEl = document.querySelector(`.t-total[data-i="${i}"]`);
      const qty = Number(qEl ? qEl.value : 0) || 0;
      const rate = Number(rEl ? rEl.value : 0) || 0;
      const sub = qty * rate;
      grand += sub;
      if (totEl) totEl.textContent = rp(sub);
    }
    for (let i = 0; i < LAB_ROWS; i++) {
      const qEl = document.querySelector(`.l-qty[data-i="${i}"]`);
      const rEl = document.querySelector(`.l-rate[data-i="${i}"]`);
      const totEl = document.querySelector(`.l-total[data-i="${i}"]`);
      const qty = Number(qEl ? qEl.value : 0) || 0;
      const rate = Number(rEl ? rEl.value : 0) || 0;
      const sub = qty * rate;
      grand += sub;
      if (totEl) totEl.textContent = rp(sub);
    }
    const grandEl = $("grand-total-display");
    if (grandEl) grandEl.textContent = rp(grand);
    return grand;
  }

  function readFormData() {
    const tokenEl = $("doc-token");
    const token = (tokenEl && tokenEl.value.trim()) || generateSecureToken();
    if (tokenEl) tokenEl.value = token;

    const tindakan = DEFAULT_TINDAKAN.map((def, i) => {
      const qEl = document.querySelector(`.t-qty[data-i="${i}"]`);
      const rEl = document.querySelector(`.t-rate[data-i="${i}"]`);
      const qty = Number(qEl ? qEl.value : 0) || 0;
      const rate = Number(rEl ? rEl.value : 0) || 0;
      return { name: def, qty, rate, total: qty * rate };
    });

    const lab = Array.from({ length: LAB_ROWS }, (_, i) => {
      const nEl = document.querySelector(`.l-name[data-i="${i}"]`);
      const qEl = document.querySelector(`.l-qty[data-i="${i}"]`);
      const rEl = document.querySelector(`.l-rate[data-i="${i}"]`);
      const name = (nEl ? nEl.value : "").trim();
      const qty = Number(qEl ? qEl.value : 0) || 0;
      const rate = Number(rEl ? rEl.value : 0) || 0;
      return { name: name || `${i + 1}.`, qty, rate, total: qty * rate };
    });

    const nama = ($("nama") ? $("nama").value : "").trim();
    const noSurat = ($("no-surat") ? $("no-surat").value : "").trim();
    const grandTotal = recalculateTotals();

    return {
      token,
      noSurat,
      nama,
      inisialPasien: makeInitials(nama),
      nik: ($("nik") ? $("nik").value : "").trim(),
      jk: ($("jk") ? $("jk").value : "Laki-laki"),
      tglLahir: ($("tgl-lahir") ? $("tgl-lahir").value : ""),
      umur: ($("umur") ? $("umur").value : "").trim(),
      alamat: ($("alamat") ? $("alamat").value : "").trim(),
      tglRawat: ($("tgl-rawat") ? $("tgl-rawat").value : "") || todayISO(),
      keluhan: ($("keluhan") ? $("keluhan").value : "").trim(),
      tglCetak: ($("tgl-cetak") ? $("tgl-cetak").value : "") || todayISO(),
      tindakan,
      lab,
      grandTotal,
      updatedAt: new Date().toISOString(),
      synced: false,
      syncedAt: ""
    };
  }

  function populateForm(record) {
    if (!record) return;
    if ($("doc-token")) $("doc-token").value = record.token || "";
    if ($("no-surat")) $("no-surat").value = record.noSurat || "";
    if ($("nama")) $("nama").value = record.nama || "";
    if ($("nik")) $("nik").value = record.nik || "";
    if ($("jk")) $("jk").value = record.jk || "Laki-laki";
    if ($("tgl-lahir")) $("tgl-lahir").value = record.tglLahir || "";
    if ($("umur")) $("umur").value = record.umur || "";
    if ($("tgl-rawat")) $("tgl-rawat").value = record.tglRawat || todayISO();
    if ($("alamat")) $("alamat").value = record.alamat || "";
    if ($("keluhan")) $("keluhan").value = record.keluhan || "";
    if ($("tgl-cetak")) $("tgl-cetak").value = record.tglCetak || todayISO();

    (record.tindakan || []).forEach((item, i) => {
      const q = document.querySelector(`.t-qty[data-i="${i}"]`);
      const r = document.querySelector(`.t-rate[data-i="${i}"]`);
      if (q) q.value = item.qty || 0;
      if (r) r.value = item.rate || 0;
    });

    (record.lab || []).forEach((item, i) => {
      const n = document.querySelector(`.l-name[data-i="${i}"]`);
      const q = document.querySelector(`.l-qty[data-i="${i}"]`);
      const r = document.querySelector(`.l-rate[data-i="${i}"]`);
      if (n) n.value = item.name && item.name !== `${i + 1}.` ? item.name : "";
      if (q) q.value = item.qty || 0;
      if (r) r.value = item.rate || 0;
    });

    recalculateTotals();
  }

  function renderQR(canvas, text, size = 132) {
    if (!canvas) return;
    try {
      if (window.OfflineQR && typeof window.OfflineQR.renderToCanvas === "function") {
        window.OfflineQR.renderToCanvas(canvas, text, size);
        return;
      }
    } catch {
      // lanjut ke fallback canvas
    }
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    ctx.fillStyle = "#0f172a";
    ctx.font = "11px monospace";
    ctx.fillText("QR TOKEN", 18, size / 2 - 4);
    ctx.fillText(String(text || "").slice(-14), 18, size / 2 + 12);
  }

  function renderPreview(record) {
    if (!record) return;
    currentRecord = record;
    applyKopSurat();

    if ($("p-no-surat")) {
      $("p-no-surat").textContent = record.noSurat
        ? `No.: ${record.noSurat}`
        : "DRAFT / Menunggu No. Surat PKM Induk";
    }
    if ($("p-nama")) $("p-nama").textContent = record.nama || "-";
    if ($("p-nik")) $("p-nik").textContent = record.nik || "-";
    if ($("p-jk")) $("p-jk").textContent = record.jk || "-";
    if ($("p-tgl-lahir")) $("p-tgl-lahir").textContent = formatDateID(record.tglLahir);
    if ($("p-umur")) $("p-umur").textContent = record.umur || "-";
    if ($("p-alamat")) $("p-alamat").textContent = record.alamat || "-";
    if ($("p-tgl-rawat")) $("p-tgl-rawat").textContent = formatDateID(record.tglRawat);
    if ($("p-keluhan")) $("p-keluhan").textContent = record.keluhan || "-";

    if ($("p-tindakan-tbody")) {
      $("p-tindakan-tbody").innerHTML = (record.tindakan || [])
        .map(
          (t) => `
        <tr>
          <td>${t.name}</td>
          <td class="center">${t.qty || ""}</td>
          <td class="num">${t.rate ? rp(t.rate) : ""}</td>
          <td class="num">${t.total ? rp(t.total) : ""}</td>
        </tr>`
        )
        .join("");
    }

    if ($("p-lab-tbody")) {
      $("p-lab-tbody").innerHTML = (record.lab || [])
        .map(
          (l) => `
        <tr>
          <td>${l.name}</td>
          <td class="center">${l.qty || ""}</td>
          <td class="num">${l.rate ? rp(l.rate) : ""}</td>
          <td class="num">${l.total ? rp(l.total) : ""}</td>
        </tr>`
        )
        .join("");
    }

    if ($("p-grand-total")) $("p-grand-total").textContent = rp(record.grandTotal);
    if ($("p-tempat-tgl")) {
      $("p-tempat-tgl").textContent = `${KOP_CONFIG.tempatCetak}, ${formatDateID(record.tglCetak).toUpperCase()}`;
    }

    const verifyUrl = `${getBaseUrl()}?verify=${encodeURIComponent(record.token)}`;
    renderQR($("qr-canvas"), verifyUrl, 132);
    if ($("p-token-caption")) $("p-token-caption").textContent = `ID: ${record.token}`;
  }

  function switchTab(tabId) {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabId);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === tabId);
      p.classList.remove("hidden");
    });
    if (tabId === "history-tab") renderHistory();
  }

  function updateBadges() {
    const net = $("network-badge");
    if (net) {
      if (navigator.onLine) {
        net.textContent = "Online";
        net.className = "badge badge-online";
      } else {
        net.textContent = "Offline Mode";
        net.className = "badge badge-offline";
      }
    }
    const list = loadAllLocal();
    const pending = list.filter((x) => x && !x.synced).length;
    const qBadge = $("queue-badge");
    if (qBadge) qBadge.textContent = `Antrean Offline: ${pending}`;
  }

  async function renderHistory() {
    const localList = loadAllLocal();
    const tbody = $("history-tbody");
    if (!tbody) return;

    const cloudList = await fetchHistoryFromCloud();
    const mergedMap = new Map();
    cloudList.forEach((item) => mergedMap.set(item.token, item));
    localList.forEach((item) => {
      const prev = mergedMap.get(item.token);
      mergedMap.set(item.token, prev ? { ...prev, ...item } : item);
    });

    const list = Array.from(mergedMap.values()).sort((a, b) =>
      String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    );

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;" class="muted">Belum ada data tersimpan.</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map((item) => {
        const noLabel = item.noSurat
          ? `<strong>${item.noSurat}</strong>`
          : `<span class="status-pill pill-draft">DRAFT / Menunggu No. Surat</span>`;
        const syncLabel = item.synced
          ? `<span class="status-pill pill-synced">Tersinkron</span>`
          : `<span class="status-pill pill-pending">Antrean Lokal</span>`;
        const namaTampil = item.nama && item.nama !== "-" ? item.nama : (item.inisialPasien || "-");
        return `
        <tr>
          <td>${noLabel}<br/><small style="font-family:monospace;color:#64748b">${item.token}</small></td>
          <td>${namaTampil}<br/><small class="muted">${formatDateID(item.tglRawat)}</small></td>
          <td class="num"><strong>${rp(item.grandTotal)}</strong></td>
          <td>${syncLabel}</td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" data-edit="${item.token}">Edit / No.Surat</button>
            <button type="button" class="btn btn-primary btn-sm" data-print="${item.token}">Lihat QR</button>
            ${!item.fromCloud ? `<button type="button" class="btn btn-danger btn-sm" data-del="${item.token}">Hapus</button>` : ""}
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const rec = getByTokenLocal(btn.dataset.edit) || list.find((x) => x.token === btn.dataset.edit);
        if (rec) {
          populateForm(rec);
          switchTab("form-tab");
        }
      })
    );

    tbody.querySelectorAll("[data-print]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const rec = getByTokenLocal(btn.dataset.print) || list.find((x) => x.token === btn.dataset.print);
        if (rec) {
          renderPreview(rec);
          switchTab("preview-tab");
        }
      })
    );

    tbody.querySelectorAll("[data-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (confirm("Hapus dokumen ini dari penyimpanan lokal?")) {
          deleteLocal(btn.dataset.del);
          renderHistory();
          updateBadges();
        }
      })
    );
  }

  async function runVerificationMode(token) {
    const header = document.querySelector(".app-header");
    if (header) header.classList.add("hidden");
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.add("hidden"));

    const card = $("verify-view");
    const body = $("verify-body");
    if (card) card.classList.remove("hidden");

    // Sembunyikan tombol/footer kembali ke aplikasi utama saat mode verifikasi QR aktif
    const verifyFooter = document.querySelector(".verify-footer");
    if (verifyFooter) verifyFooter.style.display = "none";

    applyKopSurat();
    if (!body) return;

    let data = getByTokenLocal(token);
    let source = "local";

    const remote = await fetchRecordFromCloud(token);
    if (remote) {
      data = remote;
      source = "firebase";
    }

    if (!data) {
      body.innerHTML = `
        <div class="verify-status verify-invalid">TIDAK DITEMUKAN / TIDAK VALID</div>
        <p class="muted" style="text-align:center;">
          Kode <strong>${token}</strong> tidak cocok dengan catatan resmi ${KOP_CONFIG.unitVerifikasi || KOP_CONFIG.unit} atau belum tersinkron ke server.
        </p>`;
      return;
    }

    const isSynced = source === "firebase" || Boolean(data.synced);
    const statusClass = isSynced ? "verify-valid" : "verify-pending";
    const statusText = isSynced
      ? "TERVERIFIKASI — TERCATAT DI SISTEM"
      : "TERCATAT LOKAL — MENUNGGU SINKRONISASI";

    body.innerHTML = `
      <div class="verify-status ${statusClass}">${statusText}</div>
      <table class="verify-table">
        <tr><td class="v-label">Kode Verifikasi</td><td style="font-family:monospace;font-weight:bold;">${data.token}</td></tr>
        <tr><td class="v-label">Unit Penerbit</td><td>${KOP_CONFIG.unitVerifikasi || KOP_CONFIG.unit}</td></tr>
        <tr><td class="v-label">No. Invoice / Surat</td><td>${data.noSurat || "DRAFT / Menunggu No. Surat PKM Induk"}</td></tr>
        <tr><td class="v-label">Tanggal Rawat</td><td>${formatDateID(data.tglRawat)}</td></tr>
        <tr><td class="v-label">Inisial Pasien</td><td>${data.inisialPasien || makeInitials(data.nama)}</td></tr>
        <tr><td class="v-label">Total Layanan</td><td><strong>${rp(data.grandTotal)}</strong></td></tr>
        <tr><td class="v-label">Waktu Sinkronisasi</td><td>${data.syncedAt ? new Date(data.syncedAt).toLocaleString("id-ID") : "Belum disinkronkan"}</td></tr>
      </table>
      <p class="muted" style="margin-top:0.85rem;font-size:0.78rem;">
        NIK, alamat lengkap, dan rincian keluhan medis tidak ditampilkan pada halaman verifikasi publik demi menjaga privasi pasien.
      </p>`;
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }

    const installBtn = $("install-pwa-btn");
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (installBtn) installBtn.classList.remove("hidden");
    });

    if (installBtn) {
      installBtn.addEventListener("click", async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        installBtn.classList.add("hidden");
      });
    }
  }

  function initApp() {
    registerServiceWorker();

    document.querySelectorAll(".tab-btn").forEach((btn) =>
      btn.addEventListener("click", () => switchTab(btn.dataset.tab))
    );

    const params = new URLSearchParams(location.search);
    const verifyToken = params.get("verify");
    if (verifyToken) {
      runVerificationMode(verifyToken);
      return;
    }

    buildDynamicRows();
    applyKopSurat();

    if ($("tgl-rawat") && !$("tgl-rawat").value) $("tgl-rawat").value = todayISO();
    if ($("tgl-cetak") && !$("tgl-cetak").value) $("tgl-cetak").value = todayISO();
    if ($("verify-base-url") && !$("verify-base-url").value && location.protocol.startsWith("http")) {
      $("verify-base-url").value = getBaseUrl();
    }
    updateBadges();

    window.addEventListener("online", async () => {
      updateBadges();
      const pending = loadAllLocal().filter((x) => x && !x.synced);
      for (const rec of pending) {
        await pushRecordToCloud(rec);
      }
      updateBadges();
      if ($("history-tab") && $("history-tab").classList.contains("active")) renderHistory();
    });
    window.addEventListener("offline", updateBadges);

    const tglLahirEl = $("tgl-lahir");
    if (tglLahirEl) {
      tglLahirEl.addEventListener("change", (e) => {
        if ($("umur")) $("umur").value = calcAge(e.target.value);
      });
    }

    const formEl = $("invoice-form");
    if (formEl) {
      formEl.addEventListener("submit", async (e) => {
        e.preventDefault();
        const rec = readFormData();
        upsertLocal(rec);
        renderPreview(rec);
        switchTab("preview-tab");
        updateBadges();
        await pushRecordToCloud(rec);
        updateBadges();
      });
    }

    const resetBtn = $("reset-form-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (formEl) formEl.reset();
        if ($("doc-token")) $("doc-token").value = "";
        if ($("tgl-rawat")) $("tgl-rawat").value = todayISO();
        if ($("tgl-cetak")) $("tgl-cetak").value = todayISO();
        recalculateTotals();
      });
    }

    const printBtn = $("print-btn");
    if (printBtn) printBtn.addEventListener("click", () => window.print());

    const backEditBtn = $("back-to-edit-btn");
    if (backEditBtn) {
      backEditBtn.addEventListener("click", () => {
        if (currentRecord) populateForm(currentRecord);
        switchTab("form-tab");
      });
    }

    const simScanBtn = $("simulate-scan-btn");
    if (simScanBtn) {
      simScanBtn.addEventListener("click", () => {
        if (!currentRecord) return;
        runVerificationMode(currentRecord.token);
      });
    }

    const syncAllBtn = $("sync-all-btn");
    if (syncAllBtn) {
      syncAllBtn.addEventListener("click", async () => {
        const log = $("sync-log");
        if (log) log.classList.remove("hidden");

        if (!navigator.onLine) {
          if (log) log.textContent = "Perangkat sedang offline. Coba lagi saat sinyal tersedia.";
          return;
        }
        const pending = loadAllLocal().filter((x) => x && !x.synced);
        if (!pending.length) {
          if (log) log.textContent = "Semua dokumen sudah tersinkron ke Firebase.";
          return;
        }
        let okCount = 0;
        for (const rec of pending) {
          const res = await pushRecordToCloud(rec);
          if (res && res.ok) okCount++;
        }
        if (log) {
          log.textContent = `Selesai: ${okCount} dari ${pending.length} dokumen berhasil disinkronkan ke Firebase.`;
        }
        renderHistory();
        updateBadges();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
})();
