/**
 * Generator QR Code Mandiri (Offline-Ready, Tanpa CDN)
 * Byte Mode, Error Correction Level M, Versi 1–10 otomatis.
 */
window.OfflineQR = (function () {
  const EXP = new Array(256), LOG = new Array(256);
  for (let i = 0; i < 8; i++) EXP[i] = 1 << i;
  for (let i = 8; i < 256; i++) EXP[i] = EXP[i - 4] ^ EXP[i - 5] ^ EXP[i - 6] ^ EXP[i - 8];
  for (let i = 0; i < 255; i++) LOG[EXP[i]] = i;

  const gexp = (n) => { while (n < 0) n += 255; while (n >= 256) n -= 255; return EXP[n]; };
  const glog = (n) => { if (n < 1) throw new Error("glog"); return LOG[n]; };

  function Poly(num, shift) {
    let off = 0;
    while (off < num.length && num[off] === 0) off++;
    this.num = num.slice(off).concat(new Array(shift || 0).fill(0));
  }
  Poly.prototype.mul = function (e) {
    const num = new Array(this.num.length + e.num.length - 1).fill(0);
    for (let i = 0; i < this.num.length; i++)
      for (let j = 0; j < e.num.length; j++)
        num[i + j] ^= gexp(glog(this.num[i]) + glog(e.num[j]));
    return new Poly(num, 0);
  };
  Poly.prototype.mod = function (e) {
    if (this.num.length - e.num.length < 0) return this;
    const ratio = glog(this.num[0]) - glog(e.num[0]);
    const num = this.num.slice();
    for (let i = 0; i < e.num.length; i++) num[i] ^= gexp(glog(e.num[i]) + ratio);
    return new Poly(num, 0).mod(e);
  };

  function rsErrorPoly(len) {
    let a = new Poly([1], 0);
    for (let i = 0; i < len; i++) a = a.mul(new Poly([1, gexp(i)], 0));
    return a;
  }

  const RS_M = [
    null,
    [[1, 26, 16]],
    [[1, 44, 28]],
    [[1, 70, 44]],
    [[2, 50, 32]],
    [[2, 67, 43]],
    [[4, 43, 27]],
    [[4, 49, 31]],
    [[2, 60, 38], [2, 61, 39]],
    [[3, 58, 36], [2, 59, 37]],
    [[4, 69, 43], [1, 70, 44]]
  ];

  const ALIGN_POS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
  ];

  function getBlocks(v) {
    const out = [];
    for (const [cnt, tot, data] of RS_M[v]) {
      for (let i = 0; i < cnt; i++) out.push({ total: tot, data });
    }
    return out;
  }

  function bchDigit(d) { let digit = 0; while (d !== 0) { digit++; d >>>= 1; } return digit; }
  function bchTypeInfo(d) {
    let data = d << 10;
    while (bchDigit(data) - bchDigit(0x537) >= 0) data ^= 0x537 << (bchDigit(data) - bchDigit(0x537));
    return ((d << 10) | data) ^ 0x5412;
  }
  function bchTypeNum(d) {
    let data = d << 12;
    while (bchDigit(data) - bchDigit(0x1f25) >= 0) data ^= 0x1f25 << (bchDigit(data) - bchDigit(0x1f25));
    return (d << 12) | data;
  }

  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) out.push((c >> 6) | 192, (c & 63) | 128);
      else out.push((c >> 12) | 224, ((c >> 6) & 63) | 128, (c & 63) | 128);
    }
    return out;
  }

  function makeBitBuffer(bytes, version, blocks) {
    const bits = [];
    const put = (num, len) => { for (let i = 0; i < len; i++) bits.push((num >>> (len - i - 1)) & 1); };
    put(4, 4);
    put(bytes.length, version < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    const totalData = blocks.reduce((s, b) => s + b.data, 0);
    if (bits.length + 4 <= totalData * 8) put(0, 4);
    while (bits.length % 8 !== 0) bits.push(0);
    const pad = [0xec, 0x11];
    let p = 0;
    while (bits.length < totalData * 8) { put(pad[p % 2], 8); p++; }

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      dataBytes.push(v);
    }
    return dataBytes;
  }

  function createCodewords(bytes, version) {
    const blocks = getBlocks(version);
    const raw = makeBitBuffer(bytes, version, blocks);
    let offset = 0, maxDc = 0, maxEc = 0;
    const dcdata = [], ecdata = [];
    for (const b of blocks) {
      const dc = raw.slice(offset, offset + b.data);
      offset += b.data;
      const rs = rsErrorPoly(b.total - b.data);
      const mod = new Poly(dc, rs.num.length - 1).mod(rs);
      const ec = new Array(rs.num.length - 1).fill(0);
      for (let i = 0; i < ec.length; i++) {
        const idx = i + mod.num.length - ec.length;
        ec[i] = idx >= 0 ? mod.num[idx] : 0;
      }
      dcdata.push(dc); ecdata.push(ec);
      if (dc.length > maxDc) maxDc = dc.length;
      if (ec.length > maxEc) maxEc = ec.length;
    }
    const res = [];
    for (let i = 0; i < maxDc; i++) for (let r = 0; r < blocks.length; r++) if (i < dcdata[r].length) res.push(dcdata[r][i]);
    for (let i = 0; i < maxEc; i++) for (let r = 0; r < blocks.length; r++) if (i < ecdata[r].length) res.push(ecdata[r][i]);
    return res;
  }

  function makeMatrix(text) {
    const bytes = utf8Bytes(text);
    let version = 1;
    while (version <= 10) {
      const blocks = getBlocks(version);
      const cap = blocks.reduce((s, b) => s + b.data, 0);
      const header = version < 10 ? 2 : 3;
      if (bytes.length + header <= cap) break;
      version++;
    }
    if (version > 10) version = 10;

    const count = version * 4 + 17;
    const m = Array.from({ length: count }, () => new Array(count).fill(null));
    const placeFinder = (r, c) => {
      for (let dr = -1; dr <= 7; dr++)
        for (let dc = -1; dc <= 7; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr >= count || cc < 0 || cc >= count) continue;
          const dark = (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) ||
                       (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) ||
                       (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          m[rr][cc] = dark;
        }
    };
    placeFinder(0, 0); placeFinder(count - 7, 0); placeFinder(0, count - 7);
    const pos = ALIGN_POS[version];
    for (const r of pos) for (const c of pos) {
      if (m[r][c] !== null) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++)
        m[r + dr][c + dc] = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
    }
    for (let i = 8; i < count - 8; i++) {
      if (m[i][6] === null) m[i][6] = i % 2 === 0;
      if (m[6][i] === null) m[6][i] = i % 2 === 0;
    }
    const typeInfo = bchTypeInfo(0);
    for (let i = 0; i < 15; i++) {
      const bit = ((typeInfo >> i) & 1) === 1;
      if (i < 6) m[i][8] = bit;
      else if (i < 8) m[i + 1][8] = bit;
      else m[count - 15 + i][8] = bit;
      if (i < 8) m[8][count - i - 1] = bit;
      else if (i < 9) m[8][15 - i - 1 + 1] = bit;
      else m[8][15 - i - 1] = bit;
    }
    m[count - 8][8] = true;
    if (version >= 7) {
      const bits = bchTypeNum(version);
      for (let i = 0; i < 18; i++) {
        const mod = ((bits >> i) & 1) === 1;
        m[Math.floor(i / 3)][(i % 3) + count - 8 - 3] = mod;
        m[(i % 3) + count - 8 - 3][Math.floor(i / 3)] = mod;
      }
    }

    const codewords = createCodewords(bytes, version);
    let inc = -1, row = count - 1, bitIdx = 7, byteIdx = 0;
    for (let col = count - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      while (true) {
        for (let c = 0; c < 2; c++) {
          if (m[row][col - c] === null) {
            let dark = byteIdx < codewords.length && ((codewords[byteIdx] >>> bitIdx) & 1) === 1;
            if ((row + col - c) % 2 === 0) dark = !dark;
            m[row][col - c] = dark;
            bitIdx--;
            if (bitIdx === -1) { byteIdx++; bitIdx = 7; }
          }
        }
        row += inc;
        if (row < 0 || row >= count) { row -= inc; inc = -inc; break; }
      }
    }
    return m;
  }

  function renderToCanvas(canvas, text, size = 132) {
    if (!canvas) return;
    const matrix = makeMatrix(String(text || ""));
    const n = matrix.length;
    const quiet = 2;
    const total = n + quiet * 2;
    const scale = Math.max(2, Math.floor(size / total));
    canvas.width = total * scale;
    canvas.height = total * scale;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }

  return { renderToCanvas };
})();
