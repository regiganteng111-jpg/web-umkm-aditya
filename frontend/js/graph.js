import { escapeHtml, formatRupiah } from "./api.js";

/**
 * 3 Kotak Ringkasan Besar yang Mudah Dibaca Audiens Presentasi:
 * 1. Rute Tercepat
 * 2. Total Jarak & Ongkir
 * 3. Emisi Karbon Dihemat
 */
export function renderThreeBigSummaryCards(container, dijkstraResult) {
  if (!container || !dijkstraResult) return;
  const cleanRoute = (dijkstraResult.route_nodes || [])
    .map((n) => n.nama_hub.replace(/^Hub\s+/i, ""))
    .join(" → ");

  container.innerHTML = `
    <div class="big-summary-grid">
      <div class="big-summary-box">
        <div class="big-summary-label">1. Rute Tercepat</div>
        <div class="big-summary-value">${escapeHtml(cleanRoute)}</div>
        <div class="big-summary-sub">Lebih singkat dari jalur memutar (${dijkstraResult.baseline_route.jarak_km} KM)</div>
      </div>
      <div class="big-summary-box gold">
        <div class="big-summary-label">2. Total Jarak & Ongkir</div>
        <div class="big-summary-value mono">${dijkstraResult.jarak_optimal_km} KM (${formatRupiah(dijkstraResult.ongkir_total)})</div>
        <div class="big-summary-sub">Tarif Rp 200/km/kg × berat ${dijkstraResult.berat_tagih_kg} kg</div>
      </div>
      <div class="big-summary-box green">
        <div class="big-summary-label">3. Emisi Karbon Dihemat</div>
        <div class="big-summary-value" style="color:#16A34A;">${String(dijkstraResult.green_impact.co2_dihemat_kg).replace(".", ",")} kg CO₂ (Hemat ${dijkstraResult.green_impact.jarak_hemat_km} KM)</div>
        <div class="big-summary-sub">Lebih ramah lingkungan & hemat bahan bakar</div>
      </div>
    </div>
  `;
}

/**
 * Visualisasi peta garis sederhana (Visual Graph) dengan jalur tercepat menyala Hijau & Emas.
 */
