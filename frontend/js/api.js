export const state = {
  token: localStorage.getItem("sg_token") || null,
  user: JSON.parse(localStorage.getItem("sg_user") || "null"),
  cart: JSON.parse(localStorage.getItem("sg_cart") || "[]"),
  graph: { nodes: [], edges: [] },
  products: [],
  team: [],
  page: "portal", // 'portal' | 'simulator' | 'team'
};

export function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  if (token && user) {
    localStorage.setItem("sg_token", token);
    localStorage.setItem("sg_user", JSON.stringify(user));
  } else {
    localStorage.removeItem("sg_token");
    localStorage.removeItem("sg_user");
  }
}

export function saveCart() {
  localStorage.setItem("sg_cart", JSON.stringify(state.cart));
}

export function showToast(message, isError = false) {
  const stack = document.getElementById("toast-stack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `toast ${isError ? "error" : ""}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

export function formatRupiah(amount) {
  return "Rp " + Number(amount || 0).toLocaleString("id-ID");
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const STATUS_META = {
  menunggu_pickup: { label: "Menunggu Pickup UMKM", badge: "badge-gold" },
  proses_angkutan: { label: "Diangkut ke Hub Tujuan", badge: "badge-blue" },
  tiba_di_hub: { label: "Tiba di Hub Tujuan", badge: "badge-green" },
  dalam_pengantaran: { label: "Sedang Diantar Kurir", badge: "badge-blue" },
  selesai: { label: "Selesai Diterima", badge: "badge-green" },
};

export function statusBadgeHtml(status) {
  const meta = STATUS_META[status] || { label: status, badge: "badge-gold" };
  return `<span class="badge ${meta.badge}">${escapeHtml(meta.label)}</span>`;
}

export function openModal(html, wide = false) {
  const backdrop = document.getElementById("modal-backdrop");
  const card = document.getElementById("modal-card");
  card.className = wide ? "modal-card modal-wide" : "modal-card";
  card.innerHTML = html;
  backdrop.classList.remove("hidden");
  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeModal();
  };
}

export function closeModal() {
  document.getElementById("modal-backdrop")?.classList.add("hidden");
}

async function request(method, url, body = null) {
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  get: (url) => request("GET", url),
  post: (url, body) => request("POST", url, body),
  put: (url, body) => request("PUT", url, body),
  delete: (url) => request("DELETE", url),
};

/**
 * Logo Resmi Brand SIGER GREEN LOGISTIC:
 * Mahkota Siger hijau tua (#114229) & emas (#C69214) dengan jalur panah hijau di bagian bawah.
 */
export function sigerGreenLogoSvg(size = 44) {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Logo SIGER GREEN LOGISTIC">
      <!-- Mahkota Siger Lampung Hijau Tua & Emas -->
      <path d="M6 34L13 18L20 26L26 14L32 23L38 14L44 26L51 18L58 34H6Z" fill="#114229" stroke="#C69214" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M10 34H54L50 40H14L10 34Z" fill="#C69214"/>
      <circle cx="32" cy="27" r="3" fill="#FEF3C7" stroke="#C69214" stroke-width="1.2"/>
      <!-- Jalur Panah Hijau di Bagian Bawah -->
      <path d="M10 50C20 44 33 52 46 47" stroke="#16A34A" stroke-width="4" stroke-linecap="round"/>
      <path d="M42 42L52 46.5L44 54" stroke="#16A34A" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `;
}

export function productFallbackSvg(kategori) {
  return `
    <svg width="58" height="58" viewBox="0 0 64 64" fill="none">
      <circle cx="32" cy="32" r="24" fill="#114229"/>
      <path d="M16 35L23 23L29 29L32 20L35 29L41 23L48 35H16Z" fill="#C69214"/>
      <path d="M18 44H42M37 39L45 44L37 49" stroke="#22C55E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `;
}

export function renderProductPhotoHtml(product) {
  const alt = escapeHtml(product.nama_produk);
  const src = escapeHtml(product.gambar || "");
  return `
    <div class="product-photo-wrap">
      <img
        src="${src}"
        alt="${alt}"
        class="product-photo"
        loading="lazy"
        onerror="this.style.display='none';this.nextElementSibling.classList.remove('hidden');"
      />
      <div class="product-fallback hidden">
        ${productFallbackSvg(product.kategori)}
        <span>${escapeHtml(product.kategori)}</span>
      </div>
      <span class="hub-chip">${escapeHtml(product.asal_nama_hub)}</span>
      <span class="cat-chip">${escapeHtml(product.kategori)}</span>
    </div>
  `;
}
