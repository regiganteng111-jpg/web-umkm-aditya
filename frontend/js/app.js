import {
  api,
  closeModal,
  escapeHtml,
  openModal,
  saveAuth,
  showToast,
  sigerGreenLogoSvg,
  state,
} from "./api.js";
import { renderCustomerPortal } from "./customer.js";
import { renderAngkutanPortal, renderKurirPortal } from "./logistics.js";
import { renderAdminPortal } from "./admin.js";
import { renderDijkstraSimulatorPage, renderTeamPage } from "./simulator.js";

const DEMO_ACTORS = [
  { role: "customer", nama: "Naysila Julia Sarendra", title: "Pembeli (Pelanggan UMKM)", email: "naysila@sigergreen.id" },
  { role: "admin", nama: "Aditya Prabowo", title: "Admin Sistem & Jaringan Rute", email: "aditya@sigergreen.id" },
  { role: "angkutan", nama: "Rama Alya", title: "Petugas Angkutan (Armada Hub)", email: "rama@sigergreen.id" },
  { role: "kurir", nama: "Raysha Juliana Putri", title: "Kurir Pengantar", email: "raysha@sigergreen.id" },
];

function renderChrome() {
  const topbar = document.getElementById("topbar");
  const roleLabelMap = {
    customer: "Katalog & Belanja",
    admin: "Panel Admin",
    angkutan: "Petugas Angkutan",
    kurir: "Kurir Pengantar",
  };
  const activeRoleLabel = roleLabelMap[state.user?.role || "customer"] || "Beranda";

  topbar.innerHTML = `
    <div class="topbar-inner">
      <div class="brand" id="nav-brand">
        <div class="brand-logo-wrap">${sigerGreenLogoSvg(38)}</div>
        <div>
          <div class="brand-title">SIGER GREEN LOGISTIC</div>
          <div class="brand-sub">Platform E-Commerce & Optimasi Rute UMKM Hijau Bandar Lampung</div>
        </div>
      </div>

      <nav class="nav-links">
        <button class="nav-link ${state.page === "portal" ? "active" : ""}" data-page="portal">${activeRoleLabel}</button>
        <button class="nav-link ${state.page === "simulator" ? "active" : ""}" data-page="simulator">Simulasi Rute</button>
        <button class="nav-link ${state.page === "team" ? "active" : ""}" data-page="team">Tentang Kami</button>
      </nav>

      <div class="nav-user">
        ${
          state.user
            ? `
            <span class="badge badge-gold">${escapeHtml(state.user.role.toUpperCase())}</span>
            <span style="font-size:0.84rem;font-weight:700;color:#fff;">${escapeHtml(state.user.nama)}</span>
            <button class="btn btn-gold btn-sm" id="btn-switch-login">Ganti Akun</button>
            <button class="btn btn-outline btn-sm" id="btn-logout">Keluar</button>
          `
            : `
            <button class="btn btn-gold btn-sm" id="btn-open-login">Masuk / Login Cepat</button>
          `
        }
      </div>
    </div>
  `;

  topbar.querySelectorAll("[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.page = btn.dataset.page;
      bootView();
    });
  });

  document.getElementById("nav-brand").onclick = () => {
    state.page = "portal";
    bootView();
  };

  document.getElementById("btn-open-login")?.addEventListener("click", openLoginModal);
  document.getElementById("btn-switch-login")?.addEventListener("click", openLoginModal);
  document.getElementById("btn-logout")?.addEventListener("click", () => {
    saveAuth(null, null);
    localStorage.setItem("sg_logged_out", "1");
    showToast("Anda telah keluar dari akun.");
    bootView();
  });

  const strip = document.getElementById("role-strip");
  strip.innerHTML = `
    <div class="role-strip-inner">
      <div style="font-weight:700;color:var(--forest);">Login Cepat (1-Klik Presentasi 4 Peran):</div>
      <div class="role-pills">
        ${DEMO_ACTORS.map(
          (a) => `
            <button class="role-pill ${state.user?.email === a.email ? "active" : ""}" data-demo="${a.email}">
              ${a.nama} — ${a.title}
            </button>
          `
        ).join("")}
      </div>
    </div>
  `;

  strip.querySelectorAll("[data-demo]").forEach((btn) => {
    btn.addEventListener("click", () => quickLogin(btn.dataset.demo));
  });

  renderFooter();
}

function renderFooter() {
  const footer = document.getElementById("site-footer");
  footer.innerHTML = `
    <div class="footer-inner">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">
        <div style="display:flex;align-items:center;gap:0.9rem;">
          <div class="brand-logo-wrap">${sigerGreenLogoSvg(46)}</div>
          <div>
            <h3 style="font-size:1.12rem;color:#FEF3C7;">SIGER GREEN LOGISTIC</h3>
            <p style="font-size:0.83rem;opacity:0.92;max-width:580px;">
              Platform E-Commerce & Optimasi Rute UMKM Hijau Bandar Lampung Menggunakan Algoritma Dijkstra.
            </p>
          </div>
        </div>
        <div style="font-size:0.8rem;opacity:0.9;">
          <div>Cakupan: <strong>6 Hub Wilayah Kota Bandar Lampung</strong></div>
          <div>Tarif Dasar: <strong>Rp 200 / km / kg</strong> • Penghematan Emisi CO₂</div>
        </div>
      </div>

      <div class="footer-team-grid">
        ${DEMO_ACTORS.map(
          (a) => `
          <div class="footer-member">
            <div style="font-weight:700;font-size:0.9rem;">${a.nama}</div>
            <div style="font-size:0.78rem;color:#FEF3C7;margin-top:2px;">${a.title}</div>
          </div>
        `
        ).join("")}
      </div>

      <div style="font-size:0.76rem;opacity:0.8;border-top:1px solid rgba(255,255,255,0.16);padding-top:0.85rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
        <span>© 2026 SIGER GREEN LOGISTIC — Bandar Lampung</span>
        <span>Mendukung Ekonomi Hijau & UMKM Lokal Lampung</span>
      </div>
    </div>
  `;
}