export function renderBandarLampungGraph(container, graphData, dijkstraResult = null, options = {}) {
  if (!container) return;
  const nodes = graphData?.nodes || [];
  const edges = graphData?.edges || [];
  if (!nodes.length) {
    container.innerHTML = `<div class="muted">Belum ada data titik Hub Bandar Lampung.</div>`;
    return;
  }

  const nodeById = new Map(nodes.map((n) => [Number(n.id), n]));
  const optimalPairs = new Set();
  const baselinePairs = new Set();

  if (dijkstraResult?.path_ids?.length > 1) {
    for (let i = 0; i < dijkstraResult.path_ids.length - 1; i++) {
      const a = dijkstraResult.path_ids[i];
      const b = dijkstraResult.path_ids[i + 1];
      optimalPairs.add(`${a}-${b}`);
      optimalPairs.add(`${b}-${a}`);
    }
  }
  if (dijkstraResult?.baseline_route?.path_ids?.length > 1) {
    const bp = dijkstraResult.baseline_route.path_ids;
    for (let i = 0; i < bp.length - 1; i++) {
      const a = bp[i];
      const b = bp[i + 1];
      if (!optimalPairs.has(`${a}-${b}`)) {
        baselinePairs.add(`${a}-${b}`);
        baselinePairs.add(`${b}-${a}`);
      }
    }
  }

  const optimalNodes = new Set(dijkstraResult?.path_ids || []);
  const startId = dijkstraResult?.start_id;
  const endId = dijkstraResult?.end_id;

  const coords = new Map();
  nodes.forEach((n, idx) => {
    if (n.svg_x && n.svg_y) coords.set(Number(n.id), { x: Number(n.svg_x), y: Number(n.svg_y) });
    else {
      const ang = (idx / nodes.length) * Math.PI * 2;
      coords.set(Number(n.id), { x: 400 + Math.cos(ang) * 230, y: 195 + Math.sin(ang) * 125 });
    }
  });

  const edgesSvg = edges
    .map((e) => {
      const u = Number(e.jalur_awal_id);
      const v = Number(e.jalur_akhir_id);
      const p1 = coords.get(u);
      const p2 = coords.get(v);
      if (!p1 || !p2) return "";
      const key = `${u}-${v}`;
      const isOpt = optimalPairs.has(key);
      const isBase = baselinePairs.has(key);
      const cls = isOpt ? "edge-optimal" : isBase ? "edge-baseline" : "edge-normal";
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const boxFill = isOpt ? "#114229" : isBase ? "#78350F" : "#1F2937";
      const boxStroke = isOpt ? "#C69214" : isBase ? "#C69214" : "#4B6356";

      return `
        <g>
          <title>${escapeHtml(e.nama_ruas_jalan)}: ${e.jarak_km} km (${escapeHtml(e.status_lalu_lintas || "Lancar")})</title>
          <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" class="${cls}" />
          <rect x="${mx - 27}" y="${my - 11}" width="54" height="22" rx="6" fill="${boxFill}" stroke="${boxStroke}" stroke-width="1.4" />
          <text x="${mx}" y="${my + 4}" text-anchor="middle" fill="#FFFFFF" font-size="11" font-family="JetBrains Mono, monospace" font-weight="700">${e.jarak_km} km</text>
        </g>
      `;
    })
    .join("");

  const nodesSvg = nodes
    .map((n) => {
      const nid = Number(n.id);
      const p = coords.get(nid);
      const isStart = nid === Number(startId);
      const isEnd = nid === Number(endId);
      const isOnPath = optimalNodes.has(nid);
      const fill = isStart ? "#16A34A" : isEnd ? "#C69214" : isOnPath ? "#114229" : "#1F2937";
      const stroke = isStart || isEnd || isOnPath ? "#C69214" : "#9CA3AF";
      const tag = isStart ? "ASAL" : isEnd ? "TUJUAN" : "";

      return `
        <g class="graph-hub-node" data-hub-id="${nid}" style="cursor:${options.onNodeClick ? "pointer" : "default"}">
          ${isOnPath ? `<circle cx="${p.x}" cy="${p.y}" r="29" fill="rgba(198,146,20,0.22)" />` : ""}
          <circle cx="${p.x}" cy="${p.y}" r="21" fill="${fill}" stroke="${stroke}" stroke-width="3" />
          <text x="${p.x}" y="${p.y + 4}" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="800" font-family="JetBrains Mono, monospace">N${nid}</text>
          <text x="${p.x}" y="${p.y + 37}" text-anchor="middle" fill="#F3F4F6" font-size="11.5" font-weight="700">${escapeHtml(n.nama_hub)}</text>
          ${tag ? `<text x="${p.x}" y="${p.y - 28}" text-anchor="middle" fill="#FEF3C7" font-size="10" font-weight="800">${tag}</text>` : ""}
        </g>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="graph-panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.65rem;font-size:0.78rem;">
        <div style="font-weight:700;color:#FEF3C7;">Peta Jaringan Rute Bandar Lampung (6 Titik Hub)</div>
        <div style="display:flex;gap:0.85rem;flex-wrap:wrap;">
          <span><span style="display:inline-block;width:14px;height:3.5px;background:#22C55E;border-bottom:1.5px solid #C69214;vertical-align:middle;margin-right:4px;"></span>Jalur Tercepat (Hijau & Emas)</span>
          <span><span style="display:inline-block;width:14px;height:3px;background:#C69214;vertical-align:middle;margin-right:4px;"></span>Jalur Memutar Biasa</span>
        </div>
      </div>
      <svg viewBox="0 0 800 395" class="graph-svg">
        <defs>
          <pattern id="sgGrid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
          </pattern>
        </defs>
        <rect width="800" height="395" rx="12" fill="url(#sgGrid)" />
        <path d="M 0 360 Q 250 335 480 365 T 800 345 L 800 395 L 0 395 Z" fill="rgba(56,189,248,0.14)" />
        <text x="690" y="382" fill="#7DD3FC" font-size="11" font-weight="700">Teluk Lampung</text>
        ${edgesSvg}
        ${nodesSvg}
      </svg>
    </div>
  `;

  if (options.onNodeClick) {
    container.querySelectorAll(".graph-hub-node").forEach((el) => {
      el.addEventListener("click", () => options.onNodeClick(nodeById.get(Number(el.dataset.hubId))));
    });
  }
}

/**
 * Tombol ringkas "Lihat Detail Hitungan Dijkstra" agar layar utama tetap bersih & mudah dipahami.
 */
export function renderCollapsibleDijkstraDetail(container, dijkstraResult) {
  if (!container || !dijkstraResult?.iterations?.length) return;
  const nodeKeys = Object.keys(dijkstraResult.iterations[0].distances);
  const headCells = nodeKeys.map((k) => `<th class="mono">D[${k}]</th>`).join("");

  const rowsHtml = dijkstraResult.iterations
    .map((it, idx) => {
      const distCells = nodeKeys
        .map((k) => {
          const val = it.distances[k];
          const active = String(it.node_aktif_id) === String(k);
          return `<td class="mono" style="${active ? "color:#114229;font-weight:800;" : ""}">${escapeHtml(val)}</td>`;
        })
        .join("");
      const visitedTxt = it.visited.length ? `{${it.visited.join(", ")}}` : "{}";
      const notes = it.catatan.map((c) => `<div>• ${escapeHtml(c)}</div>`).join("");
      return `
        <tr class="${idx === dijkstraResult.iterations.length - 1 ? "row-highlight" : ""}">
          <td class="mono"><strong>${it.langkah === 0 ? "Awal" : `Langkah ${it.langkah}`}</strong></td>
          <td><strong>Node ${it.node_aktif_id}</strong><br/><span class="muted">${escapeHtml(it.node_aktif_nama)}</span></td>
          ${distCells}
          <td class="mono">${escapeHtml(visitedTxt)}</td>
          <td style="font-size:0.79rem;">${notes}</td>
        </tr>
      `;
    })
    .join("");

  container.innerHTML = `
    <div style="margin-top:0.85rem;">
      <button class="btn btn-outline btn-sm btn-toggle-detail" type="button">
        Lihat Detail Hitungan Dijkstra
      </button>
      <div class="dijkstra-detail-body hidden" style="margin-top:0.75rem;">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tahap</th>
                <th>Titik Dipilih</th>
                ${headCells}
                <th>Sudah Dicek</th>
                <th>Catatan Perhitungan Jarak</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const btn = container.querySelector(".btn-toggle-detail");
  const body = container.querySelector(".dijkstra-detail-body");
  btn.addEventListener("click", () => {
    const isHidden = body.classList.toggle("hidden");
    btn.textContent = isHidden ? "Lihat Detail Hitungan Dijkstra" : "Sembunyikan Detail Hitungan Dijkstra";
  });
}

export function renderBandarLampungGpsPicker(container, nodes, lat, lon, onPick) {
  if (!container || !nodes?.length) return;
  const minLat = -5.455, maxLat = -5.355;
  const minLon = 105.200, maxLon = 105.305;
  const W = 520, H = 240;

  const toSvg = (la, lo) => {
    const x = ((lo - minLon) / (maxLon - minLon)) * (W - 60) + 30;
    const y = ((maxLat - la) / (maxLat - minLat)) * (H - 50) + 25;
    return { x: Math.max(15, Math.min(W - 15, x)), y: Math.max(15, Math.min(H - 15, y)) };
  };

  const toGps = (x, y) => {
    const lo = ((x - 30) / (W - 60)) * (maxLon - minLon) + minLon;
    const la = maxLat - ((y - 25) / (H - 50)) * (maxLat - minLat);
    return { lat: Number(la.toFixed(6)), lon: Number(lo.toFixed(6)) };
  };

  const pin = toSvg(Number(lat), Number(lon));
  const hubsSvg = nodes
    .map((n) => {
      const p = toSvg(n.latitude, n.longitude);
      return `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="6.5" fill="#114229" stroke="#C69214" stroke-width="2" />
          <text x="${p.x}" y="${p.y - 10}" text-anchor="middle" fill="#114229" font-size="10" font-weight="700">N${n.id}: ${escapeHtml(n.nama_hub)}</text>
        </g>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="gps-map-box">
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" id="sg-gps-svg">
        <path d="M 0 205 Q 220 185 520 220 L 520 240 L 0 240 Z" fill="rgba(56,189,248,0.22)" />
        <text x="395" y="231" fill="#0369A1" font-size="10" font-weight="700">Teluk Lampung</text>
        ${hubsSvg}
        <g>
          <circle cx="${pin.x}" cy="${pin.y}" r="14" fill="rgba(198,146,20,0.25)" />
          <circle cx="${pin.x}" cy="${pin.y}" r="6.5" fill="#C69214" stroke="#fff" stroke-width="2" />
          <text x="${pin.x}" y="${pin.y + 18}" text-anchor="middle" fill="#92400E" font-size="10" font-weight="800">Alamat Pengiriman</text>
        </g>
      </svg>
    </div>
    <div class="muted" style="margin-top:0.35rem;">
      Klik peta Bandar Lampung untuk menandai lokasi pengiriman Anda. Hub terdekat dipilih otomatis.
    </div>
  `;

  const svg = container.querySelector("#sg-gps-svg");
  svg.addEventListener("click", (evt) => {
    const rect = svg.getBoundingClientRect();
    const cx = ((evt.clientX - rect.left) / rect.width) * W;
    const cy = ((evt.clientY - rect.top) / rect.height) * H;
    const gps = toGps(cx, cy);
    onPick(gps.lat, gps.lon);
  });
}
