import {
  api,
  closeModal,
  escapeHtml,
  formatRupiah,
  openModal,
  showToast,
  state,
  statusBadgeHtml,
} from "./api.js";
import {
  renderBandarLampungGraph,
  renderCollapsibleDijkstraDetail,
  renderThreeBigSummaryCards,
} from "./graph.js";

let generatedRoute = null;
let courierHubId = null;

export async function renderAngkutanPortal(container) {
  if (!state.graph.nodes.length) state.graph = await api.get("/api/graph");
  const res = await api.get("/api/angkutan/orders");
  const orders = res.orders || [];

  const menunggu = orders.filter((o) => o.status_pengiriman === "menunggu_pickup");
  const transit = orders.filter((o) => o.status_pengiriman === "proses_angkutan");
  const tiba = orders.filter((o) => o.status_pengiriman === "tiba_di_hub");

  container.innerHTML = `
    <div class="card-header" style="margin-bottom:1rem;">
      <div>
        <h2 style="color:var(--forest);">Petugas Angkutan (Armada Hub) — Rama Alya</h2>
        <p class="muted">Ambil paket dari toko UMKM (Pickup) dan pindahkan ke Hub/Drop Point tujuan (Putdown).</p>
      </div>
      <button class="btn btn-outline btn-sm" id="btn-ref-ang">Segarkan Data</button>
    </div>

    <div class="grid-3" style="margin-bottom:1.25rem;">
      <div class="kpi-card gold"><div class="kpi-label">Menunggu Pickup UMKM</div><div class="kpi-value">${menunggu.length} Paket</div><div class="kpi-sub">Siap diambil dari toko</div></div>
      <div class="kpi-card"><div class="kpi-label">Dalam Perjalanan Antar-Hub</div><div class="kpi-value">${transit.length} Paket</div><div class="kpi-sub">Menuju Hub tujuan</div></div>
      <div class="kpi-card"><div class="kpi-label">Sudah Putdown di Hub</div><div class="kpi-value">${tiba.length} Paket</div><div class="kpi-sub">Siap diantar kurir</div></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Daftar Paket Pickup & Putdown</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>No. Transaksi & UMKM</th><th>Jalur Hub</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              ${
                orders.length
                  ? orders
                      .map((o) => {
                        const r = (o.rute_terpilih || []).map((n) => n.nama_hub.replace(/^Hub\s+/i, "")).join(" → ");
                        return `
                          <tr>
                            <td><strong class="mono">${escapeHtml(o.no_transaksi)}</strong><br/><span class="muted">${escapeHtml(o.nama_umkm)} (${o.berat_kg} kg)</span></td>
                            <td style="font-size:0.79rem;"><div>${escapeHtml(r)}</div><div class="mono" style="color:var(--green-route);">${o.jarak_optimal_km} KM • Hemat ${o.co2_dihemat_kg} kg CO₂</div></td>
                            <td>${statusBadgeHtml(o.status_pengiriman)}</td>
                            <td>
                              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                                <button class="btn btn-outline btn-sm btn-see-ang" data-trx="${escapeHtml(o.no_transaksi)}">Peta</button>
                                ${o.status_pengiriman === "menunggu_pickup" ? `<button class="btn btn-primary btn-sm btn-pick" data-trx="${escapeHtml(o.no_transaksi)}">Pickup</button>` : ""}
                                ${o.status_pengiriman === "proses_angkutan" ? `<button class="btn btn-gold btn-sm btn-put" data-trx="${escapeHtml(o.no_transaksi)}">Putdown</button>` : ""}
                              </div>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="4" class="muted">Belum ada paket untuk armada hub.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Peta Jalur Pengiriman</div></div>
        <div id="ang-graph"></div>
      </div>
    </div>
  `;

  document.getElementById("btn-ref-ang").onclick = () => renderAngkutanPortal(container);

  const showGraph = async (noTrx) => {
    const det = await api.get(`/api/orders/${noTrx}`);
    renderBandarLampungGraph(document.getElementById("ang-graph"), state.graph, det.dijkstra);
  };
  if (orders.length) await showGraph(orders[0].no_transaksi);
  else renderBandarLampungGraph(document.getElementById("ang-graph"), state.graph, null);

  container.querySelectorAll(".btn-see-ang").forEach((b) => b.addEventListener("click", () => showGraph(b.dataset.trx)));
  container.querySelectorAll(".btn-pick").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api.post(`/api/angkutan/orders/${b.dataset.trx}/pickup`, {});
        showToast(`Paket ${b.dataset.trx} berhasil diambil (Pickup).`);
        await renderAngkutanPortal(container);
      } catch (err) {
        showToast(err.message, true);
      }
    })
  );
  container.querySelectorAll(".btn-put").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api.post(`/api/angkutan/orders/${b.dataset.trx}/putdown`, {});
        showToast(`Paket ${b.dataset.trx} diturunkan di Hub tujuan (Putdown).`);
        await renderAngkutanPortal(container);
      } catch (err) {
        showToast(err.message, true);
      }
    })
  );
}

export async function renderKurirPortal(container) {
  if (!state.graph.nodes.length) state.graph = await api.get("/api/graph");
  if (!courierHubId) courierHubId = state.user?.drop_point_id || 6;

  const res = await api.get("/api/kurir/orders");
  const orders = res.orders || [];
  const active = orders.filter((o) => ["tiba_di_hub", "dalam_pengantaran"].includes(o.status_pengiriman));
  const done = orders.filter((o) => o.status_pengiriman === "selesai");

  const hubOpts = state.graph.nodes
    .map((n) => `<option value="${n.id}" ${Number(courierHubId) === Number(n.id) ? "selected" : ""}>Node ${n.id}: ${escapeHtml(n.nama_hub)}</option>`)
    .join("");

  container.innerHTML = `
    <div class="card-header" style="margin-bottom:1rem;">
      <div>
        <h2 style="color:var(--forest);">Kurir Pengantar — Raysha Juliana Putri</h2>
        <p class="muted">Klik tombol Cari Rute Tercepat (Dijkstra) untuk mengurutkan pengantaran terdekat dan menyelesaikan serah terima.</p>
      </div>
      <div style="display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap;">
        <select class="form-select" id="kurir-hub-sel" style="width:auto;min-width:210px;">${hubOpts}</select>
        <button class="btn btn-primary" id="btn-gen-kurir">Cari Rute Tercepat (Dijkstra)</button>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:1.25rem;">
      <div class="kpi-card gold"><div class="kpi-label">Paket Siap Antar</div><div class="kpi-value">${active.length} Paket</div><div class="kpi-sub">Siap diurutkan terdekat</div></div>
      <div class="kpi-card"><div class="kpi-label">Sudah Diterima Pelanggan</div><div class="kpi-value">${done.length} Paket</div><div class="kpi-sub">Serah terima selesai</div></div>
      <div class="kpi-card"><div class="kpi-label">Emisi Karbon Dihemat</div><div class="kpi-value" style="color:var(--green-route);">${active.reduce((s, o) => s + Number(o.co2_dihemat_kg || 0), 0).toFixed(2)} kg CO₂</div><div class="kpi-sub">Pengiriman ramah lingkungan</div></div>
    </div>

    <div id="kurir-big-cards"></div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Daftar Pickup Pengantaran</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Transaksi</th><th>Penerima & Alamat</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              ${
                orders.length
                  ? orders
                      .map((o) => {
                        const prio = generatedRoute?.prioritized_deliveries?.find((p) => p.no_transaksi === o.no_transaksi);
                        return `
                          <tr>
                            <td>
                              ${prio ? `<span class="badge badge-gold">Urutan #${prio.prioritas}</span><br/>` : ""}
                              <strong class="mono">${escapeHtml(o.no_transaksi)}</strong><br/>
                              <span class="muted">${o.berat_kg} kg • ${formatRupiah(o.ongkir_total)}</span>
                            </td>
                            <td style="font-size:0.79rem;">
                              <strong>${escapeHtml(o.customer_nama)}</strong> (${escapeHtml(o.tujuan_nama)})<br/>
                              <span class="muted">${escapeHtml(o.alamat_pengiriman)}</span>
                              ${prio ? `<div style="color:var(--green-route);font-weight:700;">Jarak tempuh: ${prio.total_jarak_prioritas_km} km</div>` : ""}
                            </td>
                            <td>${statusBadgeHtml(o.status_pengiriman)}</td>
                            <td>
                              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                                ${o.status_pengiriman === "tiba_di_hub" ? `<button class="btn btn-primary btn-sm btn-go-del" data-trx="${escapeHtml(o.no_transaksi)}">Mulai Antar</button>` : ""}
                                ${
                                  o.status_pengiriman === "tiba_di_hub" || o.status_pengiriman === "dalam_pengantaran"
                                    ? `<button class="btn btn-gold btn-sm btn-handover" data-trx="${escapeHtml(o.no_transaksi)}" data-cust="${escapeHtml(o.customer_nama)}">Proses Serah Terima</button>`
                                    : `<span class="muted">Diterima: ${escapeHtml(o.penerima_aktual || "-")}</span>`
                                }
                              </div>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="4" class="muted">Belum ada paket siap antar.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Jalur Hijau & Emas pada Peta</div></div>
        <div id="kurir-graph-box"></div>
        <div id="kurir-steps-box"></div>
      </div>
    </div>
  `;

  document.getElementById("kurir-hub-sel").onchange = (e) => {
    courierHubId = Number(e.target.value);
  };

  if (generatedRoute?.active_route) {
    const ar = generatedRoute.active_route;
    renderThreeBigSummaryCards(document.getElementById("kurir-big-cards"), ar);
    renderBandarLampungGraph(document.getElementById("kurir-graph-box"), state.graph, ar);
    renderCollapsibleDijkstraDetail(document.getElementById("kurir-steps-box"), ar);
  } else {
    renderBandarLampungGraph(document.getElementById("kurir-graph-box"), state.graph, null);
  }

  document.getElementById("btn-gen-kurir").onclick = async () => {
    try {
      generatedRoute = await api.post("/api/kurir/generate-route", { courier_hub_id: Number(courierHubId) });
      showToast(`Rute tercepat berhasil ditemukan untuk ${generatedRoute.prioritized_deliveries.length} paket.`);
      await renderKurirPortal(container);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  container.querySelectorAll(".btn-go-del").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api.post(`/api/kurir/orders/${b.dataset.trx}/start-delivery`, {});
        showToast(`Pengantaran dimulai untuk ${b.dataset.trx}.`);
        await renderKurirPortal(container);
      } catch (err) {
        showToast(err.message, true);
      }
    })
  );

  container.querySelectorAll(".btn-handover").forEach((b) =>
    b.addEventListener("click", () => {
      const trx = b.dataset.trx;
      const cust = b.dataset.cust;
      openModal(`
        <div class="card-header">
          <div class="card-title">Proses Serah Terima — ${escapeHtml(trx)}</div>
          <button class="btn btn-outline btn-sm" id="close-ho">Tutup</button>
        </div>
        <form id="ho-form">
          <div class="form-group">
            <label class="form-label">Nama Penerima Paket</label>
            <input class="form-input" id="ho-name" value="${escapeHtml(cust)}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Catatan Serah Terima</label>
            <textarea class="form-textarea" id="ho-note" rows="3" required>Paket produk UMKM hijau diterima langsung dalam kondisi baik.</textarea>
          </div>
          <button class="btn btn-primary" style="width:100%;" type="submit">Konfirmasi Pesanan Selesai</button>
        </form>
      `);
      document.getElementById("close-ho").onclick = closeModal;
      document.getElementById("ho-form").onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api.post(`/api/kurir/orders/${trx}/deliver`, {
            penerima_aktual: document.getElementById("ho-name").value.trim(),
            catatan_serah_terima: document.getElementById("ho-note").value.trim(),
          });
          closeModal();
          generatedRoute = null;
          showToast(`Pesanan ${trx} selesai diserahterimakan!`);
          await renderKurirPortal(container);
        } catch (err) {
          showToast(err.message, true);
        }
      };
    })
  );
}
