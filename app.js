const KOP_CONFIG = {
  instansi: "PEMERINTAH KABUPATEN KOTABARU",
  dinas: "DINAS KESEHATAN",
  unit: "UPTD PUSKESMAS SAMPANAHAN — UNIT GAWAT DARURAT (UGD)",
  alamat: "Jl. Alam Unda Desa Sampanahan Hilir Kecamatan Sampanahan - Kode Pos 72166",
  kontak: "" // opsional, misal: "Email: Email : puskesmasperawatansampanahan@gmail.com... | Telp: ..."
};

function applyKopSurat() {
  // Cari elemen alamat kop secara fleksibel (sesuai id/class yang mungkin ada di index.html)
  const addrEl =
    $("kop-alamat") ||
    $("p-kop-alamat") ||
    document.querySelector(".kop-alamat") ||
    document.querySelector("[data-kop='alamat']");

  if (addrEl) {
    addrEl.textContent = KOP_CONFIG.alamat;
  }

  const unitEl = $("kop-unit") || $("p-kop-unit") || document.querySelector(".kop-unit");
  if (unitEl && KOP_CONFIG.unit) {
    unitEl.textContent = KOP_CONFIG.unit;
  }

  const instEl = $("kop-instansi") || document.querySelector(".kop-instansi");
  if (instEl && KOP_CONFIG.instansi) {
    instEl.textContent = KOP_CONFIG.instansi;
  }

  const dinasEl = $("kop-dinas") || document.querySelector(".kop-dinas");
  if (dinasEl && KOP_CONFIG.dinas) {
    dinasEl.textContent = KOP_CONFIG.dinas;
  }
}
