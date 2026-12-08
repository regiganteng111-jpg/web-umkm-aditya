import {
  api,
  closeModal,
  escapeHtml,
  formatRupiah,
  openModal,
  renderProductPhotoHtml,
  saveCart,
  showToast,
  state,
  statusBadgeHtml,
} from "./api.js";
import {
  renderBandarLampungGpsPicker,
  renderBandarLampungGraph,
  renderCollapsibleDijkstraDetail,
  renderThreeBigSummaryCards,
} from "./graph.js";

let selectedCategory = "Semua";
let searchQuery = "";
let customerSubTab = "catalog";
let lastEstimate = null;
let checkoutForm = {
  alamat_pengiriman: state.user?.alamat || "Jl. Way Rarem No. 12, Pahoman / Teluk Betung, Bandar Lampung",
  latitude_tujuan: state.user?.latitude || -5.4395,
  longitude_tujuan: state.user?.longitude || 105.2652,
  hub_tujuan_id: state.user?.drop_point_id || 6,
};

export async function renderCustomerPortal(container) {
  if (!state.products.length) {
    const res = await api.get("/api/products");
    state.products = res.products || [];
  }
  if (!state.graph.nodes.length) {
    state.graph = await api.get("/api/graph");
  }

  const cartCount = state.cart.reduce((s, it) => s + it.qty, 0);

  container.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="siger-tag">SIGER GREEN LOGISTIC • Kota Bandar Lampung</div>
        <h1 class="hero-title">Belanja Produk UMKM Hijau Bandar Lampung dengan Pengiriman Rute Tercepat</h1>
        <p style="opacity:0.94;font-size:0.93rem;margin-bottom:1.1rem;">
          Temukan produk ramah lingkungan karya UMKM lokal dari Kemiling hingga Teluk Betung. Sistem memilih jalur pengiriman tercepat secara otomatis agar ongkos kirim lebih hemat dan ramah lingkungan.
        </p>
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
          <button class="btn btn-gold" id="btn-sim-naysila">
            Coba Contoh Belanja: Briket Kelapa (Kemiling ➔ Teluk Betung)
          </button>
          <button class="btn" style="background:rgba(255,255,255,0.16);color:#fff;border-color:rgba(255,255,255,0.35);" id="btn-track-shortcut">
            Lacak Pesanan Saya
          </button>
        </div>
      </div>
      <div class="hero-metrics">
        <div class="hero-metric">
          <div class="hero-metric-val">8 Produk</div>
          <div class="hero-metric-lbl">UMKM Hijau Bandar Lampung</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">20 KM</div>
          <div class="hero-metric-lbl">Rute Tercepat Kemiling–Teluk Betung</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">Rp 8.000</div>
          <div class="hero-metric-lbl">Ongkir Hemat (Tarif Rp 200/km/kg)</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">2,31 kg CO₂</div>
          <div class="hero-metric-lbl">Emisi Karbon Berhasil Dihemat</div>
        </div>
      </div>
    </section>

    <div class="tabs">
      <button class="tab-btn ${customerSubTab === "catalog" ? "active" : ""}" data-ctab="catalog">Katalog Produk Hijau (${state.products.length})</button>
      <button class="tab-btn ${customerSubTab === "cart" ? "active" : ""}" data-ctab="cart">Keranjang & Checkout (${cartCount})</button>
      <button class="tab-btn ${customerSubTab === "orders" ? "active" : ""}" data-ctab="orders">Lacak Pengiriman</button>
    </div>

    <div id="cust-tab-body"></div>
  `;

  container.querySelectorAll("[data-ctab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      customerSubTab = btn.dataset.ctab;
      renderCustomerPortal(container);
    });
  });

  document.getElementById("btn-track-shortcut").onclick = () => {
    customerSubTab = "orders";
    renderCustomerPortal(container);
  };

  document.getElementById("btn-sim-naysila").onclick = async () => {
    const pkg = state.products.find((p) => p.id === 1) || state.products[0];
    if (!pkg) return;
    state.cart = [{ produk: pkg, qty: 1 }];
    saveCart();
    checkoutForm = {
      alamat_pengiriman: "Jl. Way Rarem No. 12, Pahoman / Teluk Betung, Bandar Lampung",
      latitude_tujuan: -5.4395,
      longitude_tujuan: 105.2652,
      hub_tujuan_id: 6,
    };
    customerSubTab = "cart";
    showToast("Contoh belanja dimuat: Briket Arang Kelapa (2 kg) dari Kemiling ke Teluk Betung.");
    await renderCustomerPortal(container);
    document.getElementById("btn-calc-route")?.click();
  };

  const body = document.getElementById("cust-tab-body");
  if (customerSubTab === "catalog") renderCatalog(body, container);
  else if (customerSubTab === "cart") await renderCartCheckout(body, container);
  else await renderOrderTracking(body);
}

function renderCatalog(body, root) {
  const uniqueCats = ["Semua", ...new Set(state.products.map((p) => p.kategori))];
  const list = state.products.filter((p) => {
    const okCat = selectedCategory === "Semua" || p.kategori === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const okQ =
      !q ||
      p.nama_produk.toLowerCase().includes(q) ||
      p.nama_umkm.toLowerCase().includes(q) ||
      p.keterangan_hijau.toLowerCase().includes(q) ||
      p.kategori.toLowerCase().includes(q);
    return okCat && okQ;
  });

  body.innerHTML = `
    <div class="card" style="margin-bottom:1.25rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;">
        <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
          ${uniqueCats
            .map(
              (c) => `<button class="btn btn-sm ${selectedCategory === c ? "btn-primary" : "btn-outline"}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
            )
            .join("")}
        </div>
        <input class="form-input" id="sg-search" style="max-width:280px;" placeholder="Cari produk UMKM Bandar Lampung..." value="${escapeHtml(searchQuery)}" />
      </div>
    </div>

    <div class="grid-4">
      ${list
        .map(
          (p) => `
        <article class="product-card">
          ${renderProductPhotoHtml(p)}
          <div class="product-body">
            <h3 class="product-title">${escapeHtml(p.nama_produk)}</h3>
            <div class="muted"><strong>${escapeHtml(p.nama_umkm)}</strong></div>
            <div style="background:#ECFDF5;border:1px solid #BBF7D0;border-radius:8px;padding:0.42rem 0.58rem;font-size:0.76rem;color:#114229;">
              ${escapeHtml(p.keterangan_hijau)}
            </div>
            <div style="margin-top:auto;padding-top:0.6rem;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
              <div>
                <div class="product-price">${formatRupiah(p.harga)}</div>
                <div class="muted">${p.berat_kg} kg • Stok ${p.stok}</div>
              </div>
              <button class="btn btn-primary btn-sm btn-add-cart" data-pid="${p.id}" ${p.stok <= 0 ? "disabled" : ""}>+ Keranjang</button>
            </div>
          </div>
        </article>
      `
        )
        .join("")}
    </div>
  `;

  body.querySelectorAll("[data-cat]").forEach((b) =>
    b.addEventListener("click", () => {
      selectedCategory = b.dataset.cat;
      renderCatalog(body, root);
    })
  );
  body.querySelector("#sg-search").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderCatalog(body, root);
  });
  body.querySelectorAll(".btn-add-cart").forEach((b) =>
    b.addEventListener("click", () => {
      const prod = state.products.find((p) => p.id === Number(b.dataset.pid));
      if (!prod) return;
      if (state.cart.length && state.cart[0].produk.hub_asal_id !== prod.hub_asal_id) {
        showToast("Keranjang disesuaikan ke hub asal produk terbaru agar ongkir & rute tercepat tetap akurat.");
        state.cart = [{ produk: prod, qty: 1 }];
      } else {
        const ex = state.cart.find((c) => c.produk.id === prod.id);
        if (ex) ex.qty += 1;
        else state.cart.push({ produk: prod, qty: 1 });
      }
      lastEstimate = null;
      saveCart();
      showToast(`${prod.nama_produk} ditambahkan ke keranjang.`);
      renderCustomerPortal(root);
    })
  );
}

