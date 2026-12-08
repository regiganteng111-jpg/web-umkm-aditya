import {
  api,
  escapeHtml,
  formatRupiah,
  showToast,
  state,
  statusBadgeHtml,
} from "./api.js";
import {
  renderBandarLampungGraph,
  renderCollapsibleDijkstraDetail,
  renderThreeBigSummaryCards,
} from "./graph.js";

let adminTab = "analytics";
let simPreview = null;

export async function renderAdminPortal(container) {
  state.graph = await api.get("/api/graph");

  container.innerHTML = `
    <div class="card-header" style="margin-bottom:1rem;">
      <div>
        <h2 style="color:var(--forest);">Admin Sistem & Jaringan Rute — Aditya Prabowo</h2>
        <p class="muted">Kelola data wilayah Bandar Lampung, jarak antar titik hub (Drop Point), produk UMKM hijau, serta pantau peta jaringan rute.</p>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${adminTab === "analytics" ? "active" : ""}" data-atab="analytics">Peta Jaringan & Ringkasan</button>
      <button class="tab-btn ${adminTab === "wilayah" ? "active" : ""}" data-atab="wilayah">Wilayah Bandar Lampung</button>
      <button class="tab-btn ${adminTab === "hubs" ? "active" : ""}" data-atab="hubs">Titik Hub (Drop Point)</button>
      <button class="tab-btn ${adminTab === "edges" ? "active" : ""}" data-atab="edges">Jarak Antar Hub & Tarif</button>
      <button class="tab-btn ${adminTab === "products" ? "active" : ""}" data-atab="products">Katalog Produk UMKM</button>
      <button class="tab-btn ${adminTab === "users" ? "active" : ""}" data-atab="users">Tim & Pengguna</button>
    </div>

    <div id="admin-body"></div>
  `;

  container.querySelectorAll("[data-atab]").forEach((b) =>
    b.addEventListener("click", () => {
      adminTab = b.dataset.atab;
      renderAdminPortal(container);
    })
  );

  const body = document.getElementById("admin-body");
  if (adminTab === "analytics") await renderAnalytics(body);
  else if (adminTab === "wilayah") await renderWilayah(body);
  else if (adminTab === "hubs") await renderHubs(body);
  else if (adminTab === "edges") await renderEdges(body);
  else if (adminTab === "products") await renderProducts(body);
  else await renderUsers(body);
}

