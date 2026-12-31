/**
 * Konfigurasi Firebase & Manajemen Antrean Offline (localStorage)
 * Proyek: ugd-sampanahan-invoices
 */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAZt4JDioO2BIR9TwR6iloyhJFjhWEzck8",
  authDomain: "ugd-sampanahan-invoices.firebaseapp.com",
  projectId: "ugd-sampanahan-invoices",
  storageBucket: "ugd-sampanahan-invoices.firebasestorage.app",
  messagingSenderId: "408305930441",
  appId: "1:408305930441:web:2df5fb1a8f23e90c6e3d18",
  collectionName: "ugd_sampanahan_invoices"
};

window.FirebaseSync = (function () {
  const STORAGE_KEY = "ugd_sampanahan_pwa_records_v1";

  function isConfigured() {
    return Boolean(
      FIREBASE_CONFIG.projectId &&
      !FIREBASE_CONFIG.projectId.startsWith("ISI_") &&
      FIREBASE_CONFIG.apiKey &&
      !FIREBASE_CONFIG.apiKey.startsWith("ISI_")
    );
  }

  function loadAllLocal() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveAllLocal(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  function upsertLocal(record) {
    const list = loadAllLocal();
    const idx = list.findIndex((x) => x.token === record.token);
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    saveAllLocal(list);
    return record;
  }

  function deleteLocal(token) {
    const list = loadAllLocal().filter((x) => x.token !== token);
    saveAllLocal(list);
  }

  function getByTokenLocal(token) {
    return loadAllLocal().find((x) => x.token === token) || null;
  }

  function toFirestoreFields(data) {
    const wrap = (val) => {
      if (val === null || val === undefined) return { nullValue: null };
      if (typeof val === "number") return { doubleValue: val };
      if (typeof val === "boolean") return { booleanValue: val };
      return { stringValue: String(val) };
    };
    const fields = {};
    for (const key of Object.keys(data)) fields[key] = wrap(data[key]);
    return { fields };
  }

  // Kirim hanya ringkasan verifikasi non-sensitif ke Firestore (tanpa NIK, alamat, dan keluhan)
  async function pushToFirebase(record) {
    if (!navigator.onLine) {
      return { ok: false, reason: "offline" };
    }
    if (!isConfigured()) {
      return { ok: false, reason: "not_configured" };
    }

    const payload = {
      token: record.token,
      unit: "UGD — UPTD Puskesmas Sampanahan",
      noSurat: record.noSurat || "",
      statusSurat: record.noSurat ? "RESMI" : "DRAFT / Menunggu No. Surat",
      tglRawat: record.tglRawat || "",
      inisialPasien: record.inisialPasien || "",
      grandTotal: Number(record.grandTotal || 0),
      updatedAt: record.updatedAt,
      syncedAt: new Date().toISOString()
    };

    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CONFIG.projectId)}` +
      `/databases/(default)/documents/${encodeURIComponent(FIREBASE_CONFIG.collectionName)}` +
      `/${encodeURIComponent(record.token)}?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;

    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toFirestoreFields(payload))
      });
      if (!res.ok) {
        const errText = await res.text();
        return { ok: false, reason: "http_error", message: errText };
      }

      record.synced = true;
      record.syncedAt = payload.syncedAt;
      upsertLocal(record);
      return { ok: true, syncedAt: record.syncedAt };
    } catch {
      return { ok: false, reason: "network_error" };
    }
  }

  // Ambil data verifikasi dari Firestore saat QR di-scan dari perangkat lain
  async function fetchVerificationFromFirebase(token) {
    if (!navigator.onLine || !isConfigured()) return null;
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CONFIG.projectId)}` +
      `/databases/(default)/documents/${encodeURIComponent(FIREBASE_CONFIG.collectionName)}` +
      `/${encodeURIComponent(token)}?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json.fields) return null;
      const unwrap = (v) =>
        v.stringValue ?? (v.doubleValue !== undefined ? Number(v.doubleValue) : v.booleanValue ?? "");
      const out = {};
      for (const k of Object.keys(json.fields)) out[k] = unwrap(json.fields[k]);
      return out;
    } catch {
      return null;
    }
  }

  return {
    isConfigured,
    loadAllLocal,
    upsertLocal,
    deleteLocal,
    getByTokenLocal,
    pushToFirebase,
    fetchVerificationFromFirebase
  };
})();
