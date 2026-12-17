/* =========================================================
   DataEase — script.js
   Vanilla JavaScript: DOM, validasi form, localStorage,
   grafik SVG, tema gelap/terang, ekspor PDF (window.print)
   ========================================================= */
(function () {
  "use strict";

  /* Folder tempat script.js dimuat (dipakai untuk memuat js/vendor/xlsx.full.min.js) */
  const SCRIPT_BASE = document.currentScript && document.currentScript.src
    ? document.currentScript.src.replace(/[^\/?#]*([?#].*)?$/, "")
    : "js/";

  /* =======================================================
     1. UTILITAS
     ======================================================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;
  const MAX_DATA = 1000;

  /** Memecah teks menjadi angka. Pemisah: koma, titik koma, spasi, atau baris baru. */
  function parseList(text) {
    const tokens = String(text).split(/[\s,;]+/).filter(Boolean);
    const values = [];
    const invalid = [];
    let decimals = 0;
    tokens.forEach((t) => {
      if (NUM_RE.test(t)) {
        values.push(parseFloat(t));
        const m = t.match(/\.(\d+)$/);
        if (m) decimals = Math.max(decimals, m[1].length);
      } else {
        invalid.push(t);
      }
    });
    return { values, invalid, decimals, tokens };
  }

  /** Format angka dengan d desimal (menghindari "-0.00"). */
  function fmt(x, d = 2) {
    if (!Number.isFinite(x)) return "—";
    if (Math.abs(x) < 0.5 * Math.pow(10, -d)) x = 0;
    return x.toFixed(d);
  }
  /** Angka apa adanya (maks. 6 desimal, tanpa nol di belakang). */
  const raw = (x) => String(+Number(x).toFixed(6));
  const signed = (x, d = 3) => (x > 0 ? "+" : "") + fmt(x, d);
  const plural = (n, one) => `${n} ${one}`;

  function previewList(arr, max = 10) {
    const shown = arr.slice(0, max).map(raw).join(", ");
    return arr.length > max ? `${shown}, … (${arr.length} nilai)` : shown;
  }
  function badList(arr, max = 4) {
    const shown = arr.slice(0, max).map((t) => `"${t}"`).join(", ");
    return arr.length > max ? `${shown}, dan ${arr.length - max} lainnya` : shown;
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (e) {
      return new Date(ts).toString();
    }
  }
  const icon = (name) => `<span class="icon" aria-hidden="true">${name}</span>`;

  /* =======================================================
     2. PENYIMPANAN (localStorage)
     ======================================================= */
  const STORE_KEY = "dataease.riwayat.v1";
  const THEME_KEY = "dataease.tema";

  const Store = {
    all() {
      try {
        const data = JSON.parse(localStorage.getItem(STORE_KEY));
        return Array.isArray(data) ? data : [];
      } catch (e) {
        return [];
      }
    },
    write(list) {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(list));
        return true;
      } catch (e) {
        return false;
      }
    },
    add(entry) {
      const list = Store.all();
      list.unshift(entry);
      return Store.write(list) ? entry : null;
    },
    remove(id) {
      Store.write(Store.all().filter((e) => e.id !== id));
    },
    clear() {
      try {
        localStorage.removeItem(STORE_KEY);
      } catch (e) {
        /* diabaikan */
      }
    },
  };
  const newId = () => "DE-" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();

  /* =======================================================
     3. GRAFIK SVG
     ======================================================= */
  function niceTicks(min, max, count = 4) {
    if (min === max) {
      min -= 1;
      max += 1;
    }
    const rawStep = (max - min) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const n = rawStep / mag;
    const step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
    const start = Math.floor(min / step + 1e-9) * step;
    const end = Math.ceil(max / step - 1e-9) * step;
    const ticks = [];
    for (let v = start; v <= end + step / 2; v += step) ticks.push(+v.toPrecision(12));
    return ticks;
  }
  const tickLabel = (v) => String(+v.toFixed(6));
  let clipCounter = 0;

  function svgWrap(w, h, label, inner) {
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
  }

  /** Diagram batang data tunggal (diurutkan naik), modus disorot, garis rata-rata. */
  function barChart(res, w) {
    const H = 230;
    const m = { t: 18, r: 14, b: 30, l: 46 };
    const pw = w - m.l - m.r;
    const ph = H - m.t - m.b;
    const data = res.sorted;
    const n = data.length;
    const ticks = niceTicks(Math.min(0, res.min), Math.max(0, res.max));
    const t0 = ticks[0];
    const t1 = ticks[ticks.length - 1];
    const y = (v) => m.t + ph * (1 - (v - t0) / (t1 - t0));
    const slot = pw / n;
    const bw = Math.min(40, slot * 0.72);
    const every = Math.max(1, Math.ceil(24 / slot));
    let s = "";
    ticks.forEach((t) => {
      s += `<line class="grid-line" x1="${m.l}" x2="${w - m.r}" y1="${y(t)}" y2="${y(t)}"/>`;
      s += `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${tickLabel(t)}</text>`;
    });
    data.forEach((v, i) => {
      const cx = m.l + slot * (i + 0.5);
      const top = Math.min(y(v), y(0));
      const hgt = Math.max(1, Math.abs(y(v) - y(0)));
      const hl = res.modes.includes(v) ? " bar--hl" : "";
      s += `<rect class="bar${hl}" x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}" rx="3"><title>Data ke-${i + 1} (terurut): ${raw(v)}</title></rect>`;
      if (i % every === 0) s += `<text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle">${raw(v)}</text>`;
    });
    s += `<line class="axis-line" x1="${m.l}" x2="${w - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
    s += `<line class="mean-line" x1="${m.l}" x2="${w - m.r}" y1="${y(res.mean)}" y2="${y(res.mean)}"/>`;
    const anchorEnd = w - m.r;
    s += `<text class="mean-text" x="${anchorEnd}" y="${Math.max(y(res.mean) - 5, 11)}" text-anchor="end">Mean = ${fmt(res.mean)}</text>`;
    return svgWrap(w, H, `Diagram batang ${n} nilai data terurut dengan garis rata-rata ${fmt(res.mean)}`, s);
  }

  /** Histogram distribusi frekuensi. */
  function histogram(res, w) {
    const k = res.classes.length;
    const labels = res.classes.map((c) => `${c.lo}–${c.hi}`);
    const m = { t: 22, r: 14, b: 34, l: 42 };
    const pw = w - m.l - m.r;
    const slot = pw / k;
    const longest = Math.max(...labels.map((l) => l.length));
    const rotate = slot < longest * 6.4 + 6;
    if (rotate) m.b = 20 + longest * 4.6;
    const H = 230 + (rotate ? m.b - 34 : 0);
    const ph = H - m.t - m.b;
    const maxF = Math.max(...res.classes.map((c) => c.f));
    const ticks = niceTicks(0, maxF);
    const t1 = ticks[ticks.length - 1];
    const y = (v) => m.t + ph * (1 - v / t1);
    let s = "";
    ticks.forEach((t) => {
      if (!Number.isInteger(t)) return;
      s += `<line class="grid-line" x1="${m.l}" x2="${w - m.r}" y1="${y(t)}" y2="${y(t)}"/>`;
      s += `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
    });
    res.classes.forEach((c, i) => {
      const x = m.l + slot * i;
      const bw = slot * 0.94;
      const top = y(c.f);
      const hl = c.f === maxF ? " bar--hl" : "";
      s += `<rect class="bar${hl}" x="${(x + (slot - bw) / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, y(0) - top).toFixed(1)}" rx="2"><title>Kelas ${labels[i]}: f = ${c.f} (${fmt(c.pct, 1)}%)</title></rect>`;
      s += `<text class="bar-label" x="${(x + slot / 2).toFixed(1)}" y="${(top - 6).toFixed(1)}" text-anchor="middle">${c.f}</text>`;
      const lx = x + slot / 2;
      s += rotate
        ? `<text x="${lx.toFixed(1)}" y="${y(0) + 14}" text-anchor="end" transform="rotate(-40 ${lx.toFixed(1)} ${y(0) + 14})">${labels[i]}</text>`
        : `<text x="${lx.toFixed(1)}" y="${y(0) + 16}" text-anchor="middle">${labels[i]}</text>`;
    });
    s += `<line class="axis-line" x1="${m.l}" x2="${w - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
    s += `<text class="axis-title" x="12" y="${m.t - 8}" text-anchor="start">f</text>`;
    return svgWrap(w, H, `Histogram ${k} kelas; frekuensi tertinggi ${maxF}`, s);
  }

  /** Scatter plot + garis regresi. */
  function scatter(res, w) {
    const H = 280;
    const m = { t: 16, r: 18, b: 44, l: 52 };
    const pw = w - m.l - m.r;
    const ph = H - m.t - m.b;
    const xt = niceTicks(Math.min(...res.xs), Math.max(...res.xs));
    const yt = niceTicks(Math.min(...res.ys), Math.max(...res.ys));
    const x0 = xt[0], x1 = xt[xt.length - 1], y0 = yt[0], y1 = yt[yt.length - 1];
    const X = (v) => m.l + pw * ((v - x0) / (x1 - x0));
    const Y = (v) => m.t + ph * (1 - (v - y0) / (y1 - y0));
    const id = "clip" + ++clipCounter;
    const xEvery = Math.max(1, Math.ceil(xt.length / Math.max(2, Math.floor(pw / 56))));
    let s = `<defs><clipPath id="${id}"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath></defs>`;
    yt.forEach((t) => {
      s += `<line class="grid-line" x1="${m.l}" x2="${w - m.r}" y1="${Y(t)}" y2="${Y(t)}"/>`;
      s += `<text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${tickLabel(t)}</text>`;
    });
    xt.forEach((t, i) => {
      s += `<line class="grid-line" x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${m.t + ph}"/>`;
      if (i % xEvery === 0) s += `<text x="${X(t)}" y="${m.t + ph + 16}" text-anchor="middle">${tickLabel(t)}</text>`;
    });
    s += `<line class="axis-line" x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${m.t + ph}"/>`;
    s += `<line class="axis-line" x1="${m.l}" x2="${w - m.r}" y1="${m.t + ph}" y2="${m.t + ph}"/>`;
    s += `<line class="fit-line" clip-path="url(#${id})" x1="${X(x0)}" y1="${Y(res.a + res.b * x0)}" x2="${X(x1)}" y2="${Y(res.a + res.b * x1)}"/>`;
    res.xs.forEach((xv, i) => {
      s += `<circle class="dot" cx="${X(xv).toFixed(1)}" cy="${Y(res.ys[i]).toFixed(1)}" r="5.5"><title>Pasangan ${i + 1}: X = ${raw(xv)}, Y = ${raw(res.ys[i])}</title></circle>`;
    });
    s += `<text class="axis-title" x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle">Variabel X</text>`;
    s += `<text class="axis-title" transform="rotate(-90)" x="${-(m.t + ph / 2)}" y="14" text-anchor="middle">Variabel Y</text>`;
    return svgWrap(w, H, `Diagram pencar ${res.n} pasangan data X dan Y dengan r = ${fmt(res.r, 3)}`, s);
  }

  /** Mengelola penggambaran ulang grafik saat lebar kontainer berubah. */
  const Charts = (function () {
    const registry = new Map();
    const ro =
      "ResizeObserver" in window
        ? new ResizeObserver((entries) => {
            entries.forEach((e) => {
              const item = registry.get(e.target);
              const w = Math.floor(e.contentRect.width);
              if (item && w > 0 && w !== item.w) {
                item.w = w;
                e.target.innerHTML = item.draw(w);
              }
            });
          })
        : null;
    return {
      mount(root, draws) {
        $$("[data-chart]", root).forEach((el) => {
          const draw = draws[+el.dataset.chart];
          if (!draw) return;
          registry.set(el, { draw, w: 0 });
          if (ro) ro.observe(el);
          else el.innerHTML = draw(Math.max(320, el.clientWidth || 600));
        });
      },
      release(root) {
        $$("[data-chart]", root).forEach((el) => {
          if (ro) ro.unobserve(el);
          registry.delete(el);
        });
      },
      drawFixed(root, draws, w) {
        $$("[data-chart]", root).forEach((el) => {
          const draw = draws[+el.dataset.chart];
          if (draw) el.innerHTML = draw(w);
        });
      },
    };
  })();

  /* =======================================================
     4. KOMPONEN HTML HASIL
     ======================================================= */
  const metric = (label, value, cls = "") =>
    `<div class="metric"><span class="metric__label">${label}</span><span class="metric__value ${cls}">${value}</span></div>`;

  function actionButtons(opt) {
    if (!opt.actions) return "";
    return `<div class="btn-row">
      <button type="button" class="btn btn--tonal btn--sm" data-action="simpan">${icon("bookmark_add")}<span>Simpan ke Riwayat</span></button>
      <button type="button" class="btn btn--dark btn--sm" data-action="pdf">${icon("picture_as_pdf")}<span>Ekspor PDF</span></button>
    </div>`;
  }
  const tableCard = (title, table, opt = {}) =>
    `<div class="card card--flush"><div class="card__head"><h3 class="title-md">${title}</h3>${actionButtons(opt)}</div><div class="table-wrap">${table}</div></div>`;
  const chartCard = (title, idx, legend = "") =>
    `<div class="card"><h3 class="title-md" style="margin-bottom:8px">${title}</h3><div class="chart" data-chart="${idx}"></div>${legend}</div>`;
  const noteCard = (title, paragraphs, cls = "") =>
    `<div class="note ${cls}"><h3 class="title-md">${title}</h3>${paragraphs.map((p) => `<p>${p}</p>`).join("")}</div>`;
  const kvRow = (k, v) => `<tr><td>${k}</td><td class="num">${v}</td></tr>`;
  const kvTable = (rows) =>
    `<table class="data-table"><thead><tr><th scope="col">Ukuran Statistika</th><th scope="col" class="num">Hasil</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;

  /* =======================================================
     5. MODUL KALKULATOR
     Setiap tipe: label, ikon, halaman, readForm(), view()
     view() mengembalikan { errors } atau { html, draws, summary, echo }
     ======================================================= */

  /* ---------- 5a. Statistika Deskriptif ---------- */
  function computeDesk(values, mode) {
    const n = values.length;
    const sorted = [...values].sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);
    const mean = sum / n;
    const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    const freq = new Map();
    sorted.forEach((v) => freq.set(v, (freq.get(v) || 0) + 1));
    let maxF = 0;
    freq.forEach((f) => {
      if (f > maxF) maxF = f;
    });
    const modes = maxF > 1 ? [...freq].filter(([, f]) => f === maxF).map(([v]) => v) : [];
    const min = sorted[0];
    const max = sorted[n - 1];
    const ss = values.reduce((a, v) => a + (v - mean) * (v - mean), 0);
    const div = mode === "sampel" ? n - 1 : n;
    const variance = div > 0 ? ss / div : NaN;
    return { n, sorted, sum, mean, median, modes, modeFreq: maxF, min, max, range: max - min, variance, sd: Math.sqrt(variance), mode, freq };
  }

  function viewDesk(input, params, opt) {
    const p = parseList(input);
    const errors = [];
    if (!String(input).trim()) errors.push("Data masih kosong. Masukkan minimal 1 angka, dipisahkan koma atau baris baru.");
    else {
      if (p.invalid.length) errors.push(`Ada nilai yang bukan angka: ${esc(badList(p.invalid))}. Gunakan titik (.) sebagai tanda desimal, misalnya 3.5.`);
      if (p.values.length > MAX_DATA) errors.push(`Jumlah data melebihi batas ${MAX_DATA}. Kurangi jumlah data Anda.`);
    }
    if (errors.length) return { errors };

    const mode = params.mode === "populasi" ? "populasi" : "sampel";
    const r = computeDesk(p.values, mode);
    const lbl = mode === "sampel" ? "Sampel" : "Populasi";
    const sym = mode === "sampel" ? "s" : "σ";
    const modeText = r.modes.length ? `${r.modes.map(raw).join(", ")} (${r.modeFreq}×)` : "Tidak ada modus";
    const undefinedText = "Tidak terdefinisi";
    const v = (x) => (Number.isFinite(x) ? fmt(x) : undefinedText);

    const metrics = `<div class="metric-grid">${metric("Mean (Rata-rata)", fmt(r.mean))}${metric("Median", fmt(r.median))}${metric(`Std. Deviasi (${sym})`, Number.isFinite(r.sd) ? fmt(r.sd) : "—", "metric__value--accent")}</div>`;
    const table = kvTable([
      kvRow("Jumlah Data (n)", r.n),
      kvRow("Mean (Rata-rata)", fmt(r.mean)),
      kvRow("Median (Nilai Tengah)", fmt(r.median)),
      kvRow("Modus (Nilai Terbanyak)", esc(modeText)),
      kvRow("Minimum / Maksimum", `${raw(r.min)} / ${raw(r.max)}`),
      kvRow("Rentang (Range)", fmt(r.range)),
      kvRow(`Varians ${lbl} (${sym}²)`, v(r.variance)),
      kvRow(`Standar Deviasi ${lbl} (${sym})`, v(r.sd)),
    ]);

    // Interpretasi dalam bahasa sederhana
    const paras = [];
    let shape = "";
    if (r.sd > 0) {
      const diff = r.mean - r.median;
      if (Math.abs(diff) < 0.1 * r.sd) shape = ", sehingga sebaran data cukup simetris";
      else if (diff > 0) shape = ", rata-rata lebih besar dari median sehingga data condong ke kanan (ada beberapa nilai besar yang menarik rata-rata)";
      else shape = ", rata-rata lebih kecil dari median sehingga data condong ke kiri (ada beberapa nilai kecil yang menarik rata-rata)";
    }
    paras.push(`Rata-rata data adalah ${fmt(r.mean)} dengan nilai tengah (median) ${fmt(r.median)}${shape}.`);
    if (!Number.isFinite(r.sd)) paras.push("Dengan 1 data pada mode sampel, varians dan standar deviasi tidak dapat dihitung. Tambahkan data atau pilih mode populasi.");
    else if (r.sd === 0) paras.push("Standar deviasi 0 berarti seluruh data bernilai sama (tidak ada variasi).");
    else if (r.mean !== 0) {
      const cv = r.sd / Math.abs(r.mean);
      const cat = cv < 0.1 ? "rendah" : cv < 0.3 ? "sedang" : "tinggi";
      paras.push(`Standar deviasi sebesar ${fmt(r.sd)} menunjukkan tingkat variasi data tergolong ${cat} (koefisien variasi ${fmt(cv * 100, 1)}%) di sekitar rata-rata.`);
    } else paras.push(`Standar deviasi sebesar ${fmt(r.sd)} menunjukkan seberapa jauh data menyebar dari rata-rata.`);
    paras.push(`Nilai data berada pada rentang ${raw(r.min)} sampai ${raw(r.max)} (selisih ${fmt(r.range)}). ${r.modes.length ? `Nilai yang paling sering muncul: ${esc(modeText)}.` : "Tidak ada nilai yang muncul lebih dari satu kali."}`);

    let chartHtml;
    const draws = [];
    const distinct = r.freq.size;
    if (r.n <= 40) {
      draws.push((w) => barChart(r, w));
      const legend = `<div class="legend"><span><i style="background:var(--chart-1)"></i>Nilai data (terurut naik)</span>${r.modes.length ? `<span><i style="background:var(--chart-2)"></i>Modus</span>` : ""}<span><i style="background:var(--chart-3)"></i>Garis rata-rata</span></div>`;
      chartHtml = chartCard("Visualisasi Data (Diagram Batang)", 0, legend);
    } else {
      chartHtml = `<div class="note"><h3 class="title-md">Visualisasi Data</h3><p>Diagram batang hanya ditampilkan untuk maksimal 40 data (data Anda: ${r.n}, ${distinct} nilai berbeda). Gunakan kalkulator <a href="frekuensi.html">Distribusi Frekuensi</a> untuk melihat data besar dalam bentuk histogram.</p></div>`;
    }

    return {
      errors: [],
      html: metrics + tableCard(`Tabel Hasil Perhitungan (n = ${r.n})`, table, opt) + chartHtml + noteCard("Interpretasi Hasil", paras),
      draws,
      summary: `n = ${r.n} • Mean: ${fmt(r.mean)} • Median: ${fmt(r.median)} • ${Number.isFinite(r.sd) ? `Std. Deviasi: ${fmt(r.sd)}` : "Std. Deviasi: —"} (${lbl})`,
      preview: `Input: ${previewList(p.values)}`,
      echo: `Data (${lbl}): <code>${esc(previewList(p.values, 60))}</code>`,
    };
  }

  /* ---------- 5b. Distribusi Frekuensi ---------- */
  function computeFreq(values, decimals, kMode, kManual) {
    const n = values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;
    const kSturgesRaw = 1 + 3.322 * Math.log10(n);
    const k = kMode === "manual" ? kManual : Math.max(2, Math.round(kSturgesRaw));
    const unit = Math.pow(10, -decimals);
    // Panjang interval dibulatkan ke atas pada satuan data, agar kelas terakhir menutup nilai maksimum
    const i = Math.ceil((range + unit) / k / unit - 1e-9) * unit;
    const d = decimals;
    const classes = [];
    for (let j = 0; j < k; j++) {
      const lo = min + j * i;
      classes.push({ no: j + 1, lo: lo.toFixed(d), hi: (lo + i - unit).toFixed(d), f: 0, fk: 0, pct: 0 });
    }
    values.forEach((v) => {
      const idx = Math.min(k - 1, Math.floor((v - min) / i + 1e-9));
      classes[idx].f++;
    });
    let cum = 0;
    classes.forEach((c) => {
      cum += c.f;
      c.fk = cum;
      c.pct = (c.f / n) * 100;
    });
    return { n, min, max, range, k, kSturgesRaw, kMode, i, d, classes };
  }

  function viewFreq(input, params, opt) {
    const p = parseList(input);
    const errors = [];
    if (!String(input).trim()) errors.push("Data masih kosong. Masukkan minimal 2 angka, dipisahkan koma atau baris baru.");
    else {
      if (p.invalid.length) errors.push(`Ada nilai yang bukan angka: ${esc(badList(p.invalid))}. Gunakan titik (.) sebagai tanda desimal.`);
      else if (p.values.length < 2) errors.push("Distribusi frekuensi memerlukan minimal 2 data.");
      else if (p.values.length > MAX_DATA) errors.push(`Jumlah data melebihi batas ${MAX_DATA}.`);
      else if (Math.min(...p.values) === Math.max(...p.values)) errors.push("Semua data bernilai sama (rentang = 0), sehingga tidak dapat dikelompokkan ke dalam beberapa kelas.");
    }
    const kMode = params.kMode === "manual" ? "manual" : "auto";
    let kManual = NaN;
    let kBad = false;
    if (kMode === "manual") {
      const txt = String(params.k ?? "").trim();
      kManual = Number(txt);
      if (!txt) { errors.push("Jumlah kelas manual belum diisi. Masukkan bilangan bulat 2–20."); kBad = true; }
      else if (!Number.isInteger(kManual) || kManual < 2 || kManual > 20) { errors.push("Jumlah kelas manual harus bilangan bulat antara 2 dan 20."); kBad = true; }
      else if (!errors.length && p.values.length >= 2 && kManual > p.values.length) { errors.push(`Jumlah kelas (${kManual}) tidak boleh melebihi jumlah data (${p.values.length}).`); kBad = true; }
    }
    if (errors.length) return { errors, field: kBad ? "k" : undefined };

    const r = computeFreq(p.values, p.decimals, kMode, kManual);
    const maxF = Math.max(...r.classes.map((c) => c.f));
    const top = r.classes.filter((c) => c.f === maxF);
    const metrics = `<div class="metric-grid">${metric("Jumlah Data (n)", r.n)}${metric("Minimum", raw(r.min))}${metric("Maksimum", raw(r.max))}${metric("Rentang", raw(r.range))}${metric("Jumlah Kelas (k)", r.k, "metric__value--accent")}${metric("Interval (i)", raw(r.i), "metric__value--accent")}</div>`;
    const rows = r.classes
      .map((c) => `<tr class="${c.f === maxF ? "row-hl" : ""}"><td class="num">${c.no}</td><td class="num">${c.lo} – ${c.hi}</td><td class="num">${c.f}</td><td class="num">${c.fk}</td><td class="num">${fmt(c.pct, 1)}%</td></tr>`)
      .join("");
    const table = `<table class="data-table"><thead><tr><th scope="col" class="num">No</th><th scope="col" class="num">Interval Kelas</th><th scope="col" class="num">Frekuensi (f)</th><th scope="col" class="num">Frek. Kumulatif (fk)</th><th scope="col" class="num">Persentase</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="2">Total</td><td class="num">${r.n}</td><td class="num">${r.n}</td><td class="num">100.0%</td></tr></tfoot></table>`;

    const how =
      r.kMode === "auto"
        ? `Jumlah kelas dihitung dengan aturan Sturges: k = 1 + 3,322 × log₁₀(${r.n}) = ${fmt(r.kSturgesRaw).replace(".", ",")}, dibulatkan menjadi ${r.k} kelas.`
        : `Jumlah kelas ditentukan manual sebanyak ${r.k} kelas.`;
    const paras = [
      `${how} Panjang interval ${raw(r.i)} diperoleh dari (rentang + satuan data) ÷ k yang dibulatkan ke atas, sehingga seluruh data tercakup dan tidak ada kelas yang tumpang tindih.`,
      `Dari ${r.n} data dengan rentang ${raw(r.range)}, frekuensi tertinggi berada pada kelas ${top.map((c) => `${c.lo}–${c.hi}`).join(" dan ")} sebanyak ${maxF} data (${fmt(top[0].pct, 1)}%${top.length > 1 ? " masing-masing" : ""}). ${
        top.length === 1 && (top[0].no === 1 || top[0].no === r.k) ? `Data cenderung menumpuk di ${top[0].no === 1 ? "nilai rendah" : "nilai tinggi"}.` : "Data cenderung terkonsentrasi di bagian tengah sebaran."
      }`,
    ];
    const draws = [(w) => histogram(r, w)];
    return {
      errors: [],
      html: metrics + tableCard(`Tabel Distribusi Frekuensi (${r.k} Kelas)`, table, opt) + chartCard("Histogram Distribusi Frekuensi", 0, `<div class="legend"><span><i style="background:var(--chart-1)"></i>Frekuensi kelas</span><span><i style="background:var(--chart-2)"></i>Kelas dengan frekuensi tertinggi</span></div>`) + noteCard("Interpretasi Hasil", paras),
      draws,
      summary: `n = ${r.n} • ${r.k} Kelas (${r.kMode === "auto" ? "Sturges" : "Manual"}) • Rentang: ${raw(r.range)} • Panjang Interval: ${raw(r.i)}`,
      preview: `Input: ${previewList(p.values)}`,
      echo: `Data: <code>${esc(previewList(p.values, 60))}</code>`,
    };
  }

  /* ---------- 5c. Korelasi Pearson ---------- */
  function computePearson(xs, ys) {
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx, dy = ys[i] - my;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    if (sxx === 0 || syy === 0) return { zero: sxx === 0 ? "X" : "Y" };
    const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
    const b = sxy / sxx;
    return { n, xs, ys, mx, my, r, r2: r * r, b, a: my - b * mx };
  }
  const strengthOf = (r) => {
    const a = Math.abs(r);
    return a < 0.2 ? "Sangat Lemah" : a < 0.4 ? "Lemah" : a < 0.6 ? "Sedang" : a < 0.8 ? "Kuat" : "Sangat Kuat";
  };

  function viewKorel(input, params, opt) {
    const rows = input.rows || [];
    const errors = [];
    const badCells = [];
    const xs = [], ys = [], pairs = [];
    rows.forEach((row, idx) => {
      const sx = String(row.x ?? "").trim();
      const sy = String(row.y ?? "").trim();
      if (!sx && !sy) return;
      const no = idx + 1;
      let ok = true;
      if (!sx) { errors.push(`Baris ${no}: nilai X masih kosong.`); badCells.push([idx, "x"]); ok = false; }
      else if (!NUM_RE.test(sx)) { errors.push(`Baris ${no}: nilai X "${esc(sx)}" bukan angka yang valid.`); badCells.push([idx, "x"]); ok = false; }
      if (!sy) { errors.push(`Baris ${no}: nilai Y masih kosong.`); badCells.push([idx, "y"]); ok = false; }
      else if (!NUM_RE.test(sy)) { errors.push(`Baris ${no}: nilai Y "${esc(sy)}" bukan angka yang valid.`); badCells.push([idx, "y"]); ok = false; }
      if (ok) { xs.push(parseFloat(sx)); ys.push(parseFloat(sy)); pairs.push({ x: sx, y: sy }); }
    });
    if (!errors.length && xs.length < 2) errors.push(`Korelasi memerlukan minimal 2 pasangan data X dan Y (saat ini ${xs.length} pasangan terisi).`);
    if (!errors.length && xs.length > 200) errors.push("Jumlah pasangan melebihi batas 200.");
    let r;
    if (!errors.length) {
      r = computePearson(xs, ys);
      if (r.zero) errors.push(`Semua nilai ${r.zero} sama (varians = 0), sehingga koefisien korelasi tidak dapat dihitung. Variasikan nilai ${r.zero}.`);
    }
    if (errors.length) return { errors, badCells };

    const arah = Math.abs(r.r) < 0.1 ? "Tidak Ada" : r.r > 0 ? "Positif (Searah)" : "Negatif (Berlawanan)";
    const kuat = strengthOf(r.r);
    const metrics = `<div class="metric-grid">${metric("Koefisien Pearson (r)", signed(r.r), "metric__value--accent")}${metric("Arah Hubungan", arah, "metric__value--text")}${metric("Kekuatan Hubungan", kuat, "metric__value--text")}</div>`;
    const rowsHtml = xs.map((x, i) => `<tr><td class="num">${i + 1}</td><td class="num">${raw(x)}</td><td class="num">${raw(ys[i])}</td></tr>`).join("");
    const pairTable = `<table class="data-table"><thead><tr><th scope="col" class="num">No</th><th scope="col" class="num">Variabel X</th><th scope="col" class="num">Variabel Y</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
    const detail = kvTable([
      kvRow("Jumlah Pasangan (n)", r.n),
      kvRow("Rata-rata X / Y", `${fmt(r.mx)} / ${fmt(r.my)}`),
      kvRow("Koefisien Determinasi (r²)", fmt(r.r2, 3)),
      kvRow("Persamaan Garis (ŷ = a + bx)", `${fmt(r.a)} ${r.b < 0 ? "−" : "+"} ${fmt(Math.abs(r.b))}x`),
    ]);
    let arti;
    if (Math.abs(r.r) < 0.1) arti = `Nilai r = ${signed(r.r)} menunjukkan hampir tidak ada hubungan linear antara X dan Y: perubahan X tidak diikuti pola perubahan Y yang jelas.`;
    else if (r.r > 0) arti = `Nilai r = ${signed(r.r)} menunjukkan hubungan linear positif yang ${kuat.toLowerCase()}: semakin tinggi nilai X, nilai Y cenderung ikut meningkat.`;
    else arti = `Nilai r = ${signed(r.r)} menunjukkan hubungan linear negatif yang ${kuat.toLowerCase()}: semakin tinggi nilai X, nilai Y cenderung menurun.`;
    const paras = [arti, `Koefisien determinasi r² = ${fmt(r.r2, 3)} berarti sekitar ${fmt(r.r2 * 100, 1)}% variasi Y dapat dijelaskan oleh hubungan linearnya dengan X.`];
    const draws = [(w) => scatter(r, w)];
    return {
      errors: [],
      badCells: [],
      html:
        metrics +
        tableCard(`Ringkasan Pasangan Data (n = ${r.n})`, pairTable, opt) +
        `<div class="card card--flush"><div class="card__head"><h3 class="title-md">Rincian Perhitungan</h3></div><div class="table-wrap">${detail}</div></div>` +
        chartCard("Diagram Pencar (Scatter Plot X vs Y)", 0, `<div class="legend"><span><i style="background:var(--chart-2)"></i>Pasangan data</span><span><i style="background:var(--chart-1)"></i>Garis regresi linear</span></div>`) +
        noteCard("Interpretasi Hasil", paras) +
        noteCard(`${icon("warning")} Catatan Penting`, ["Korelasi yang kuat tidak selalu menunjukkan hubungan sebab-akibat antara kedua variabel. Bisa saja ada faktor ketiga yang memengaruhi keduanya."], "note--warn"),
      draws,
      summary: `n = ${r.n} Pasangan • r = ${signed(r.r)} • ${arah.split(" ")[0]} ${kuat}`,
      preview: `X: [${previewList(xs, 8)}] • Y: [${previewList(ys, 8)}]`,
      echo: `Pasangan data: <code>${esc(pairs.slice(0, 30).map((q) => `(${q.x}, ${q.y})`).join(" "))}${pairs.length > 30 ? " …" : ""}</code>`,
      normalizedInput: { rows: pairs },
    };
  }

  const TYPES = {
    deskriptif: { label: "Statistika Deskriptif", icon: "analytics", page: "deskriptif.html", view: viewDesk },
    frekuensi: { label: "Distribusi Frekuensi", icon: "bar_chart", page: "frekuensi.html", view: viewFreq },
    korelasi: { label: "Korelasi Pearson", icon: "scatter_plot", page: "korelasi.html", view: viewKorel },
  };

  const SAMPLES = {
    deskriptif: "72, 78, 80, 82, 85, 85, 88, 90, 92, 95",
    frekuensi: "52, 55, 58, 60, 62, 65, 67, 68, 70, 72, 74, 75, 77, 79, 81, 83, 85, 88, 90, 94",
    korelasi: [[2, 65], [3, 70], [4, 75], [5, 82], [6, 88], [7, 92]],
  };

  /* =======================================================
     6. UI UMUM: tema, navigasi, toast, dialog, cetak
     ======================================================= */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = $("#theme-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", String(theme === "dark"));
      btn.setAttribute("aria-label", theme === "dark" ? "Beralih ke tema terang" : "Beralih ke tema gelap");
      $(".icon", btn).textContent = theme === "dark" ? "light_mode" : "dark_mode";
    }
  }
  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* diabaikan */ }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
    const btn = $("#theme-toggle");
    if (btn)
      btn.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* diabaikan */ }
      });
  }
  function initNav() {
    const toggle = $("#nav-toggle");
    const nav = $("#main-nav");
    if (!toggle || !nav) return;
    const set = (open) => {
      nav.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      $(".icon", toggle).textContent = open ? "close" : "menu";
    };
    toggle.addEventListener("click", () => set(!nav.classList.contains("is-open")));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && nav.classList.contains("is-open")) { set(false); toggle.focus(); }
    });
    window.matchMedia("(min-width: 768px)").addEventListener("change", (e) => { if (e.matches) set(false); });
  }
  function updateBadge() {
    const el = $("#nav-riwayat-count");
    if (!el) return;
    const n = Store.all().length;
    el.textContent = n > 99 ? "99+" : n;
    el.hidden = n === 0;
  }

  function toast(message, kind = "ok") {
    let host = $("#toast-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "toast-host";
      host.className = "toast-host";
      host.setAttribute("role", "status");
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }
    const t = document.createElement("div");
    t.className = "toast" + (kind === "error" ? " toast--error" : "");
    t.innerHTML = `${icon(kind === "error" ? "error" : "check_circle")}<span>${esc(message)}</span>`;
    host.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function confirmDialog(title, message, okLabel = "Hapus") {
    return new Promise((resolve) => {
      let dlg = $("#confirm-dialog");
      if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "confirm-dialog";
        dlg.className = "dialog--sm";
        dlg.setAttribute("aria-labelledby", "confirm-title");
        dlg.innerHTML = `<div class="dialog__head"><h2 class="title-md" id="confirm-title"></h2></div><div class="dialog__body"><p class="muted" id="confirm-msg"></p><div class="dialog__foot"><button type="button" class="btn btn--outline" data-v="batal">Batal</button><button type="button" class="btn btn--danger" data-v="ok"></button></div></div>`;
        document.body.appendChild(dlg);
      }
      $("#confirm-title", dlg).textContent = title;
      $("#confirm-msg", dlg).textContent = message;
      $('[data-v="ok"]', dlg).textContent = okLabel;
      const done = (val) => { dlg.close(); dlg.onclick = null; resolve(val); };
      $('[data-v="batal"]', dlg).onclick = () => done(false);
      $('[data-v="ok"]', dlg).onclick = () => done(true);
      dlg.oncancel = () => resolve(false);
      dlg.showModal();
      $('[data-v="batal"]', dlg).focus();
    });
  }

  /** Ekspor PDF: render laporan bersih ke #print-report lalu window.print(). */
  function printReport(type, input, params, createdAt) {
    const T = TYPES[type];
    const v = T.view(input, params, { actions: false });
    if (v.errors && v.errors.length) { toast("Data tidak valid, tidak dapat mengekspor.", "error"); return; }
    let host = $("#print-report");
    if (!host) {
      host = document.createElement("div");
      host.id = "print-report";
      document.body.appendChild(host);
    }
    host.innerHTML = `<header class="report-head"><div><h1>DataEase — ${esc(T.label)}</h1><p>Laporan perhitungan statistika • Data Made Easy</p></div><p>${esc(formatDate(createdAt || Date.now()))}</p></header><div class="report-body"><div class="echo">${v.echo}</div>${v.html}</div>`;
    Charts.drawFixed(host, v.draws, 680);
    const prevTheme = document.documentElement.getAttribute("data-theme");
    document.documentElement.setAttribute("data-theme", "light");
    const cleanup = () => {
      host.innerHTML = "";
      document.documentElement.setAttribute("data-theme", prevTheme || "light");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    setTimeout(() => window.print(), 50);
  }

  /* =======================================================
     7. HALAMAN KALKULATOR
     ======================================================= */
  function initCalculator(type) {
    const T = TYPES[type];
    const form = $("#calc-form");
    const resultsEl = $("#hasil");
    const errBox = $("#form-errors");
    const emptyHtml = resultsEl.innerHTML;
    let current = null;
    let saved = false;

    const textarea = $("#data-input");
    const live = $("#live-count");

    /* --- pembacaan form per tipe --- */
    function readForm() {
      if (type === "korelasi") {
        const rows = $$("#pair-body tr").map((tr) => ({ x: $(".in-x", tr).value, y: $(".in-y", tr).value }));
        return { input: { rows }, params: {} };
      }
      if (type === "deskriptif") return { input: textarea.value, params: { mode: $('input[name="mode"]:checked', form).value } };
      return { input: textarea.value, params: { kMode: $('input[name="kmode"]:checked', form).value, k: $("#k-manual").value } };
    }

    /* --- status error --- */
    function clearInvalid() {
      $$("[aria-invalid]", form).forEach((el) => el.removeAttribute("aria-invalid"));
      errBox.hidden = true;
      errBox.innerHTML = "";
    }
    function showErrors(v) {
      clearInvalid();
      errBox.innerHTML = `${icon("error")}<div><p>Periksa kembali input Anda:</p><ul>${v.errors.map((e) => `<li>${e}</li>`).join("")}</ul></div>`;
      errBox.hidden = false;
      if (textarea) textarea.setAttribute("aria-invalid", "true");
      if (v.field === "k") $("#k-manual").setAttribute("aria-invalid", "true");
      (v.badCells || []).forEach(([idx, f]) => {
        const tr = $$("#pair-body tr")[idx];
        if (tr) $(".in-" + f, tr).setAttribute("aria-invalid", "true");
      });
      errBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    function showEmpty() {
      Charts.release(resultsEl);
      resultsEl.innerHTML = emptyHtml;
      resultsEl.classList.remove("is-new");
      current = null;
    }

    /* --- hitung --- */
    function run() {
      const { input, params } = readForm();
      const v = T.view(input, params, { actions: true });
      if (v.errors.length) {
        showErrors(v);
        showEmpty();
        return;
      }
      clearInvalid();
      Charts.release(resultsEl);
      resultsEl.innerHTML = v.html;
      resultsEl.classList.remove("is-new");
      void resultsEl.offsetWidth;
      resultsEl.classList.add("is-new");
      Charts.mount(resultsEl, v.draws);
      current = { type, input: v.normalizedInput || input, params, summary: v.summary, preview: v.preview };
      saved = false;
      if (window.matchMedia("(max-width: 1023px)").matches) resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    form.addEventListener("submit", (e) => { e.preventDefault(); run(); });

    resultsEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn || !current) return;
      if (btn.dataset.action === "simpan") {
        if (saved) { toast("Hasil ini sudah tersimpan di riwayat."); return; }
        const entry = Store.add({ id: newId(), type, createdAt: Date.now(), input: current.input, params: current.params, summary: current.summary, preview: current.preview });
        if (!entry) { toast("Gagal menyimpan: penyimpanan browser penuh atau dinonaktifkan.", "error"); return; }
        saved = true;
        btn.disabled = true;
        btn.innerHTML = `${icon("check")}<span>Tersimpan</span>`;
        updateBadge();
        toast("Hasil disimpan ke riwayat.");
      } else if (btn.dataset.action === "pdf") {
        printReport(type, current.input, current.params);
      }
    });

    /* --- reset & contoh data --- */
    $("#btn-reset").addEventListener("click", () => {
      form.reset();
      if (upload) upload.clear();
      if (type === "korelasi") buildPairRows(2);
      clearInvalid();
      showEmpty();
      updateLive();
      syncKMode();
      const first = textarea || $(".in-x");
      if (first) first.focus();
    });
    $("#btn-sample").addEventListener("click", () => {
      if (upload) upload.clear();
      if (type === "korelasi") {
        buildPairRows(0);
        SAMPLES.korelasi.forEach(([x, y]) => addPairRow(x, y));
      } else textarea.value = SAMPLES[type];
      updateLive();
      run();
    });

    /* --- penghitung data langsung (deskriptif & frekuensi) --- */
    function updateLive() {
      if (!live) return;
      const p = parseList(textarea.value);
      let html = `<span>Terbaca: <strong>${p.values.length}</strong> angka</span>`;
      if (p.invalid.length) html += `<span class="is-bad">${p.invalid.length} nilai bukan angka: ${esc(badList(p.invalid, 2))}</span>`;
      live.innerHTML = html;
    }
    if (textarea) {
      textarea.addEventListener("input", () => {
        textarea.removeAttribute("aria-invalid");
        updateLive();
      });
      textarea.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); }
      });
      updateLive();
    }

    /* --- opsi kelas manual (frekuensi) --- */
    function syncKMode() {
      const kInput = $("#k-manual");
      if (!kInput) return;
      const manual = $('input[name="kmode"]:checked', form).value === "manual";
      kInput.disabled = !manual;
      if (!manual) { kInput.value = ""; kInput.removeAttribute("aria-invalid"); }
    }
    if (type === "frekuensi") {
      $$('input[name="kmode"]', form).forEach((r) => r.addEventListener("change", () => { syncKMode(); if ($("#k-manual") && !$("#k-manual").disabled) $("#k-manual").focus(); }));
      syncKMode();
    }

    /* --- tabel pasangan X-Y dinamis (korelasi) --- */
    function pairRowHtml(no, x = "", y = "") {
      return `<tr><td class="col-no">${no}</td>
        <td><input class="input in-x" inputmode="decimal" autocomplete="off" aria-label="Nilai X baris ${no}" value="${esc(x)}" /></td>
        <td><input class="input in-y" inputmode="decimal" autocomplete="off" aria-label="Nilai Y baris ${no}" value="${esc(y)}" /></td>
        <td class="col-act"><button type="button" class="icon-btn btn-del" aria-label="Hapus baris ${no}" style="color:var(--error)">${icon("delete")}</button></td></tr>`;
    }
    function renumber() {
      $$("#pair-body tr").forEach((tr, i) => {
        $(".col-no", tr).textContent = i + 1;
        $(".in-x", tr).setAttribute("aria-label", `Nilai X baris ${i + 1}`);
        $(".in-y", tr).setAttribute("aria-label", `Nilai Y baris ${i + 1}`);
        $(".btn-del", tr).setAttribute("aria-label", `Hapus baris ${i + 1}`);
      });
      const count = $$("#pair-body tr").length;
      $$(".btn-del").forEach((b) => (b.disabled = count <= 2));
      const c = $("#pair-count");
      if (c) c.textContent = count;
    }
    function addPairRow(x = "", y = "") {
      const body = $("#pair-body");
      body.insertAdjacentHTML("beforeend", pairRowHtml(body.children.length + 1, x, y));
      renumber();
      return body.lastElementChild;
    }
    function buildPairRows(n) {
      $("#pair-body").innerHTML = "";
      for (let i = 0; i < n; i++) addPairRow();
    }
    if (type === "korelasi") {
      buildPairRows(6);
      $("#btn-add-row").addEventListener("click", () => {
        if ($$("#pair-body tr").length >= 200) { toast("Maksimal 200 baris.", "error"); return; }
        const tr = addPairRow();
        $(".in-x", tr).focus();
        tr.scrollIntoView({ block: "nearest" });
      });
      $("#pair-body").addEventListener("click", (e) => {
        const del = e.target.closest(".btn-del");
        if (!del) return;
        if ($$("#pair-body tr").length <= 2) { toast("Minimal 2 baris pasangan data.", "error"); return; }
        del.closest("tr").remove();
        renumber();
      });
      $("#pair-body").addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));
      $("#pair-body").addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || !e.target.classList.contains("input")) return;
        e.preventDefault();
        const inputs = $$("#pair-body .input");
        const next = inputs[inputs.indexOf(e.target) + 1];
        if (next) next.focus();
        else $("#btn-add-row").click();
      });
    }

    /* --- unggah berkas CSV / Excel --- */
    const upload = initUpload(type, {
      fillSingle(list) {
        textarea.value = list.join("\n");
        textarea.removeAttribute("aria-invalid");
        updateLive();
      },
      fillPairs(pairs) {
        buildPairRows(0);
        pairs.forEach(([x, y]) => addPairRow(x, y));
      },
      after: run,
    });
  }

  /* =======================================================
     7b. UNGGAH BERKAS (CSV / TSV / XLSX / XLS)
     CSV dibaca dengan parser sendiri (tanpa pustaka). Excel dibaca
     dengan SheetJS (js/vendor/xlsx.full.min.js) yang baru dimuat saat dibutuhkan.
     ======================================================= */
  const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
  const UPLOAD_MAX_ROWS = 20000;
  const MAX_PAIRS = 200;
  const EXCEL_EXT = /\.(xlsx|xlsm|xls|ods)$/i;
  const TEXT_EXT = /\.(csv|tsv|txt)$/i;

  let xlsxPromise = null;
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxPromise) {
      xlsxPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = SCRIPT_BASE + "vendor/xlsx.full.min.js";
        s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error("xlsx-missing")));
        s.onerror = () => { xlsxPromise = null; reject(new Error("xlsx-load")); };
        document.head.appendChild(s);
      });
    }
    return xlsxPromise;
  }

  function readBuffer(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error("read"));
      fr.readAsArrayBuffer(file);
    });
  }

  /** Teks dari byte: UTF-8 (BOM dibuang), UTF-16, atau Windows-1252 sebagai cadangan. */
  function decodeText(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(b).replace(/^\uFEFF/, "");
    } catch (e) {
      return new TextDecoder("windows-1252").decode(b);
    }
  }

  /** Mendeteksi pemisah kolom: titik koma, tab, koma, atau garis tegak. */
  function detectDelimiter(text) {
    const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim()).slice(0, 6);
    if (!lines.length) return null;
    const cands = [";", "\t", ",", "|"];
    const counts = cands.map((d) => lines.map((l) => l.split(d).length - 1));
    for (let i = 0; i < cands.length; i++) {
      if (counts[i][0] > 0 && counts[i].every((n) => n === counts[i][0])) return cands[i];
    }
    let best = null, max = 0;
    cands.forEach((d, i) => { if (counts[i][0] > max) { max = counts[i][0]; best = d; } });
    return best;
  }

  /** Parser CSV (mendukung tanda kutip, kutip ganda, dan baris baru dalam sel). */
  function csvRows(text, delim) {
    const D = delim || "\u0000";
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else cell += c;
      } else if (c === '"' && cell.trim() === "") { q = true; cell = ""; }
      else if (c === D) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
        if (rows.length > UPLOAD_MAX_ROWS) return rows;
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  /** Mengubah sel (angka atau teks) menjadi angka, atau null bila bukan angka. */
  function toNumber(v) {
    if (typeof v === "number") return Number.isFinite(v) ? +v.toPrecision(15) : null;
    if (v === null || v === undefined) return null;
    let s = String(v).replace(/[\s\u00a0]/g, "");
    if (!s) return null;
    if (/^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); // 1.234,56
    else if (/^[+-]?\d{1,3}(,\d{3})+\.\d+$/.test(s) || /^[+-]?\d{1,3}(,\d{3}){2,}$/.test(s)) s = s.replace(/,/g, ""); // 1,234.56
    else if (/^[+-]?\d+,\d+$/.test(s)) s = s.replace(",", "."); // 72,5
    return NUM_RE.test(s) ? +parseFloat(s).toPrecision(15) : null;
  }
  const isBlank = (v) => v === null || v === undefined || String(v).trim() === "";

  function colLetter(i) {
    let s = "";
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  /** Baris mentah -> tabel kolom (judul terdeteksi otomatis, kolom angka ditandai). */
  function buildTable(rawRows) {
    let rows = rawRows.map((r) => r.slice());
    rows = rows.filter((r) => r.some((c) => !isBlank(c)));
    if (!rows.length) return null;
    const width = Math.max(...rows.map((r) => r.length));
    const first = rows[0];
    const hasHeader = first.some((c) => !isBlank(c) && toNumber(c) === null);
    const body = hasHeader ? rows.slice(1) : rows;
    const columns = [];
    for (let c = 0; c < width; c++) {
      let name = hasHeader && !isBlank(first[c]) ? String(first[c]).trim() : "";
      if (!name) name = "Kolom " + colLetter(c);
      const cells = body.map((r) => (r[c] === undefined ? null : r[c]));
      const nums = cells.map(toNumber);
      const filled = cells.filter((x) => !isBlank(x)).length;
      const numeric = nums.filter((x) => x !== null).length;
      columns.push({
        name, nums, numeric,
        skipped: filled - numeric,
        isNumeric: numeric > 0 && numeric >= filled * 0.5,
      });
    }
    return { columns, rowCount: body.length, hasHeader };
  }

  /** Berkas -> { sheets: [{ name, table }] }. Melempar Error berkode untuk pesan ramah. */
  async function parseUpload(file) {
    const name = file.name || "";
    if (!file.size) throw new Error("empty");
    if (file.size > UPLOAD_MAX_BYTES) throw new Error("big");
    const buf = await readBuffer(file);
    const head = new Uint8Array(buf.slice(0, 8));
    const isZip = head[0] === 0x50 && head[1] === 0x4b;
    const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
    const isExcel = EXCEL_EXT.test(name) || isZip || isOle;
    if (!isExcel && !TEXT_EXT.test(name) && /\.[a-z0-9]{2,5}$/i.test(name)) throw new Error("type");
    if (isExcel) {
      /* .xlsx/.xlsm/.ods harus berupa arsip ZIP; .xls lama boleh berformat OLE atau HTML */
      if (/\.(xlsx|xlsm|ods)$/i.test(name) && !isZip) throw new Error("corrupt");
      let XLSX;
      try { XLSX = await loadXLSX(); } catch (e) { throw new Error("lib"); }
      let wb;
      try { wb = XLSX.read(buf, { type: "array", sheetRows: UPLOAD_MAX_ROWS + 1 }); } catch (e) { throw new Error("corrupt"); }
      const sheets = (wb.SheetNames || []).map((n) => {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: false });
        return { name: n, table: buildTable(rows) };
      }).filter((s) => s.table);
      if (!sheets.length) throw new Error("empty");
      return { sheets };
    }
    const text = decodeText(buf);
    if (/\u0000/.test(text.slice(0, 1000))) throw new Error("type");
    const table = buildTable(csvRows(text, detectDelimiter(text)));
    if (!table) throw new Error("empty");
    return { sheets: [{ name: "Data", table }] };
  }

  const UPLOAD_ERRORS = {
    empty: "Berkas kosong atau tidak berisi data. Pastikan ada minimal satu kolom angka.",
    big: "Ukuran berkas melebihi 5 MB. Kurangi jumlah baris atau simpan hanya kolom yang diperlukan.",
    type: "Format berkas tidak didukung. Gunakan CSV, TSV, XLSX, atau XLS.",
    lib: "Pembaca Excel gagal dimuat. Periksa koneksi internet lalu coba lagi, atau simpan berkas sebagai CSV.",
    corrupt: "Berkas Excel tidak dapat dibaca (rusak atau dilindungi kata sandi). Coba simpan ulang sebagai .xlsx atau CSV.",
    read: "Berkas tidak dapat dibaca oleh browser. Coba pilih ulang berkas tersebut.",
  };

  /**
   * Memasang panel unggah ke kalkulator.
   * api: { fillSingle(strings), fillPairs([[x,y]]), after() }
   */
  function initUpload(type, api) {
    const form = $("#calc-form");
    const anchor = type === "korelasi" ? $(".pair-wrap", form) : $("#data-input", form).closest(".field");
    if (!form || !anchor) return { clear() {} };
    const wrap = document.createElement("div");
    wrap.className = "upload";
    wrap.innerHTML = `
      <span class="field__label" id="upload-label">Atau unggah berkas data</span>
      <label class="dropzone" id="dropzone">
        <input type="file" id="file-input" class="sr-only" aria-labelledby="upload-label" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods">
        ${icon("upload_file")}
        <span class="dropzone__text"><strong>Pilih berkas</strong> atau seret ke sini<small>CSV, TSV, XLSX, XLS • maks. 5 MB</small></span>
      </label>
      <div class="upload__status" id="upload-status" role="status" aria-live="polite" hidden></div>
      <div class="upload__opts" id="upload-opts" hidden></div>
      <span class="field__hint">${type === "korelasi"
        ? "Berkas perlu memiliki minimal dua kolom angka (X dan Y). Baris pertama boleh berisi judul kolom."
        : "Angka diambil dari satu kolom. Baris pertama boleh berisi judul kolom. Desimal boleh memakai titik atau koma (untuk CSV berkoma desimal, gunakan pemisah titik koma)."}</span>`;
    anchor.insertAdjacentElement(type === "korelasi" ? "beforebegin" : "afterend", wrap);

    const input = $("#file-input", wrap);
    const zone = $("#dropzone", wrap);
    const statusEl = $("#upload-status", wrap);
    const optsEl = $("#upload-opts", wrap);
    let state = null; // { fileName, sheets, sheet, col, colX, colY }
    let token = 0;

    function setStatus(kind, html) {
      statusEl.className = "upload__status upload__status--" + kind;
      statusEl.innerHTML = `${icon(kind === "error" ? "error" : kind === "warn" ? "warning" : "check_circle")}<div>${html}</div>`;
      statusEl.hidden = false;
    }
    function clear() {
      token++;
      state = null;
      statusEl.hidden = true; statusEl.innerHTML = "";
      optsEl.hidden = true; optsEl.innerHTML = "";
      input.value = "";
    }

    const options = (cols, sel) => cols.map(({ c, i }) => `<option value="${i}"${i === sel ? " selected" : ""}>${esc(c.name)} (${c.numeric} angka)</option>`).join("");
    const select = (id, label, html) => `<div class="field"><label class="field__label" for="${id}">${label}</label><select class="input" id="${id}">${html}</select></div>`;

    function renderOpts() {
      const sh = state.sheets[state.sheet].table;
      const numCols = sh.columns.map((c, i) => ({ c, i })).filter((o) => o.c.isNumeric);
      let html = "";
      if (state.sheets.length > 1) {
        html += select("up-sheet", "Lembar kerja (sheet)", state.sheets.map((s, i) => `<option value="${i}"${i === state.sheet ? " selected" : ""}>${esc(s.name)}</option>`).join(""));
      }
      if (type === "korelasi") {
        html += select("up-x", "Kolom Variabel X", options(numCols, state.colX));
        html += select("up-y", "Kolom Variabel Y", options(numCols, state.colY));
      } else if (numCols.length > 1 || state.sheets.length > 1) {
        html += select("up-col", "Kolom data", options(numCols, state.col));
      }
      optsEl.innerHTML = html;
      optsEl.hidden = !html;
    }

    /** Pilih kolom bawaan untuk lembar yang aktif. Mengembalikan pesan galat atau "". */
    function pickDefaults() {
      const sh = state.sheets[state.sheet].table;
      const nums = sh.columns.map((c, i) => ({ c, i })).filter((o) => o.c.isNumeric);
      if (type === "korelasi") {
        if (nums.length < 2) return "Lembar ini hanya memiliki " + nums.length + " kolom angka. Korelasi membutuhkan minimal dua kolom angka (X dan Y).";
        state.colX = nums[0].i; state.colY = nums[1].i;
      } else {
        if (!nums.length) return "Tidak ada kolom angka yang ditemukan pada lembar ini.";
        state.col = nums[0].i;
      }
      return "";
    }

    function apply() {
      const sh = state.sheets[state.sheet].table;
      const src = esc(state.fileName);
      if (type === "korelasi") {
        if (state.colX === state.colY) { setStatus("error", "Kolom X dan Y tidak boleh sama. Pilih dua kolom yang berbeda."); return; }
        const cx = sh.columns[state.colX], cy = sh.columns[state.colY];
        const pairs = [];
        let skipped = 0;
        for (let i = 0; i < sh.rowCount; i++) {
          const x = cx.nums[i], y = cy.nums[i];
          if (x !== null && y !== null) pairs.push([String(x), String(y)]);
          else if (x !== null || y !== null) skipped++;
        }
        if (pairs.length < 2) { setStatus("error", "Hanya ditemukan " + pairs.length + " pasangan X–Y yang lengkap. Minimal dibutuhkan 2 pasangan."); return; }
        const used = pairs.slice(0, MAX_PAIRS);
        api.fillPairs(used);
        const notes = [];
        if (pairs.length > MAX_PAIRS) notes.push(`hanya ${MAX_PAIRS} pasangan pertama yang dipakai (batas aplikasi), ${pairs.length - MAX_PAIRS} baris sisanya diabaikan`);
        if (skipped) notes.push(`${skipped} baris diabaikan karena salah satu nilainya kosong atau bukan angka`);
        setStatus(notes.length ? "warn" : "ok", `<strong>${src}</strong>: ${used.length} pasangan dimuat dari kolom “${esc(cx.name)}” dan “${esc(cy.name)}”.${notes.length ? "<br>Catatan: " + notes.join("; ") + "." : ""}`);
      } else {
        const col = sh.columns[state.col];
        const all = col.nums.filter((x) => x !== null);
        if (!all.length) { setStatus("error", "Kolom yang dipilih tidak berisi angka."); return; }
        const used = all.slice(0, MAX_DATA);
        api.fillSingle(used.map(String));
        const notes = [];
        if (all.length > MAX_DATA) notes.push(`hanya ${MAX_DATA} angka pertama yang dipakai (batas aplikasi)`);
        if (col.skipped) notes.push(`${col.skipped} sel non-angka diabaikan`);
        setStatus(notes.length ? "warn" : "ok", `<strong>${src}</strong>: ${used.length} angka dimuat dari kolom “${esc(col.name)}”.${notes.length ? "<br>Catatan: " + notes.join("; ") + "." : ""}`);
      }
      api.after();
    }

    async function handleFile(file) {
      if (!file) return;
      const my = ++token;
      optsEl.hidden = true;
      setStatus("info", `Membaca <strong>${esc(file.name)}</strong>…`);
      try {
        const res = await parseUpload(file);
        if (my !== token) return;
        state = { fileName: file.name, sheets: res.sheets, sheet: 0 };
        let firstOk = res.sheets.findIndex((s) => { state.sheet = res.sheets.indexOf(s); return !pickDefaults(); });
        if (firstOk < 0) {
          state.sheet = 0;
          setStatus("error", pickDefaults() || "Data tidak dapat dibaca.");
          return;
        }
        state.sheet = firstOk;
        pickDefaults();
        renderOpts();
        apply();
      } catch (e) {
        if (my !== token) return;
        setStatus("error", UPLOAD_ERRORS[e && e.message] || "Berkas gagal diproses. Coba simpan ulang sebagai CSV lalu unggah kembali.");
      } finally {
        input.value = "";
      }
    }

    input.addEventListener("change", () => handleFile(input.files && input.files[0]));
    optsEl.addEventListener("change", (e) => {
      if (!state) return;
      const id = e.target.id, v = parseInt(e.target.value, 10);
      if (id === "up-sheet") {
        state.sheet = v;
        const err = pickDefaults();
        renderOpts();
        if (err) { setStatus("error", err); return; }
      } else if (id === "up-col") state.col = v;
      else if (id === "up-x") state.colX = v;
      else if (id === "up-y") state.colY = v;
      apply();
    });

    ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("is-drag"); }));
    ["dragleave", "dragend"].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove("is-drag")));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("is-drag");
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 1) toast("Hanya berkas pertama yang dipakai.");
      if (files && files.length) handleFile(files[0]);
    });
    /* Cegah browser membuka berkas bila terlepas di luar area unggah */
    ["dragover", "drop"].forEach((ev) => window.addEventListener(ev, (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf("Files") >= 0 && !zone.contains(e.target)) e.preventDefault();
    }));

    return { clear };
  }

  /* =======================================================
     8. HALAMAN RIWAYAT
     ======================================================= */
  function initRiwayat() {
    const listEl = $("#history-list");
    const countEl = $("#history-count");
    const search = $("#history-search");
    const clearBtn = $("#btn-clear-all");
    const chipsEl = $("#history-chips");
    let filter = "semua";

    function matches(e, q) {
      if (filter !== "semua" && e.type !== filter) return false;
      if (!q) return true;
      const hay = `${TYPES[e.type].label} ${e.summary} ${e.preview} ${e.id}`.toLowerCase();
      return hay.includes(q);
    }

    function render() {
      const all = Store.all().filter((e) => TYPES[e.type]);
      const q = search.value.trim().toLowerCase();
      const items = all.filter((e) => matches(e, q));
      // Chip dengan jumlah
      const counts = { semua: all.length };
      Object.keys(TYPES).forEach((k) => (counts[k] = all.filter((e) => e.type === k).length));
      $$(".chip", chipsEl).forEach((c) => {
        c.setAttribute("aria-pressed", String(c.dataset.filter === filter));
        $(".chip-n", c).textContent = counts[c.dataset.filter] ?? 0;
      });
      clearBtn.disabled = all.length === 0;
      $("#history-tools").hidden = all.length === 0;
      countEl.textContent = all.length ? `Menampilkan ${items.length} dari ${all.length} riwayat` : "";
      updateBadge();

      listEl.innerHTML = "";
      if (!all.length) {
        listEl.innerHTML = `<li><div class="empty-state">${icon("history")}<h2 class="title-md">Belum ada riwayat perhitungan</h2><p>Hitung sesuatu lalu tekan “Simpan ke Riwayat” agar hasilnya muncul di sini.</p><a class="btn" href="index.html#kalkulator">${icon("calculate")}<span>Mulai Menghitung</span></a></div></li>`;
        return;
      }
      if (!items.length) {
        listEl.innerHTML = `<li><div class="empty-state">${icon("search_off")}<h2 class="title-md">Tidak ada riwayat yang cocok</h2><p>Coba ubah kata kunci atau filter jenis kalkulator.</p></div></li>`;
        return;
      }
      items.forEach((e, i) => {
        const T = TYPES[e.type];
        const li = document.createElement("li");
        li.className = "card history-card";
        li.style.animationDelay = Math.min(i, 8) * 30 + "ms";
        li.dataset.id = e.id;
        li.innerHTML = `
          <div class="history-card__top">
            <span class="badge">${icon(T.icon)}${esc(T.label)}</span>
            <span class="history-card__time">${icon("schedule")}<time datetime="${new Date(e.createdAt).toISOString()}">${esc(formatDate(e.createdAt))}</time></span>
          </div>
          <p class="history-card__summary">${esc(e.summary)}</p>
          <p class="history-card__input">${esc(e.preview)}</p>
          <div class="history-card__actions btn-row btn-row--stack-sm">
            <button type="button" class="btn btn--tonal btn--sm" data-action="detail">${icon("visibility")}<span>Lihat Detail</span></button>
            <button type="button" class="btn btn--dark btn--sm" data-action="pdf">${icon("picture_as_pdf")}<span>Ekspor PDF</span></button>
            <button type="button" class="btn btn--danger btn--sm" data-action="hapus">${icon("delete")}<span>Hapus</span></button>
            <span class="history-card__id" style="margin-left:auto;align-self:center">${esc(e.id)}</span>
          </div>`;
        listEl.appendChild(li);
      });
    }

    /* aksi per item */
    listEl.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-action]");
      if (!btn) return;
      const id = btn.closest("[data-id]").dataset.id;
      const entry = Store.all().find((e) => e.id === id);
      if (!entry) return;
      if (btn.dataset.action === "detail") openDetail(entry, btn);
      else if (btn.dataset.action === "pdf") printReport(entry.type, entry.input, entry.params, entry.createdAt);
      else if (btn.dataset.action === "hapus") {
        if (await confirmDialog("Hapus riwayat ini?", `Riwayat ${TYPES[entry.type].label} (${entry.id}) akan dihapus permanen dari perangkat ini.`)) {
          Store.remove(id);
          render();
          toast("Riwayat dihapus.");
        }
      }
    });

    clearBtn.addEventListener("click", async () => {
      const n = Store.all().length;
      if (await confirmDialog("Hapus semua riwayat?", `${n} riwayat perhitungan akan dihapus permanen dari perangkat ini. Tindakan ini tidak dapat dibatalkan.`, "Hapus Semua")) {
        Store.clear();
        render();
        toast("Seluruh riwayat dihapus.");
      }
    });

    search.addEventListener("input", render);
    chipsEl.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      filter = chip.dataset.filter;
      render();
    });

    /* dialog detail */
    const dlg = $("#detail-dialog");
    const body = $("#detail-body");
    let opener = null;
    let currentEntry = null;
    function openDetail(entry, trigger) {
      const T = TYPES[entry.type];
      const v = T.view(entry.input, entry.params, { actions: false });
      if (v.errors.length) { toast("Data riwayat ini tidak dapat dibaca.", "error"); return; }
      currentEntry = entry;
      opener = trigger;
      Charts.release(body);
      $("#detail-title").textContent = `${T.label} — ${formatDate(entry.createdAt)}`;
      body.innerHTML = `<div class="echo">${v.echo}</div><div class="results">${v.html}</div>`;
      dlg.showModal();
      Charts.mount(body, v.draws);
    }
    $("#detail-close").addEventListener("click", () => dlg.close());
    $("#detail-pdf").addEventListener("click", () => {
      if (currentEntry) printReport(currentEntry.type, currentEntry.input, currentEntry.params, currentEntry.createdAt);
    });
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => {
      Charts.release(body);
      body.innerHTML = "";
      if (opener && document.contains(opener)) opener.focus();
    });

    window.addEventListener("storage", (e) => { if (e.key === STORE_KEY) render(); });
    render();
  }

  /* =======================================================
     9. BERANDA
     ======================================================= */
  function initBeranda() {
    // Contoh ringkasan data dihitung langsung dari modul statistika
    const sample = parseList("72, 78, 80, 82, 85, 85, 88, 90, 92, 95").values;
    const r = computeDesk(sample, "sampel");
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#demo-n", `n = ${r.n}`);
    set("#demo-mean", fmt(r.mean));
    set("#demo-sd", fmt(r.sd));
    const chart = $("#demo-chart");
    if (chart) Charts.mount(chart.parentElement, [(w) => barChart(r, w)]);

    // Riwayat terakhir
    const sec = $("#riwayat-terakhir");
    const list = Store.all().filter((e) => TYPES[e.type]).slice(0, 3);
    if (sec && list.length) {
      const ul = $("#recent-list");
      ul.innerHTML = list
        .map((e) => `<li><span class="badge">${icon(TYPES[e.type].icon)}${esc(TYPES[e.type].label)}</span><span class="mono" style="flex:1 1 240px;font-size:13px">${esc(e.summary)}</span><time class="muted" style="font-size:13px">${esc(formatDate(e.createdAt))}</time></li>`)
        .join("");
      sec.hidden = false;
    }
  }

  /* =======================================================
     10. INISIALISASI
     ======================================================= */
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initNav();
    updateBadge();
    const page = document.body.dataset.page;
    if (TYPES[page]) initCalculator(page);
    else if (page === "riwayat") initRiwayat();
    else if (page === "beranda") initBeranda();
    window.addEventListener("storage", (e) => { if (e.key === STORE_KEY) updateBadge(); });
  });
})();