async function renderCartCheckout(body, root) {
  if (!state.cart.length) {
    body.innerHTML = `
      <div class="card" style="text-align:center;padding:2.4rem;">
        <h3>Keranjang Belanja Anda Masih Kosong</h3>
        <p class="muted" style="margin:0.5rem 0 1rem;">Silakan pilih produk hijau Bandar Lampung dari katalog atau coba contoh belanja Kemiling ➔ Teluk Betung.</p>
        <button class="btn btn-primary" id="btn-back-to-cat">Lihat Katalog Produk</button>
      </div>
    `;
    body.querySelector("#btn-back-to-cat").onclick = () => {
      customerSubTab = "catalog";
      renderCustomerPortal(root);
    };
    return;
  }

  const umkmName = state.cart[0].produk.nama_umkm;
  const hubAsalId = state.cart[0].produk.hub_asal_id;
  const hubAsalName = state.cart[0].produk.asal_nama_hub;
  const totalProduk = state.cart.reduce((s, it) => s + it.produk.harga * it.qty, 0);
  const totalBerat = Number(state.cart.reduce((s, it) => s + it.produk.berat_kg * it.qty, 0).toFixed(2));

  const hubOptions = state.graph.nodes
    .map(
      (n) =>
        `<option value="${n.id}" ${Number(checkoutForm.hub_tujuan_id) === Number(n.id) ? "selected" : ""}>Node ${n.id}: ${escapeHtml(n.nama_hub)} (${escapeHtml(n.kecamatan)})</option>`
    )
    .join("");

  body.innerHTML = `
    <div id="sg-checkout-big-cards"></div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title">Pesanan Anda — ${escapeHtml(umkmName)}</div>
          <span class="badge badge-green">Asal: ${escapeHtml(hubAsalName)}</span>
        </div>

        <div class="table-wrap" style="margin-bottom:1rem;">
          <table>
            <thead><tr><th>Produk</th><th>Berat</th><th>Jumlah</th><th>Harga</th><th></th></tr></thead>
            <tbody>
              ${state.cart
                .map(
                  (it, idx) => `
                  <tr>
                    <td><strong>${escapeHtml(it.produk.nama_produk)}</strong><br/><span class="muted">${formatRupiah(it.produk.harga)}</span></td>
                    <td class="mono">${(it.produk.berat_kg * it.qty).toFixed(1)} kg</td>
                    <td>
                      <div style="display:flex;align-items:center;gap:0.3rem;">
                        <button class="btn btn-outline btn-sm btn-dec" data-idx="${idx}">-</button>
                        <span class="mono" style="min-width:20px;text-align:center;">${it.qty}</span>
                        <button class="btn btn-outline btn-sm btn-inc" data-idx="${idx}">+</button>
                      </div>
                    </td>
                    <td class="mono"><strong>${formatRupiah(it.produk.harga * it.qty)}</strong></td>
                    <td><button class="btn btn-danger btn-sm btn-del" data-idx="${idx}">×</button></td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>

        <h4 style="margin-bottom:0.55rem;color:var(--forest);">Alamat & Titik Tujuan Pengiriman</h4>
        <div id="sg-gps-picker" style="margin-bottom:0.8rem;"></div>

        <div class="grid-2">
          <div class="form-group">
            <label class="form-label">Koordinat Lintang (Latitude)</label>
            <input type="number" step="0.000001" class="form-input mono" id="sg-lat" value="${checkoutForm.latitude_tujuan}" />
          </div>
          <div class="form-group">
            <label class="form-label">Koordinat Bujur (Longitude)</label>
            <input type="number" step="0.000001" class="form-input mono" id="sg-lon" value="${checkoutForm.longitude_tujuan}" />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Titik Hub Tujuan</label>
          <select class="form-select" id="sg-hub-tujuan">
            <option value="">Pilih Hub terdekat otomatis</option>
            ${hubOptions}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">Alamat Lengkap di Bandar Lampung</label>
          <input class="form-input" id="sg-alamat" value="${escapeHtml(checkoutForm.alamat_pengiriman)}" />
        </div>

        <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" type="button" id="btn-my-gps">Gunakan Lokasi Saya</button>
          <button class="btn btn-primary" type="button" id="btn-calc-route">Hitung Ongkir & Rute Tercepat</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Peta Jalur Pengiriman Tercepat</div></div>
        <div id="sg-checkout-graph"></div>
        <div id="sg-checkout-detail"></div>
        <div id="sg-checkout-action" style="margin-top:1rem;">
          <p class="muted">Klik <strong>"Hitung Ongkir & Rute Tercepat"</strong> di sebelah kiri untuk melihat ringkasan biaya & menyelesaikan pesanan.</p>
        </div>
      </div>
    </div>
  `;

  renderBandarLampungGpsPicker(
    document.getElementById("sg-gps-picker"),
    state.graph.nodes,
    checkoutForm.latitude_tujuan,
    checkoutForm.longitude_tujuan,
    (la, lo) => {
      checkoutForm.latitude_tujuan = la;
      checkoutForm.longitude_tujuan = lo;
      checkoutForm.hub_tujuan_id = "";
      renderCartCheckout(body, root);
    }
  );

  body.querySelectorAll(".btn-inc").forEach((b) =>
    b.addEventListener("click", () => {
      state.cart[Number(b.dataset.idx)].qty += 1;
      lastEstimate = null;
      saveCart();
      renderCustomerPortal(root);
    })
  );
  body.querySelectorAll(".btn-dec").forEach((b) =>
    b.addEventListener("click", () => {
      const it = state.cart[Number(b.dataset.idx)];
      if (it.qty > 1) it.qty -= 1;
      else state.cart.splice(Number(b.dataset.idx), 1);
      lastEstimate = null;
      saveCart();
      renderCustomerPortal(root);
    })
  );
  body.querySelectorAll(".btn-del").forEach((b) =>
    b.addEventListener("click", () => {
      state.cart.splice(Number(b.dataset.idx), 1);
      lastEstimate = null;
      saveCart();
      renderCustomerPortal(root);
    })
  );

  document.getElementById("btn-my-gps").onclick = () => {
    if (!navigator.geolocation) return showToast("Browser tidak mendukung lokasi otomatis.", true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        checkoutForm.latitude_tujuan = Number(pos.coords.latitude.toFixed(6));
        checkoutForm.longitude_tujuan = Number(pos.coords.longitude.toFixed(6));
        checkoutForm.hub_tujuan_id = "";
        showToast("Lokasi Anda berhasil diperbarui.");
        renderCartCheckout(body, root);
      },
      () => showToast("Lokasi tidak dapat diakses, silakan klik langsung pada peta.", true)
    );
  };

  const paintEstimate = (est) => {
    lastEstimate = est;
    const grandTotal = totalProduk + est.ongkir_total;

    renderThreeBigSummaryCards(document.getElementById("sg-checkout-big-cards"), est);
    renderBandarLampungGraph(document.getElementById("sg-checkout-graph"), state.graph, est);
    renderCollapsibleDijkstraDetail(document.getElementById("sg-checkout-detail"), est);

    document.getElementById("sg-checkout-action").innerHTML = `
      <div style="background:var(--surface-alt);border-radius:12px;padding:0.9rem;font-size:0.87rem;">
        <div style="display:flex;justify-content:space-between;margin-bottom:0.3rem;">
          <span>Total Harga Produk (${totalBerat} kg)</span>
          <span class="mono">${formatRupiah(totalProduk)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:0.3rem;">
          <span>Ongkos Kirim (${est.jarak_optimal_km} km × Rp 200 × ${est.berat_tagih_kg} kg)</span>
          <span class="mono">${formatRupiah(est.ongkir_total)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:800;font-size:1.12rem;margin-top:0.45rem;padding-top:0.45rem;border-top:1px dashed var(--border);">
          <span>Total Bayar</span>
          <span class="mono" style="color:var(--forest);">${formatRupiah(grandTotal)}</span>
        </div>
      </div>
      <button class="btn btn-primary" style="width:100%;margin-top:0.85rem;padding:0.75rem;" id="btn-confirm-order">
        Buat Pesanan Sekarang
      </button>
    `;

    document.getElementById("btn-confirm-order").onclick = async () => {
      if (!state.token) return showToast("Silakan masuk terlebih dahulu untuk menyelesaikan pesanan.", true);
      try {
        const res = await api.post("/api/orders/checkout", {
          items: state.cart.map((c) => ({ produk_id: c.produk.id, qty: c.qty })),
          alamat_pengiriman: document.getElementById("sg-alamat").value.trim(),
          latitude_tujuan: Number(document.getElementById("sg-lat").value),
          longitude_tujuan: Number(document.getElementById("sg-lon").value),
          hub_tujuan_id: document.getElementById("sg-hub-tujuan").value
            ? Number(document.getElementById("sg-hub-tujuan").value)
            : est.end_id,
        });
        state.cart = [];
        lastEstimate = null;
        saveCart();
        showToast(`Pesanan berhasil dibuat! Nomor resi: ${res.order.no_transaksi}`);
        customerSubTab = "orders";
        await renderCustomerPortal(root);
      } catch (err) {
        showToast(err.message, true);
      }
    };
  };

  document.getElementById("btn-calc-route").onclick = async () => {
    try {
      checkoutForm.latitude_tujuan = Number(document.getElementById("sg-lat").value);
      checkoutForm.longitude_tujuan = Number(document.getElementById("sg-lon").value);
      checkoutForm.alamat_pengiriman = document.getElementById("sg-alamat").value;
      const hubVal = document.getElementById("sg-hub-tujuan").value;
      checkoutForm.hub_tujuan_id = hubVal ? Number(hubVal) : "";

      const est = await api.post("/api/dijkstra/estimate", {
        start_node_id: hubAsalId,
        end_node_id: hubVal ? Number(hubVal) : undefined,
        latitude: checkoutForm.latitude_tujuan,
        longitude: checkoutForm.longitude_tujuan,
        berat_kg: totalBerat,
      });
      if (est.nearest_hub && !hubVal) {
        checkoutForm.hub_tujuan_id = est.nearest_hub.hub_id;
        document.getElementById("sg-hub-tujuan").value = est.nearest_hub.hub_id;
      }
      paintEstimate(est);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  if (lastEstimate) paintEstimate(lastEstimate);
  else renderBandarLampungGraph(document.getElementById("sg-checkout-graph"), state.graph, null);
}

async function renderOrderTracking(body) {
  if (!state.token) {
    body.innerHTML = `<div class="card"><p class="muted">Silakan masuk sebagai pembeli untuk melacak pesanan Anda.</p></div>`;
    return;
  }
  const res = await api.get("/api/orders/my");
  const orders = res.orders || [];
  if (!orders.length) {
    body.innerHTML = `<div class="card"><p class="muted">Belum ada riwayat pesanan.</p></div>`;
    return;
  }

  const steps = [
    { key: "menunggu_pickup", label: "1. Menunggu Pickup" },
    { key: "proses_angkutan", label: "2. Angkutan Hub" },
    { key: "tiba_di_hub", label: "3. Tiba di Hub Tujuan" },
    { key: "dalam_pengantaran", label: "4. Diantar Kurir" },
    { key: "selesai", label: "5. Selesai" },
  ];

  body.innerHTML = orders
    .map((o) => {
      const idxNow = steps.findIndex((s) => s.key === o.status_pengiriman);
      const routeTxt = (o.rute_terpilih || []).map((n) => n.nama_hub.replace(/^Hub\s+/i, "")).join(" → ");
      const grand = Number(o.total_harga_produk) + Number(o.ongkir_total);

      return `
        <div class="card" style="margin-bottom:1.15rem;">
          <div class="card-header">
            <div>
              <span class="mono" style="font-weight:800;font-size:1rem;">${escapeHtml(o.no_transaksi)}</span>
              <span class="muted" style="margin-left:0.5rem;">${escapeHtml(o.nama_produk)} — ${escapeHtml(o.nama_umkm)}</span>
            </div>
            <div style="display:flex;gap:0.5rem;align-items:center;">
              ${statusBadgeHtml(o.status_pengiriman)}
              <button class="btn btn-outline btn-sm btn-see-route" data-trx="${escapeHtml(o.no_transaksi)}">Lihat Peta Rute</button>
            </div>
          </div>

          <div class="status-stepper">
            ${steps
              .map((s, i) => `<div class="step-pill ${i < idxNow ? "done" : i === idxNow ? "current" : ""}">${s.label}</div>`)
              .join("")}
          </div>

          <div class="grid-4" style="margin-bottom:0.8rem;">
            <div><div class="muted">Rute Tercepat</div><div style="font-size:0.82rem;font-weight:700;">${escapeHtml(routeTxt)}</div></div>
            <div><div class="muted">Jarak & Berat</div><div class="mono" style="font-weight:700;">${o.jarak_optimal_km} KM • ${o.berat_kg} kg</div></div>
            <div><div class="muted">Total Bayar</div><div class="mono" style="font-weight:800;">${formatRupiah(grand)} <span class="muted">(Ongkir ${formatRupiah(o.ongkir_total)})</span></div></div>
            <div><div class="muted">Emisi Karbon Dihemat</div><div style="font-weight:800;color:var(--green-route);">${String(o.co2_dihemat_kg).replace(".", ",")} kg CO₂</div></div>
          </div>

          <details>
            <summary style="cursor:pointer;font-size:0.82rem;font-weight:700;color:var(--forest);">Catatan Perjalanan Paket (${(o.logs || []).length} tahap)</summary>
            <div class="timeline">
              ${(o.logs || [])
                .map(
                  (l) => `
                  <div class="timeline-item">
                    <div class="timeline-dot"></div>
                    <div style="font-size:0.82rem;">
                      <strong>${escapeHtml(l.keterangan_lokasi)}</strong> — <span class="mono muted">${escapeHtml(l.timestamp)}</span>
                      <div class="muted">${escapeHtml(l.catatan || "")}</div>
                    </div>
                  </div>
                `
                )
                .join("")}
            </div>
          </details>
        </div>
      `;
    })
    .join("");

  body.querySelectorAll(".btn-see-route").forEach((btn) =>
    btn.addEventListener("click", async () => {
      try {
        const res = await api.get(`/api/orders/${btn.dataset.trx}`);
        openModal(
          `
          <div class="card-header">
            <div class="card-title">Peta Rute Pengiriman — ${escapeHtml(btn.dataset.trx)}</div>
            <button class="btn btn-outline btn-sm" id="close-m-route">Tutup</button>
          </div>
          <div id="m-big-cards"></div>
          <div id="m-graph"></div>
          <div id="m-steps"></div>
        `,
          true
        );
        document.getElementById("close-m-route").onclick = closeModal;
        renderThreeBigSummaryCards(document.getElementById("m-big-cards"), res.dijkstra);
        renderBandarLampungGraph(document.getElementById("m-graph"), state.graph, res.dijkstra);
        renderCollapsibleDijkstraDetail(document.getElementById("m-steps"), res.dijkstra);
      } catch (err) {
        showToast(err.message, true);
      }
    })
  );
}