async function renderAnalytics(body) {
  const data = await api.get("/api/admin/analytics");
  const s = data.summary || {};
  if (!simPreview && state.graph.nodes.length >= 6) {
    simPreview = await api.post("/api/dijkstra/estimate", { start_node_id: 1, end_node_id: 6, berat_kg: 2 });
  }

  body.innerHTML = `
    <div class="grid-4" style="margin-bottom:1.25rem;">
      <div class="kpi-card"><div class="kpi-label">Total Transaksi</div><div class="kpi-value">${s.total_transaksi || 0} Pesanan</div><div class="kpi-sub">Total nilai: ${formatRupiah((s.total_omzet_produk || 0) + (s.total_ongkir || 0))}</div></div>
      <div class="kpi-card gold"><div class="kpi-label">Total Jarak Tercepat</div><div class="kpi-value mono">${Number(s.total_jarak_optimal_km || 0).toFixed(1)} KM</div><div class="kpi-sub">Dibanding ${Number(s.total_jarak_non_optimal_km || 0).toFixed(1)} KM rute biasa</div></div>
      <div class="kpi-card"><div class="kpi-label">Jarak Berhasil Dihemat</div><div class="kpi-value mono" style="color:var(--green-route);">${Number(s.total_jarak_hemat_km || 0).toFixed(1)} KM</div><div class="kpi-sub">Efisiensi jalur Bandar Lampung</div></div>
      <div class="kpi-card gold"><div class="kpi-label">Emisi Karbon Dihemat</div><div class="kpi-value mono" style="color:var(--green-route);">${Number(s.total_co2_hemat_kg || 0).toFixed(2)} kg CO₂</div><div class="kpi-sub">Lebih bersih untuk kota</div></div>
    </div>

    <div id="adm-big-cards"></div>

    <div class="card" style="margin-bottom:1.25rem;">
      <div class="card-header">
        <div class="card-title">Peta Jaringan Rute Bandar Lampung (Contoh Kemiling ➔ Teluk Betung)</div>
      </div>
      <div id="adm-graph"></div>
      <div id="adm-steps"></div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Daftar Transaksi Pengiriman</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>No. Transaksi</th><th>Pembeli & Tujuan</th><th>Produk UMKM</th><th>Jarak & Berat</th><th>Total & CO₂</th><th>Status</th></tr></thead>
          <tbody>
            ${(data.orders || [])
              .map(
                (o) => `
                <tr>
                  <td class="mono"><strong>${escapeHtml(o.no_transaksi)}</strong></td>
                  <td>${escapeHtml(o.customer_nama)}<br/><span class="muted">${escapeHtml(o.asal_nama)} → ${escapeHtml(o.tujuan_nama)}</span></td>
                  <td>${escapeHtml(o.nama_produk)}<br/><span class="muted">${escapeHtml(o.nama_umkm)}</span></td>
                  <td class="mono">${o.jarak_optimal_km} km (${o.berat_kg} kg)</td>
                  <td class="mono">${formatRupiah(o.total_harga_produk + o.ongkir_total)}<br/><span style="color:var(--green-route);">-${o.co2_dihemat_kg} kg CO₂</span></td>
                  <td>${statusBadgeHtml(o.status_pengiriman)}</td>
                </tr>
              `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (simPreview) renderThreeBigSummaryCards(document.getElementById("adm-big-cards"), simPreview);
  renderBandarLampungGraph(document.getElementById("adm-graph"), state.graph, simPreview);
  if (simPreview) renderCollapsibleDijkstraDetail(document.getElementById("adm-steps"), simPreview);
}

async function renderWilayah(body) {
  const res = await api.get("/api/admin/wilayah");
  const rows = res.wilayah || [];
  body.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Tambah Data Wilayah Bandar Lampung</div></div>
        <form id="f-wil">
          <div class="form-group"><label class="form-label">Kota</label><input class="form-input" id="w-kota" value="Kota Bandar Lampung" required /></div>
          <div class="form-group"><label class="form-label">Kecamatan</label><input class="form-input" id="w-kec" placeholder="Contoh: Way Halim" required /></div>
          <div class="form-group"><label class="form-label">Kelurahan</label><input class="form-input" id="w-kel" placeholder="Contoh: Perumnas Way Halim" required /></div>
          <div class="form-group"><label class="form-label">Kode Pos</label><input class="form-input mono" id="w-pos" placeholder="35135" required /></div>
          <button class="btn btn-primary" type="submit">Simpan Wilayah</button>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Data Wilayah Bandar Lampung (${rows.length})</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kecamatan</th><th>Kelurahan</th><th>Kode Pos</th><th></th></tr></thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                  <tr>
                    <td>${escapeHtml(r.kecamatan)}</td>
                    <td>${escapeHtml(r.kelurahan)}</td>
                    <td class="mono">${escapeHtml(r.kode_pos)}</td>
                    <td><button class="btn btn-danger btn-sm btn-dwil" data-id="${r.id}">Hapus</button></td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  document.getElementById("f-wil").onsubmit = async (e) => {
    e.preventDefault();
    await api.post("/api/admin/wilayah", {
      kota: document.getElementById("w-kota").value,
      kecamatan: document.getElementById("w-kec").value,
      kelurahan: document.getElementById("w-kel").value,
      kode_pos: document.getElementById("w-pos").value,
    });
    showToast("Wilayah Bandar Lampung ditambahkan.");
    await renderWilayah(body);
  };
  body.querySelectorAll(".btn-dwil").forEach((b) =>
    b.addEventListener("click", async () => {
      await api.delete(`/api/admin/wilayah/${b.dataset.id}`);
      showToast("Wilayah dihapus.");
      await renderWilayah(body);
    })
  );
}

async function renderHubs(body) {
  const res = await api.get("/api/admin/hubs");
  const rows = res.hubs || [];
  body.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Tambah Titik Hub (Drop Point)</div></div>
        <form id="f-hub">
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Kode Titik</label><input class="form-input mono" id="h-kode" placeholder="NODE-7" required /></div>
            <div class="form-group"><label class="form-label">Nama Hub</label><input class="form-input" id="h-nama" placeholder="Hub Panjang" required /></div>
          </div>
          <div class="form-group"><label class="form-label">Kecamatan</label><input class="form-input" id="h-kec" placeholder="Panjang" required /></div>
          <div class="form-group"><label class="form-label">Alamat Lengkap</label><input class="form-input" id="h-alm" required /></div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Latitude</label><input type="number" step="0.000001" class="form-input mono" id="h-lat" value="-5.4650" required /></div>
            <div class="form-group"><label class="form-label">Longitude</label><input type="number" step="0.000001" class="form-input mono" id="h-lon" value="105.3150" required /></div>
          </div>
          <button class="btn btn-primary" type="submit">Simpan Titik Hub</button>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Daftar Titik Hub (${rows.length})</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kode</th><th>Nama Hub & Kecamatan</th><th>Koordinat</th><th></th></tr></thead>
            <tbody>
              ${rows
                .map(
                  (h) => `
                  <tr>
                    <td class="mono"><strong>${escapeHtml(h.kode_node)}</strong></td>
                    <td><strong>${escapeHtml(h.nama_hub)}</strong><br/><span class="muted">${escapeHtml(h.kecamatan)}</span></td>
                    <td class="mono" style="font-size:0.74rem;">${h.latitude}, ${h.longitude}</td>
                    <td><button class="btn btn-danger btn-sm btn-dhub" data-id="${h.id}">Hapus</button></td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  document.getElementById("f-hub").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/api/admin/hubs", {
        kode_node: document.getElementById("h-kode").value.trim(),
        nama_hub: document.getElementById("h-nama").value.trim(),
        kecamatan: document.getElementById("h-kec").value.trim(),
        alamat_lengkap: document.getElementById("h-alm").value.trim(),
        latitude: Number(document.getElementById("h-lat").value),
        longitude: Number(document.getElementById("h-lon").value),
      });
      showToast("Titik Hub baru berhasil ditambahkan.");
      await renderHubs(body);
    } catch (err) {
      showToast(err.message, true);
    }
  };
  body.querySelectorAll(".btn-dhub").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api.delete(`/api/admin/hubs/${b.dataset.id}`);
        showToast("Titik Hub dihapus.");
        await renderHubs(body);
      } catch (err) {
        showToast(err.message, true);
      }
    })
  );
}