async function quickLogin(email) {
  try {
    const res = await api.post("/api/auth/login", { email, password: "sigergreen123" });
    localStorage.removeItem("sg_logged_out");
    saveAuth(res.token, res.user);
    state.page = "portal";
    closeModal();
    showToast(`Masuk sebagai ${res.user.nama} (${res.user.jabatan_tim})`);
    await bootView();
  } catch (err) {
    showToast(err.message, true);
  }
}

function openLoginModal() {
  openModal(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;">
      <div style="display:flex;align-items:center;gap:0.75rem;">
        <div class="brand-logo-wrap" style="border-color:var(--siger-gold);">${sigerGreenLogoSvg(40)}</div>
        <div>
          <div style="font-weight:800;font-size:1.05rem;color:var(--forest);">SIGER GREEN LOGISTIC</div>
          <div class="muted">Masuk ke Akun Anda</div>
        </div>
      </div>
      <button class="btn btn-outline btn-sm" id="close-sg-login">Tutup</button>
    </div>

    <div style="background:#ECFDF5;border:1px solid #BBF7D0;border-radius:12px;padding:0.9rem;margin-bottom:1rem;">
      <div style="font-size:0.8rem;font-weight:700;color:var(--forest);margin-bottom:0.55rem;">Login Cepat (1-Klik Untuk Demo):</div>
      <div class="grid-2" style="gap:0.5rem;">
        ${DEMO_ACTORS.map(
          (a) => `
            <button class="btn btn-outline btn-sm modal-quick-btn" data-qemail="${a.email}" style="justify-content:flex-start;text-align:left;padding:0.55rem 0.7rem;">
              <div>
                <div style="font-weight:700;color:var(--forest);">${a.nama}</div>
                <div style="font-size:0.71rem;color:var(--text-muted);">${a.title}</div>
              </div>
            </button>
          `
        ).join("")}
      </div>
    </div>

    <form id="sg-login-form">
      <div class="form-group">
        <label class="form-label">Email</label>
        <input type="email" class="form-input" id="sg-l-email" value="naysila@sigergreen.id" required />
      </div>
      <div class="form-group">
        <label class="form-label">Kata Sandi</label>
        <input type="password" class="form-input" id="sg-l-pass" value="sigergreen123" required />
      </div>
      <button class="btn btn-primary" style="width:100%;" type="submit">Masuk</button>
    </form>
  `);

  document.getElementById("close-sg-login").onclick = closeModal;
  document.querySelectorAll(".modal-quick-btn").forEach((b) =>
    b.addEventListener("click", () => quickLogin(b.dataset.qemail))
  );
  document.getElementById("sg-login-form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post("/api/auth/login", {
        email: document.getElementById("sg-l-email").value.trim(),
        password: document.getElementById("sg-l-pass").value,
      });
      localStorage.removeItem("sg_logged_out");
      saveAuth(res.token, res.user);
      closeModal();
      state.page = "portal";
      showToast(`Selamat datang, ${res.user.nama}!`);
      await bootView();
    } catch (err) {
      showToast(err.message, true);
    }
  };
}

async function bootView() {
  renderChrome();
  const main = document.getElementById("main-content");
  main.innerHTML = `<div class="card">Memuat halaman...</div>`;

  try {
    if (state.page === "simulator") {
      await renderDijkstraSimulatorPage(main);
      return;
    }
    if (state.page === "team") {
      await renderTeamPage(main);
      return;
    }

    const role = state.user?.role || "customer";
    if (role === "admin") await renderAdminPortal(main);
    else if (role === "angkutan") await renderAngkutanPortal(main);
    else if (role === "kurir") await renderKurirPortal(main);
    else await renderCustomerPortal(main);
  } catch (err) {
    if (err.message.includes("masuk") || err.message.includes("Sesi")) {
      saveAuth(null, null);
      renderChrome();
      await renderCustomerPortal(main);
    } else {
      main.innerHTML = `<div class="card"><strong>Terjadi kendala:</strong> ${escapeHtml(err.message)}</div>`;
    }
  }
}

async function initApp() {
  if (!state.token && !localStorage.getItem("sg_logged_out")) {
    try {
      const res = await api.post("/api/auth/login", {
        email: "naysila@sigergreen.id",
        password: "sigergreen123",
      });
      saveAuth(res.token, res.user);
    } catch {
      // Tetap bisa melihat katalog & simulasi rute
    }
  } else if (state.token) {
    try {
      const me = await api.get("/api/auth/me");
      saveAuth(state.token, me.user);
    } catch {
      saveAuth(null, null);
    }
  }
  await bootView();
}

initApp();
