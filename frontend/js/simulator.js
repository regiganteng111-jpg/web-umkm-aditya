import { api, escapeHtml, showToast, state } from "./api.js";
import {
  renderBandarLampungGraph,
  renderCollapsibleDijkstraDetail,
  renderThreeBigSummaryCards,
} from "./graph.js";

let simStart = 1;
let simEnd = 6;
let simWeight = 2;
let trafficOverrides = {};

export async function renderDijkstraSimulatorPage(container) {
  if (!state.graph.nodes.length) {
    state.graph = await api.get("/api/graph");
  }
  const nodes = state.graph.nodes || [];
  const edges = state.graph.edges || [];

  const nodeOptions = (selected) =>
    nodes
      .map(
        (n) =>
          `<option value="${n.id}" ${Number(selected) === Number(n.id) ? "selected" : ""}>Node ${n.id}: ${escapeHtml(n.nama_hub)}</option>`
      )
      .join("");

  container.innerHTML = `
    <div class="card" style="margin-bottom:1.25rem;border-top:4px solid var(--siger-gold);">
      <div class="card-header">
        <div>
          <span class="badge badge-gold" style="margin-bottom:0.35rem;">Menu Simulasi Rute</span>
          <h2 style="font-size:1.4rem;color:var(--forest);">Simulasi Rute Tercepat Bandar Lampung (Metode Dijkstra)</h2>
          <p class="muted">Pilih titik awal dan titik tujuan di Bandar Lampung untuk melihat perbandingan rute tercepat, ongkos kirim, dan penghematan emisi karbon.</p>
        </div>
        <button class="btn btn-gold btn-sm" id="btn-reset-studycase">Contoh Default: Kemiling ➔ Teluk Betung (2 kg)</button>
      </div>

      <div class="grid-4" style="align-items:end;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Titik Awal (Sentra UMKM)</label>
          <select class="form-select" id="sim-page-start">${nodeOptions(simStart)}</select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Titik Tujuan (Penerima)</label>
          <select class="form-select" id="sim-page-end">${nodeOptions(simEnd)}</select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Berat Paket (kg) • Tarif Rp 200/km/kg</label>
          <input type="number" min="1" step="0.5" class="form-input mono" id="sim-page-weight" value="${simWeight}" />
        </div>
        <div>
          <button class="btn btn-primary" style="width:100%;" id="btn-run-page-sim">Cari Rute Tercepat</button>
        </div>
      </div>
    </div>

    <div id="sim-big-cards"></div>

    <div class="grid-2" style="margin-bottom:1.25rem;">
      <div class="card">
        <div class="card-header"><div class="card-title">Peta Garis Rute Tercepat (Hijau & Emas)</div></div>
        <div id="sim-page-graph"></div>
        <div id="sim-page-steps"></div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Daftar Ruas Jalan Bandar Lampung</div></div>
        <p class="muted" style="margin-bottom:0.75rem;">Ubah kondisi jalan jika ingin menguji pengalihan rute saat jalan macet:</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ruas Jalan</th><th>Jarak</th><th>Kondisi</th></tr></thead>
            <tbody>
              ${edges
                .map((e) => {
                  const st = trafficOverrides[e.id] || e.status_lalu_lintas || "Lancar";
                  return `
                    <tr>
                      <td style="font-size:0.79rem;"><strong>Node ${e.jalur_awal_id} ↔ Node ${e.jalur_akhir_id}</strong><br/><span class="muted">${escapeHtml(e.nama_ruas_jalan)}</span></td>
                      <td class="mono">${e.jarak_km} km</td>
                      <td>
                        <select class="form-select sim-traffic-sel" data-edge-id="${e.id}" style="padding:0.28rem 0.5rem;font-size:0.76rem;">
                          <option value="Lancar" ${st === "Lancar" ? "selected" : ""}>Lancar</option>
                          <option value="Padat" ${st === "Padat" ? "selected" : ""}>Padat</option>
                          <option value="Macet" ${st === "Macet" ? "selected" : ""}>Macet</option>
                        </select>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const runSim = async () => {
    try {
      simStart = Number(document.getElementById("sim-page-start").value);
      simEnd = Number(document.getElementById("sim-page-end").value);
      simWeight = Number(document.getElementById("sim-page-weight").value || 2);

      const res = await api.post("/api/dijkstra/estimate", {
        start_node_id: simStart,
        end_node_id: simEnd,
        berat_kg: simWeight,
        traffic_overrides: trafficOverrides,
      });

      const effEdges = edges.map((e) => ({
        ...e,
        status_lalu_lintas: trafficOverrides[e.id] || e.status_lalu_lintas,
      }));
      renderThreeBigSummaryCards(document.getElementById("sim-big-cards"), res);
      renderBandarLampungGraph(document.getElementById("sim-page-graph"), { nodes, edges: effEdges }, res);
      renderCollapsibleDijkstraDetail(document.getElementById("sim-page-steps"), res);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  document.getElementById("btn-run-page-sim").onclick = runSim;
  document.getElementById("btn-reset-studycase").onclick = () => {
    simStart = 1;
    simEnd = 6;
    simWeight = 2;
    trafficOverrides = {};
    renderDijkstraSimulatorPage(container);
  };
  container.querySelectorAll(".sim-traffic-sel").forEach((sel) => {
    sel.addEventListener("change", (e) => {
      trafficOverrides[e.target.dataset.edgeId] = e.target.value;
      runSim();
    });
  });

  await runSim();
}

export async function renderTeamPage(container) {
  if (!state.team.length) {
    const res = await api.get("/api/team");
    state.team = res.team || [];
  }

  const orderedRoles = ["customer", "admin", "angkutan", "kurir"];
  const sortedTeam = [...state.team].sort(
    (a, b) => orderedRoles.indexOf(a.role) - orderedRoles.indexOf(b.role)
  );

  const descriptions = {
    customer: "Melihat katalog produk hijau Bandar Lampung lengkap dengan foto, berbelanja, memilih alamat tujuan, dan melihat rute tercepat serta penghematan emisi karbon.",
    admin: "Mengelola data wilayah Bandar Lampung, mengatur jarak antar titik hub (Drop Point), dan memantau peta jaringan rute secara menyeluruh.",
    angkutan: "Mengambil paket dari toko UMKM (Pickup) dan memindahkannya ke Hub/Drop Point tujuan (Putdown) di wilayah Bandar Lampung.",
    kurir: "Mengurutkan pengantaran terdekat dengan tombol Cari Rute Tercepat (Dijkstra), melihat jalur hijau di peta, dan menyelesaikan serah terima pesanan.",
  };

  const initials = (name) =>
    name
      .split(" ")
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  container.innerHTML = `
    <div class="card" style="margin-bottom:1.25rem;border-top:4px solid var(--forest);">
      <span class="badge badge-gold" style="margin-bottom:0.4rem;">Tentang Kami</span>
      <h2 style="font-size:1.5rem;color:var(--forest);margin-bottom:0.45rem;">SIGER GREEN LOGISTIC — Bandar Lampung</h2>
      <p class="muted" style="font-size:0.92rem;">
        <strong>SIGER GREEN LOGISTIC</strong> adalah platform e-commerce dan pengiriman pintar untuk mendukung UMKM ramah lingkungan di Kota Bandar Lampung. Menggunakan metode perhitungan rute terpendek (Algoritma Dijkstra), setiap paket diantar melalui jalur yang paling singkat sehingga ongkos kirim lebih hemat dan emisi karbon berkurang.
      </p>
    </div>

    <h3 style="margin-bottom:0.85rem;color:var(--forest);">Tim Pengembang & Peran Sistem</h3>
    <div class="grid-2">
      ${sortedTeam
        .map(
          (m) => `
          <div class="team-card">
            <div style="display:flex;align-items:center;gap:0.9rem;margin-bottom:0.65rem;">
              <div class="avatar-circle">${initials(m.nama)}</div>
              <div>
                <h4 style="font-size:1.05rem;">${escapeHtml(m.nama)}</h4>
                <div style="font-size:0.84rem;font-weight:700;color:var(--siger-gold);">${escapeHtml(m.jabatan_tim)}</div>
              </div>
            </div>
            <p class="muted" style="margin-bottom:0.7rem;">${descriptions[m.role] || ""}</p>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
              <span class="badge badge-green">Peran: ${escapeHtml(m.role.toUpperCase())}</span>
              <span class="muted mono">${escapeHtml(m.email)}</span>
            </div>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}
