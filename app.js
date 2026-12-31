(function () {
  const DEFAULT_TINDAKAN = [
    "1. Jasa pelayanan dokter (visite)",
    "2. Jasa pelayanan perawat",
    "3. Jasa Pemeriksaan",
    "4. Tindakan medis psg infus",
    "5. dressing / jahit luka"
  ];
  const LAB_ROWS = 6;
  let currentRecord = null;
  let deferredPrompt = null;

  const rp = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");
  const todayISO = () => new Date().toISOString().slice(0, 10);

  function formatDateID(iso) {
    if (!iso) return "-";
    const [y, m, d] = iso.split("-");
    if (!y || !m || !d) return iso;
    const bulan = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    return `${parseInt(d, 10)} ${bulan[parseInt(m, 10) - 1]} ${y}`;
  }

  function makeInitials(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "-";
    return parts.map((p) => p[0].toUpperCase() + "***").join(" ");
  }

  function generateSecureToken() {
    const arr = new Uint8Array(9);
    if (window.crypto && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    const hex = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    return `UGD-${hex.slice(0, 6)}-${hex.slice(6, 12)}`;
  }

  function calcAge(birthISO) {
    if (!birthISO) return "";
    const birth = new Date(birthISO);
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
    return age >= 0 ? `${age} Tahun` : "";
  }

  function getBaseUrl() {
    const inputVal = document.getElementById("verify-base-url").value.trim();
    if (inputVal) return inputVal.split("?")[0];
    if (location.protocol.startsWith("http")) return location.origin + location.pathname;
    return "https://username.github.io/nama-repo/";
  }

  function buildDynamicRows() {
    const tBody = document.getElementById("tindakan-tbody");
    tBody.innerHTML = DEFAULT_TINDAKAN.map(
      (label, i) => `
      <tr>
        <td><input type="text" class="t-name" data-i="${i}" value="${label}" readonly style="background:#f8fafc;" /></td>
        <td><input type="number" min="0" step="1" class="t-qty num" data-i="${i}" value="0" /></td>
        <td><input type="number" min="0" step="500" class="t-rate num" data-i="${i}" value="0" /></td>
        <td class="num"><strong class="t-total" data-i="${i}">Rp 0</strong></td>
      </tr>`
    ).join("");

    const lBody = document.getElementById("lab-tbody");
    lBody.innerHTML = Array.from({ length: LAB_ROWS }, (_, i) => `
      <tr>
        <td><input type="text" class="l-name" data-i="${i}" placeholder="${i + 1}. Nama pemeriksaan lab..." /></td>
        <td><input type="number" min="0" step="1" class="l-qty num" data-i="${i}" value="0" /></td>
        <td><input type="number" min="0" step="500" class="l-rate num" data-i="${i}" value="0" /></td>
        <td class="num"><strong class="l-total" data-i="${i}">Rp 0</strong></td>
      </tr>`
    ).join("");

    document.querySelectorAll(".t-qty, .t-rate, .l-qty, .l-rate").forEach((el) => {
      el.addEventListener("input", recalculateTotals);
    });
  }

  function recalculateTotals() {
    let grand = 0;
    for (let i = 0; i < DEFAULT_TINDAKAN.length; i++) {
      const qty = Number(document.querySelector(`.t-qty[data-i="${i}"]`).value || 0);
      const rate = Number(document.querySelector(`.t-rate[data-i="${i}"]`).value || 0);
      const sub = qty * rate;
      grand += sub;
      document.querySelector(`.t-total[data-i="${i}"]`).textContent = rp(sub);
    }
    for (let i = 0; i < LAB_ROWS; i++) {
      const qty = Number(document.querySelector(`.l-qty[data-i="${i}"]`).value || 0);
      const rate = Number(document.querySelector(`.l-rate[data-i="${i}"]`).value || 0);
      const sub = qty * rate;
      grand += sub;
      document.querySelector(`.l-total[data-i="${i}"]`).textContent = rp(sub);
    }
    document.getElementById("grand-total-display").textContent = rp(grand);
    return grand;
  }

  function readFormData() {
    const token = document.getElementById("doc-token").value || generateSecureToken();
    const tindakan = DEFAULT_TINDAKAN.map((def, i) => {
      const qty = Number(document.querySelector(`.t-qty[data-i="${i}"]`).value || 0);
      const rate = Number(document.querySelector(`.t-rate[data-i="${i}"]`).value || 0);
      return { name: def, qty, rate, total: qty * rate };
    });
    const lab = Array.from({ length: LAB_ROWS }, (_, i) => {
      const name = document.querySelector(`.l-name[data-i="${i}"]`).value.trim();
      const qty = Number(document.querySelector(`.l-qty[data-i="${i}"]`).value || 0);
      const rate = Number(document.querySelector(`.l-rate[data-i="${i}"]`).value || 0);
      return { name: name || `${i + 1}.`, qty, rate, total: qty * rate };
    });
    const nama = document.getElementById("nama").value.trim();
    const noSurat = document.getElementById("no-surat").value.trim();
    const grandTotal = recalculateTotals();

    return {
      token,
      noSurat,
      nama,
      inisialPasien: makeInitials(nama),
      nik: document.getElementById("nik").value.trim(),
      jk: document.getElementById("jk").value,
      tglLahir: document.getElementById("tgl-lahir").value,
      umur: document.getElementById("umur").value.trim(),
      alamat: document.getElementById("alamat").value.trim(),
      tglRawat: document.getElementById("tgl-rawat").value,
      keluhan: document.getElementById("keluhan").value.trim(),
      tglCetak: document.getElementById("tgl-cetak").value,
      tindakan,
      lab,
      grandTotal,
      updatedAt: new Date().toISOString(),
      synced: false,
      syncedAt: ""
    };
  }

  function populateForm(record) {
    document.getElementById("doc-token").value = record.token || "";
    document.getElementById("no-surat").value = record.noSurat || "";
    document.getElementById("nama").value = record.nama || "";
    document.getElementById("nik").value = record.nik || "";
    document.getElementById("jk").value = record.jk || "Laki-laki";
    document.getElementById("tgl-lahir").value = record.tglLahir || "";
    document.getElementById("umur").value = record.umur || "";
    document.getElementById("tgl-rawat").value = record.tglRawat || todayISO();
    document.getElementById("alamat").value = record.alamat || "";
    document.getElementById("keluhan").value = record.keluhan || "";
    document.getElementById("tgl-cetak").value = record.tglCetak || todayISO();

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

  function renderPreview(record) {
    currentRecord = record;
    document.getElementById("p-no-surat").textContent = record.noSurat
      ? `No.: ${record.noSurat}`
      : "DRAFT / Menunggu No. Surat PKM Induk";
    document.getElementById("p-nama").textContent = record.nama || "-";
    document.getElementById("p-nik").textContent = record.nik || "-";
    document.getElementById("p-jk").textContent = record.jk || "-";
    document.getElementById("p-tgl-lahir").textContent = formatDateID(record.tglLahir);
    document.getElementById("p-umur").textContent = record.umur || "-";
    document.getElementById("p-alamat").textContent = record.alamat || "-";
    document.getElementById("p-tgl-rawat").textContent = formatDateID(record.tglRawat);
    document.getElementById("p-keluhan").textContent = record.keluhan || "-";

    document.getElementById("p-tindakan-tbody").innerHTML = record.tindakan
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

    document.getElementById("p-lab-tbody").innerHTML = record.lab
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

    document.getElementById("p-grand-total").textContent = rp(record.grandTotal);
    document.getElementById("p-tempat-tgl").textContent = `KOTABARU, ${formatDateID(record.tglCetak).toUpperCase()}`;

    const verifyUrl = `${getBaseUrl()}?verify=${encodeURIComponent(record.token)}`;
    OfflineQR.renderToCanvas(document.getElementById("qr-canvas"), verifyUrl, 132);
    document.getElementById("p-token-caption").textContent = `ID: ${record.token}`;
  }

  function switchTab(tabId) {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === tabId));
    if (tabId === "history-tab") renderHistory();
  }

  function updateBadges() {
    const net = document.getElementById("network-badge");
    if (navigator.onLine) {
      net.textContent = "Online";
      net.className = "badge badge-online";
    } else {
      net.textContent = "Offline Mode";
      net.className = "badge badge-offline";
    }
    const list = FirebaseSync.loadAllLocal();
    const pending = list.filter((x) => !x.synced).length;
    document.getElementById("queue-badge").textContent = `Antrean Offline: ${pending}`;
  }

  function renderHistory() {
    const list = FirebaseSync.loadAllLocal();
    const tbody = document.getElementById("history-tbody");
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
        return `
        <tr>
          <td>${noLabel}<br/><small style="font-family:monospace;color:#64748b">${item.token}</small></td>
          <td>${item.nama}<br/><small class="muted">${formatDateID(item.tglRawat)}</small></td>
          <td class="num"><strong>${rp(item.grandTotal)}</strong></td>
          <td>${syncLabel}</td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" data-edit="${item.token}">Edit / No.Surat</button>
            <button type="button" class="btn btn-primary btn-sm" data-print="${item.token}">Lihat QR</button>
            <button type="button" class="btn btn-danger btn-sm" data-del="${item.token}">Hapus</button>
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const rec = FirebaseSync.getByTokenLocal(btn.dataset.edit);
        if (rec) { populateForm(rec); switchTab("form-tab"); }
      })
    );
    tbody.querySelectorAll("[data-print]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const rec = FirebaseSync.getByTokenLocal(btn.dataset.print);
        if (rec) { renderPreview(rec); switchTab("preview-tab"); }
      })
    );
    tbody.querySelectorAll("[data-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (confirm("Hapus dokumen ini dari penyimpanan lokal?")) {
          FirebaseSync.deleteLocal(btn.dataset.del);
          renderHistory();
          updateBadges();
        }
      })
    );
  }

  async function runVerificationMode(token) {
    document.querySelector(".app-header").classList.add("hidden");
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.add("hidden"));
    const card = document.getElementById("verify-view");
    const body = document.getElementById("verify-body");
    card.classList.remove("hidden");

    let data = FirebaseSync.getByTokenLocal(token);
    let source = "local";

    const remote = await FirebaseSync.fetchVerificationFromFirebase(token);
    if (remote) {
      data = remote;
      source = "firebase";
    }

    if (!data) {
      body.innerHTML = `
        <div class="verify-status verify-invalid">TIDAK DITEMUKAN / TIDAK VALID</div>
        <p class="muted" style="text-align:center;">
          Kode <strong>${token}</strong> tidak cocok dengan catatan resmi UGD Puskesmas Sampanahan atau belum tersinkron ke server.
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
        <tr><td class="v-label">Unit Penerbit</td><td>UGD — UPTD Puskesmas Sampanahan</td></tr>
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

    const installBtn = document.getElementById("install-pwa-btn");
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

  document.addEventListener("DOMContentLoaded", () => {
    registerServiceWorker();

    const params = new URLSearchParams(location.search);
    const verifyToken = params.get("verify");
    if (verifyToken) {
      runVerificationMode(verifyToken);
      return;
    }

    buildDynamicRows();
    document.getElementById("tgl-rawat").value = todayISO();
    document.getElementById("tgl-cetak").value = todayISO();
    if (location.protocol.startsWith("http")) {
      document.getElementById("verify-base-url").value = location.origin + location.pathname;
    }
    updateBadges();

    window.addEventListener("online", async () => {
      updateBadges();
      if (FirebaseSync.isConfigured()) {
        const pending = FirebaseSync.loadAllLocal().filter((x) => !x.synced);
        for (const rec of pending) await FirebaseSync.pushToFirebase(rec);
        updateBadges();
        if (document.getElementById("history-tab").classList.contains("active")) renderHistory();
      }
    });
    window.addEventListener("offline", updateBadges);

    document.querySelectorAll(".tab-btn").forEach((btn) =>
      btn.addEventListener("click", () => switchTab(btn.dataset.tab))
    );

    document.getElementById("tgl-lahir").addEventListener("change", (e) => {
      document.getElementById("umur").value = calcAge(e.target.value);
    });

    document.getElementById("invoice-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const rec = readFormData();
      FirebaseSync.upsertLocal(rec);
      renderPreview(rec);
      switchTab("preview-tab");
      await FirebaseSync.pushToFirebase(rec);
      updateBadges();
    });

    document.getElementById("reset-form-btn").addEventListener("click", () => {
      document.getElementById("invoice-form").reset();
      document.getElementById("doc-token").value = "";
      document.getElementById("tgl-rawat").value = todayISO();
      document.getElementById("tgl-cetak").value = todayISO();
      recalculateTotals();
    });

    document.getElementById("print-btn").addEventListener("click", () => window.print());
    document.getElementById("back-to-edit-btn").addEventListener("click", () => {
      if (currentRecord) populateForm(currentRecord);
      switchTab("form-tab");
    });

    document.getElementById("simulate-scan-btn").addEventListener("click", () => {
      if (!currentRecord) return;
      runVerificationMode(currentRecord.token);
    });

    document.getElementById("sync-all-btn").addEventListener("click", async () => {
      const log = document.getElementById("sync-log");
      log.classList.remove("hidden");
      if (!navigator.onLine) {
        log.textContent = "Perangkat sedang offline. Coba lagi saat sinyal tersedia.";
        return;
      }
      if (!FirebaseSync.isConfigured()) {
        log.textContent = "Konfigurasi Firebase belum diisi pada firebase-sync.js (apiKey & projectId).";
        return;
      }
      const pending = FirebaseSync.loadAllLocal().filter((x) => !x.synced);
      if (!pending.length) {
        log.textContent = "Semua dokumen sudah tersinkron ke Firebase.";
        return;
      }
      let okCount = 0;
      for (const rec of pending) {
        const res = await FirebaseSync.pushToFirebase(rec);
        if (res.ok) okCount++;
      }
      log.textContent = `Selesai: ${okCount} dari ${pending.length} dokumen berhasil disinkronkan ke Firebase.`;
      renderHistory();
      updateBadges();
    });
  });
})();