async function renderEdges(body) {
  const [eRes, hRes] = await Promise.all([api.get("/api/admin/edges"), api.get("/api/admin/hubs")]);
  const edges = eRes.edges || [];
  const hubs = hRes.hubs || [];
  const opts = hubs.map((h) => `<option value="${h.id}">N${h.id}: ${escapeHtml(h.nama_hub)}</option>`).join("");

  body.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Atur Jarak Antar Titik Hub (Dua Arah)</div></div>
        <form id="f-edge">
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Titik Awal</label><select class="form-select" id="ed-a">${opts}</select></div>
            <div class="form-group"><label class="form-label">Titik Akhir</label><select class="form-select" id="ed-b">${opts}</select></div>
          </div>
          <div class="form-group"><label class="form-label">Nama Ruas Jalan</label><input class="form-input" id="ed-ruas" placeholder="Contoh: Jl. Ryacudu" required /></div>
          <div class="grid-3">
            <div class="form-group"><label class="form-label">Jarak (KM)</label><input type="number" step="0.5" class="form-input mono" id="ed-km" value="6" required /></div>
            <div class="form-group"><label class="form-label">Tarif/kg (Rp)</label><input type="number" class="form-input mono" id="ed-tarif" value="200" required /></div>
            <div class="form-group">
              <label class="form-label">Kondisi Jalan</label>
              <select class="form-select" id="ed-lalin"><option>Lancar</option><option>Padat</option><option>Macet</option></select>
            </div>
          </div>
          <button class="btn btn-primary" type="submit">Simpan Jalur</button>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Daftar Jalur Antar Hub (${edges.length})</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Jalur & Ruas Jalan</th><th>Jarak & Tarif</th><th>Kondisi</th><th>Aksi</th></tr></thead>
            <tbody>
              ${edges
                .map(
                  (e) => `
                  <tr>
                    <td><strong>N${e.jalur_awal_id} (${escapeHtml(e.awal_nama)}) ↔ N${e.jalur_akhir_id} (${escapeHtml(e.akhir_nama)})</strong><br/><span class="muted">${escapeHtml(e.nama_ruas_jalan)}</span></td>
                    <td class="mono">${e.jarak_km} km<br/><span class="muted">${formatRupiah(e.harga_per_kg)}/km/kg</span></td>
                    <td>
                      <select class="form-select sel-lalin" data-edge='${escapeHtml(JSON.stringify(e))}' style="padding:0.25rem 0.5rem;font-size:0.76rem;">
                        <option value="Lancar" ${e.status_lalu_lintas === "Lancar" ? "selected" : ""}>Lancar</option>
                        <option value="Padat" ${e.status_lalu_lintas === "Padat" ? "selected" : ""}>Padat</option>
                        <option value="Macet" ${e.status_lalu_lintas === "Macet" ? "selected" : ""}>Macet</option>
                      </select>
                    </td>
                    <td>
                      ${
                        e.is_deleted
                          ? `<button class="btn btn-outline btn-sm btn-rest-e" data-edge='${escapeHtml(JSON.stringify(e))}'>Aktifkan</button>`
                          : `<button class="btn btn-danger btn-sm btn-del-e" data-id="${e.id}">Nonaktifkan</button>`
                      }
                    </td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  document.getElementById("f-edge").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      await api.post("/api/admin/edges", {
        jalur_awal_id: Number(document.getElementById("ed-a").value),
        jalur_akhir_id: Number(document.getElementById("ed-b").value),
        nama_ruas_jalan: document.getElementById("ed-ruas").value.trim(),
        jarak_km: Number(document.getElementById("ed-km").value),
        harga_per_kg: Number(document.getElementById("ed-tarif").value),
        status_lalu_lintas: document.getElementById("ed-lalin").value,
      });
      simPreview = null;
      showToast("Jalur antar hub berhasil ditambahkan.");
      await renderEdges(body);
    } catch (err) {
      showToast(err.message, true);
    }
  };
  body.querySelectorAll(".sel-lalin").forEach((s) =>
    s.addEventListener("change", async () => {
      const e = JSON.parse(s.dataset.edge);
      await api.put(`/api/admin/edges/${e.id}`, { ...e, status_lalu_lintas: s.value });
      simPreview = null;
      showToast(`Kondisi ruas ${e.nama_ruas_jalan} diubah menjadi ${s.value}.`);
    })
  );
  body.querySelectorAll(".btn-del-e").forEach((b) =>
    b.addEventListener("click", async () => {
      await api.delete(`/api/admin/edges/${b.dataset.id}`);
      simPreview = null;
      showToast("Jalur dinonaktifkan.");
      await renderEdges(body);
    })
  );
  body.querySelectorAll(".btn-rest-e").forEach((b) =>
    b.addEventListener("click", async () => {
      const e = JSON.parse(b.dataset.edge);
      await api.put(`/api/admin/edges/${e.id}`, { ...e, is_deleted: 0 });
      simPreview = null;
      showToast("Jalur diaktifkan kembali.");
      await renderEdges(body);
    })
  );
}

async function renderProducts(body) {
  const [pRes, hRes] = await Promise.all([api.get("/api/products"), api.get("/api/admin/hubs")]);
  const prods = pRes.products || [];
  const hubs = hRes.hubs || [];
  state.products = prods;

  body.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Tambah Produk UMKM Hijau</div></div>
        <form id="f-prod">
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Nama UMKM</label><input class="form-input" id="p-umkm" required /></div>
            <div class="form-group"><label class="form-label">Hub Asal</label><select class="form-select" id="p-hub">${hubs.map((h) => `<option value="${h.id}">N${h.id}: ${escapeHtml(h.nama_hub)}</option>`).join("")}</select></div>
          </div>
          <div class="form-group"><label class="form-label">Nama Produk</label><input class="form-input" id="p-nama" required /></div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Kategori</label><input class="form-input" id="p-kat" value="Produk Ramah Lingkungan" required /></div>
            <div class="form-group"><label class="form-label">Info Hijau</label><input class="form-input" id="p-ket" value="100% Bebas Plastik" required /></div>
          </div>
          <div class="grid-3">
            <div class="form-group"><label class="form-label">Harga (Rp)</label><input type="number" class="form-input mono" id="p-hrg" value="35000" required /></div>
            <div class="form-group"><label class="form-label">Berat (kg)</label><input type="number" step="0.1" class="form-input mono" id="p-brt" value="1.0" required /></div>
            <div class="form-group"><label class="form-label">Stok</label><input type="number" class="form-input mono" id="p-stk" value="40" required /></div>
          </div>
          <button class="btn btn-primary" type="submit">Simpan Produk</button>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Daftar Produk UMKM (${prods.length})</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Produk & UMKM</th><th>Harga & Berat</th><th>Stok</th><th></th></tr></thead>
            <tbody>
              ${prods
                .map(
                  (p) => `
                  <tr>
                    <td><strong>${escapeHtml(p.nama_produk)}</strong><br/><span class="muted">${escapeHtml(p.nama_umkm)} (${escapeHtml(p.asal_nama_hub)})</span></td>
                    <td class="mono">${formatRupiah(p.harga)}<br/><span class="muted">${p.berat_kg} kg</span></td>
                    <td class="mono">${p.stok}</td>
                    <td><button class="btn btn-danger btn-sm btn-dprod" data-id="${p.id}">Hapus</button></td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  document.getElementById("f-prod").onsubmit = async (e) => {
    e.preventDefault();
    await api.post("/api/admin/products", {
      nama_umkm: document.getElementById("p-umkm").value.trim(),
      hub_asal_id: Number(document.getElementById("p-hub").value),
      nama_produk: document.getElementById("p-nama").value.trim(),
      kategori: document.getElementById("p-kat").value.trim(),
      keterangan_hijau: document.getElementById("p-ket").value.trim(),
      harga: Number(document.getElementById("p-hrg").value),
      berat_kg: Number(document.getElementById("p-brt").value),
      stok: Number(document.getElementById("p-stk").value),
    });
    showToast("Produk UMKM hijau ditambahkan.");
    await renderProducts(body);
  };
  body.querySelectorAll(".btn-dprod").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api.delete(`/api/admin/products/${b.dataset.id}`);
        showToast("Produk dihapus.");
        await renderProducts(body);
      } catch (err) {
        showToast(err.message, true);
      }
    })
  );
}

async function renderUsers(body) {
  const res = await api.get("/api/admin/users");
  const users = res.users || [];
  body.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Daftar Tim & Pengguna (${users.length})</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nama</th><th>Peran di Tim</th><th>Hak Akses</th><th>Email</th><th>Hub Wilayah</th></tr></thead>
          <tbody>
            ${users
              .map(
                (u) => `
                <tr>
                  <td><strong>${escapeHtml(u.nama)}</strong></td>
                  <td>${escapeHtml(u.jabatan_tim)}</td>
                  <td><span class="badge badge-green">${escapeHtml(u.role.toUpperCase())}</span></td>
                  <td class="mono">${escapeHtml(u.email)}</td>
                  <td>${escapeHtml(u.nama_hub || "-")}</td>
                </tr>
              `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
