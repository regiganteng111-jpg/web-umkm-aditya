import json
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse

from backend.auth import create_token, hash_password, verify_password, verify_token
from backend.db import get_connection, row_to_dict, rows_to_dicts
from backend.dijkstra import haversine_km, run_dijkstra


class APIError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _require_fields(data: Dict[str, Any], fields: List[str]) -> None:
    missing = [f for f in fields if data.get(f) is None or str(data.get(f)).strip() == ""]
    if missing:
        raise APIError(400, f"Mohon lengkapi kolom wajib: {', '.join(missing)}")


def _authenticate(headers: Dict[str, str], allowed_roles: Optional[List[str]] = None) -> Dict[str, Any]:
    auth_header = headers.get("Authorization") or headers.get("authorization") or ""
    if not auth_header.startswith("Bearer "):
        raise APIError(401, "Silakan masuk ke akun Anda terlebih dahulu.")
    token = auth_header[7:].strip()
    payload = verify_token(token)
    if not payload:
        raise APIError(401, "Sesi masuk telah berakhir, silakan masuk kembali.")
    if allowed_roles and payload.get("role") not in allowed_roles:
        raise APIError(403, f"Peran '{payload.get('role')}' tidak memiliki akses ke fitur ini.")
    return payload


def _get_graph_data(conn) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    nodes = rows_to_dicts(conn.execute("SELECT * FROM drop_point_bandar_lampung ORDER BY id").fetchall())
    edges = rows_to_dicts(conn.execute("SELECT * FROM jalur_distribusi WHERE is_deleted = 0 ORDER BY id").fetchall())
    return nodes, edges


def _generate_no_transaksi(conn) -> str:
    prefix = f"SGR{datetime.now().strftime('%Y%m%d')}"
    row = conn.execute(
        "SELECT no_transaksi FROM transaksi_pesanan WHERE no_transaksi LIKE ? ORDER BY no_transaksi DESC LIMIT 1",
        (f"{prefix}%",),
    ).fetchone()
    if not row:
        return f"{prefix}001"
    try:
        seq = int(row["no_transaksi"].replace(prefix, "")) + 1
    except ValueError:
        seq = 1
    return f"{prefix}{seq:03d}"


def _enrich_orders(conn, orders: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    for order in orders:
        try:
            order["rute_terpilih"] = json.loads(order["rute_terpilih"])
        except Exception:
            order["rute_terpilih"] = []
        order["items"] = rows_to_dicts(
            conn.execute(
                """
                SELECT dp.*, p.nama_produk, p.nama_umkm, p.kategori, p.keterangan_hijau
                FROM detail_pesanan dp
                JOIN produk_umkm_hijau p ON dp.produk_id = p.id
                WHERE dp.no_transaksi = ?
                """,
                (order["no_transaksi"],),
            ).fetchall()
        )
        order["logs"] = rows_to_dicts(
            conn.execute(
                """
                SELECT lt.*, u.nama AS aktor_nama, u.role AS aktor_role
                FROM log_tracking lt
                LEFT JOIN users u ON lt.aktor_id = u.id
                WHERE lt.no_transaksi = ?
                ORDER BY lt.id ASC
                """,
                (order["no_transaksi"],),
            ).fetchall()
        )
    return orders


def handle_api_request(
    method: str,
    raw_path: str,
    headers: Dict[str, str],
    body: Optional[Dict[str, Any]] = None,
    db_path: Optional[str] = None,
) -> Tuple[int, Dict[str, Any]]:
    parsed = urlparse(raw_path)
    path = parsed.path.rstrip("/") or "/"
    query = parse_qs(parsed.query)
    data = body if isinstance(body, dict) else {}

    conn = get_connection(db_path)
    try:
        # 1. HEALTH, TEAM, GRAPH, CATALOG
        if method == "GET" and path == "/api/health":
            return 200, {"status": "ok", "app": "SigerGreen Logistics Bandar Lampung"}

        if method == "GET" and path == "/api/team":
            team = rows_to_dicts(
                conn.execute(
                    """
                    SELECT id, nama, email, role, jabatan_tim, alamat, drop_point_id
                    FROM users
                    WHERE email IN ('aditya@sigergreen.id', 'rama@sigergreen.id', 'raysha@sigergreen.id', 'naysila@sigergreen.id')
                    ORDER BY CASE role
                        WHEN 'admin' THEN 1
                        WHEN 'angkutan' THEN 2
                        WHEN 'kurir' THEN 3
                        ELSE 4
                    END
                    """
                ).fetchall()
            )
            return 200, {"team": team}

        if method == "GET" and path == "/api/graph":
            nodes, _ = _get_graph_data(conn)
            edges = rows_to_dicts(
                conn.execute(
                    """
                    SELECT j.*, a.kode_node AS awal_kode, a.nama_hub AS awal_nama,
                           b.kode_node AS akhir_kode, b.nama_hub AS akhir_nama
                    FROM jalur_distribusi j
                    JOIN drop_point_bandar_lampung a ON j.jalur_awal_id = a.id
                    JOIN drop_point_bandar_lampung b ON j.jalur_akhir_id = b.id
                    WHERE j.is_deleted = 0
                    ORDER BY j.id
                    """
                ).fetchall()
            )
            return 200, {"nodes": nodes, "edges": edges}

        if method == "GET" and path == "/api/products":
            kategori = (query.get("kategori", [""])[0]).strip()
            q = (query.get("q", [""])[0]).strip().lower()
            sql = """
                SELECT p.*, dp.kode_node AS asal_kode_node, dp.nama_hub AS asal_nama_hub, dp.kecamatan AS asal_kecamatan
                FROM produk_umkm_hijau p
                JOIN drop_point_bandar_lampung dp ON p.hub_asal_id = dp.id
                WHERE 1=1
            """
            params: List[Any] = []
            if kategori and kategori != "Semua":
                sql += " AND p.kategori = ?"
                params.append(kategori)
            if q:
                sql += " AND (LOWER(p.nama_produk) LIKE ? OR LOWER(p.nama_umkm) LIKE ? OR LOWER(p.keterangan_hijau) LIKE ?)"
                like_q = f"%{q}%"
                params.extend([like_q, like_q, like_q])
            sql += " ORDER BY p.id ASC"
            return 200, {"products": rows_to_dicts(conn.execute(sql, params).fetchall())}

        # 2. AUTHENTICATION
        if method == "POST" and path == "/api/auth/login":
            _require_fields(data, ["email", "password"])
            email = str(data["email"]).strip().lower()
            user = row_to_dict(
                conn.execute(
                    """
                    SELECT u.*, dp.nama_hub, dp.kode_node
                    FROM users u
                    LEFT JOIN drop_point_bandar_lampung dp ON u.drop_point_id = dp.id
                    WHERE LOWER(u.email) = ?
                    """,
                    (email,),
                ).fetchone()
            )
            if not user or not verify_password(str(data["password"]), user["password"]):
                raise APIError(401, "Email atau kata sandi tidak sesuai.")
            user_public = {k: v for k, v in user.items() if k != "password"}
            return 200, {"token": create_token(user_public), "user": user_public}

        if method == "POST" and path == "/api/auth/register":
            _require_fields(data, ["nama", "email", "password", "no_hp", "alamat"])
            email = str(data["email"]).strip().lower()
            if conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email,)).fetchone():
                raise APIError(409, "Email tersebut sudah terdaftar.")
            lat = float(data.get("latitude") or -5.4395)
            lon = float(data.get("longitude") or 105.2652)
            dp_id = data.get("drop_point_id")
            if not dp_id:
                nodes, _ = _get_graph_data(conn)
                dp_id = min(nodes, key=lambda n: haversine_km(lat, lon, n["latitude"], n["longitude"]))["id"]
            cur = conn.execute(
                """
                INSERT INTO users (nama, email, password, role, jabatan_tim, no_hp, alamat, latitude, longitude, drop_point_id)
                VALUES (?, ?, ?, 'customer', 'Pelanggan SigerGreen', ?, ?, ?, ?, ?)
                """,
                (str(data["nama"]).strip(), email, hash_password(str(data["password"])), str(data["no_hp"]).strip(), str(data["alamat"]).strip(), lat, lon, int(dp_id)),
            )
            conn.commit()
            user = row_to_dict(
                conn.execute(
                    "SELECT id, nama, email, role, jabatan_tim, no_hp, alamat, latitude, longitude, drop_point_id FROM users WHERE id = ?",
                    (cur.lastrowid,),
                ).fetchone()
            )
            return 201, {"token": create_token(user), "user": user}

        if method == "GET" and path == "/api/auth/me":
            payload = _authenticate(headers)
            user = row_to_dict(
                conn.execute(
                    """
                    SELECT u.id, u.nama, u.email, u.role, u.jabatan_tim, u.no_hp, u.alamat, u.latitude, u.longitude,
                           u.drop_point_id, dp.nama_hub, dp.kode_node
                    FROM users u
                    LEFT JOIN drop_point_bandar_lampung dp ON u.drop_point_id = dp.id
                    WHERE u.id = ?
                    """,
                    (payload["sub"],),
                ).fetchone()
            )
            if not user:
                raise APIError(404, "Pengguna tidak ditemukan.")
            return 200, {"user": user}

        # 3. DIJKSTRA ESTIMATE & INTERACTIVE SIMULATOR
        if method == "POST" and path == "/api/dijkstra/estimate":
            nodes, edges = _get_graph_data(conn)
            berat_kg = float(data.get("berat_kg") or 2.0)

            # Dukungan simulasi kondisi lalu lintas sementara pada tab Presentasi
            overrides = data.get("traffic_overrides") or {}
            if overrides:
                for edge in edges:
                    if str(edge["id"]) in overrides:
                        edge["status_lalu_lintas"] = overrides[str(edge["id"])]

            start_id = data.get("start_node_id")
            if not start_id and data.get("produk_id"):
                prod = conn.execute("SELECT hub_asal_id FROM produk_umkm_hijau WHERE id = ?", (int(data["produk_id"]),)).fetchone()
                if prod:
                    start_id = prod["hub_asal_id"]
            if not start_id:
                raise APIError(400, "Titik Hub asal belum ditentukan.")

            end_id = data.get("end_node_id")
            nearest_info = None
            if not end_id and data.get("latitude") is not None and data.get("longitude") is not None:
                lat = float(data["latitude"])
                lon = float(data["longitude"])
                nearest = min(nodes, key=lambda n: haversine_km(lat, lon, n["latitude"], n["longitude"]))
                end_id = nearest["id"]
                nearest_info = {
                    "hub_id": nearest["id"],
                    "nama_hub": nearest["nama_hub"],
                    "jarak_ke_hub_km": haversine_km(lat, lon, nearest["latitude"], nearest["longitude"]),
                }
            if not end_id:
                raise APIError(400, "Titik Hub tujuan atau koordinat GPS wajib diisi.")

            try:
                result = run_dijkstra(nodes, edges, int(start_id), int(end_id), berat_kg)
            except ValueError as exc:
                raise APIError(400, str(exc))
            if nearest_info:
                result["nearest_hub"] = nearest_info
            return 200, result

        # 4. CUSTOMER CHECKOUT & TRACKING
        if method == "POST" and path == "/api/orders/checkout":
            user = _authenticate(headers, ["customer", "admin"])
            items = data.get("items") or []
            if not items:
                raise APIError(400, "Keranjang belanja Anda masih kosong.")
            _require_fields(data, ["alamat_pengiriman", "latitude_tujuan", "longitude_tujuan"])

            lat_tujuan = float(data["latitude_tujuan"])
            lon_tujuan = float(data["longitude_tujuan"])

            resolved = []
            hub_asal_ids = set()
            total_berat = 0.0
            total_produk = 0

            for it in items:
                pid = int(it["produk_id"])
                qty = int(it.get("qty", 1))
                if qty <= 0:
                    raise APIError(400, "Jumlah produk minimal 1.")
                prod = row_to_dict(conn.execute("SELECT * FROM produk_umkm_hijau WHERE id = ?", (pid,)).fetchone())
                if not prod:
                    raise APIError(404, f"Produk ID {pid} tidak ditemukan.")
                if prod["stok"] < qty:
                    raise APIError(400, f"Stok {prod['nama_produk']} tidak mencukupi (sisa {prod['stok']}).")
                hub_asal_ids.add(prod["hub_asal_id"])
                subtotal = int(prod["harga"]) * qty
                total_produk += subtotal
                total_berat += float(prod["berat_kg"]) * qty
                resolved.append((prod, qty, subtotal))

            if len(hub_asal_ids) > 1:
                raise APIError(400, "Mohon checkout produk dari hub UMKM asal yang sama dalam satu transaksi.")

            hub_asal_id = next(iter(hub_asal_ids))
            nodes, edges = _get_graph_data(conn)
            if data.get("hub_tujuan_id"):
                hub_tujuan_id = int(data["hub_tujuan_id"])
            else:
                nearest = min(nodes, key=lambda n: haversine_km(lat_tujuan, lon_tujuan, n["latitude"], n["longitude"]))
                hub_tujuan_id = int(nearest["id"])

            total_berat = round(total_berat, 3)
            dijkstra_res = run_dijkstra(nodes, edges, hub_asal_id, hub_tujuan_id, total_berat)
            no_trx = _generate_no_transaksi(conn)
            primary_prod = resolved[0][0]

            conn.execute(
                """
                INSERT INTO transaksi_pesanan (
                    no_transaksi, customer_id, produk_id, hub_asal_id, hub_tujuan_id,
                    alamat_pengiriman, latitude_tujuan, longitude_tujuan,
                    berat_kg, total_harga_produk, jarak_optimal_km, jarak_non_optimal_km,
                    rute_terpilih, ongkir_total, co2_dihemat_kg, status_pengiriman
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_pickup')
                """,
                (
                    no_trx,
                    user["sub"],
                    primary_prod["id"],
                    hub_asal_id,
                    hub_tujuan_id,
                    str(data["alamat_pengiriman"]).strip(),
                    lat_tujuan,
                    lon_tujuan,
                    total_berat,
                    total_produk,
                    dijkstra_res["jarak_optimal_km"],
                    dijkstra_res["baseline_route"]["jarak_km"],
                    json.dumps(dijkstra_res["route_nodes"]),
                    dijkstra_res["ongkir_total"],
                    dijkstra_res["green_impact"]["co2_dihemat_kg"],
                ),
            )

            for prod, qty, subtotal in resolved:
                conn.execute(
                    "INSERT INTO detail_pesanan (no_transaksi, produk_id, qty, harga_satuan, berat_satuan_kg, subtotal) VALUES (?, ?, ?, ?, ?, ?)",
                    (no_trx, prod["id"], qty, prod["harga"], prod["berat_kg"], subtotal),
                )
                conn.execute("UPDATE produk_umkm_hijau SET stok = stok - ? WHERE id = ?", (qty, prod["id"]))

            asal_hub = next(n for n in nodes if n["id"] == hub_asal_id)
            conn.execute(
                """
                INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan)
                VALUES (?, ?, 'menunggu_pickup', ?, ?)
                """,
                (
                    no_trx,
                    user["sub"],
                    f"{primary_prod['nama_umkm']} ({asal_hub['nama_hub']} - Node {hub_asal_id})",
                    f"Pesanan dibuat. Rute tercepat & hemat emisi: {dijkstra_res['route_label']} ({dijkstra_res['jarak_optimal_km']} km).",
                ),
            )
            conn.commit()

            order = row_to_dict(
                conn.execute(
                    """
                    SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama,
                           ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama
                    FROM transaksi_pesanan tp
                    JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                    JOIN users u ON tp.customer_id = u.id
                    JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                    JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                    WHERE tp.no_transaksi = ?
                    """,
                    (no_trx,),
                ).fetchone()
            )
            _enrich_orders(conn, [order])
            return 201, {"order": order, "dijkstra": dijkstra_res}

        if method == "GET" and path == "/api/orders/my":
            user = _authenticate(headers)
            sql = """
                SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama,
                       ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama
                FROM transaksi_pesanan tp
                JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                JOIN users u ON tp.customer_id = u.id
                JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
            """
            if user["role"] == "customer":
                rows = conn.execute(sql + " WHERE tp.customer_id = ? ORDER BY tp.created_at DESC", (user["sub"],)).fetchall()
            else:
                rows = conn.execute(sql + " ORDER BY tp.created_at DESC").fetchall()
            return 200, {"orders": _enrich_orders(conn, rows_to_dicts(rows))}

        m_order = re.fullmatch(r"/api/orders/([A-Za-z0-9_-]+)", path)
        if method == "GET" and m_order:
            user = _authenticate(headers)
            no_trx = m_order.group(1)
            order = row_to_dict(
                conn.execute(
                    """
                    SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama,
                           ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama
                    FROM transaksi_pesanan tp
                    JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                    JOIN users u ON tp.customer_id = u.id
                    JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                    JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                    WHERE tp.no_transaksi = ?
                    """,
                    (no_trx,),
                ).fetchone()
            )
            if not order:
                raise APIError(404, "Transaksi tidak ditemukan.")
            if user["role"] == "customer" and order["customer_id"] != user["sub"]:
                raise APIError(403, "Anda tidak memiliki akses ke pesanan ini.")
            _enrich_orders(conn, [order])
            nodes, edges = _get_graph_data(conn)
            dijkstra_res = run_dijkstra(nodes, edges, order["hub_asal_id"], order["hub_tujuan_id"], order["berat_kg"])
            return 200, {"order": order, "dijkstra": dijkstra_res}

        # 5. PORTAL ANGKUTAN HUB (RAMA ALYA)
        if method == "GET" and path == "/api/angkutan/orders":
            _authenticate(headers, ["angkutan", "admin"])
            rows = conn.execute(
                """
                SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama, u.no_hp AS customer_hp,
                       ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama
                FROM transaksi_pesanan tp
                JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                JOIN users u ON tp.customer_id = u.id
                JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                WHERE tp.status_pengiriman IN ('menunggu_pickup', 'proses_angkutan', 'tiba_di_hub')
                ORDER BY CASE tp.status_pengiriman WHEN 'menunggu_pickup' THEN 1 WHEN 'proses_angkutan' THEN 2 ELSE 3 END, tp.created_at DESC
                """
            ).fetchall()
            return 200, {"orders": _enrich_orders(conn, rows_to_dicts(rows))}

        m_pick = re.fullmatch(r"/api/angkutan/orders/([A-Za-z0-9_-]+)/pickup", path)
        if method == "POST" and m_pick:
            user = _authenticate(headers, ["angkutan", "admin"])
            no_trx = m_pick.group(1)
            order = row_to_dict(
                conn.execute(
                    """
                    SELECT tp.*, ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama
                    FROM transaksi_pesanan tp
                    JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                    JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                    WHERE tp.no_transaksi = ?
                    """,
                    (no_trx,),
                ).fetchone()
            )
            if not order:
                raise APIError(404, "Transaksi tidak ditemukan.")
            if order["status_pengiriman"] != "menunggu_pickup":
                raise APIError(400, "Paket tidak berada pada status menunggu pickup.")
            conn.execute("UPDATE transaksi_pesanan SET status_pengiriman = 'proses_angkutan', angkutan_id = ? WHERE no_transaksi = ?", (user["sub"], no_trx))
            conn.execute(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan) VALUES (?, ?, 'proses_angkutan', ?, ?)",
                (no_trx, user["sub"], f"{order['asal_nama']} -> {order['tujuan_nama']}", f"Paket diambil dari sentra UMKM oleh {user['nama']}."),
            )
            conn.commit()
            return 200, {"status_pengiriman": "proses_angkutan"}

        m_put = re.fullmatch(r"/api/angkutan/orders/([A-Za-z0-9_-]+)/putdown", path)
        if method == "POST" and m_put:
            user = _authenticate(headers, ["angkutan", "admin"])
            no_trx = m_put.group(1)
            order = row_to_dict(
                conn.execute(
                    """
                    SELECT tp.*, ht.nama_hub AS tujuan_nama
                    FROM transaksi_pesanan tp
                    JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                    WHERE tp.no_transaksi = ?
                    """,
                    (no_trx,),
                ).fetchone()
            )
            if not order:
                raise APIError(404, "Transaksi tidak ditemukan.")
            if order["status_pengiriman"] != "proses_angkutan":
                raise APIError(400, "Paket harus dalam status proses angkutan sebelum putdown.")
            conn.execute("UPDATE transaksi_pesanan SET status_pengiriman = 'tiba_di_hub', angkutan_id = ? WHERE no_transaksi = ?", (user["sub"], no_trx))
            conn.execute(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan) VALUES (?, ?, 'tiba_di_hub', ?, ?)",
                (no_trx, user["sub"], order["tujuan_nama"], f"Paket diturunkan (Putdown) di {order['tujuan_nama']} oleh {user['nama']}."),
            )
            conn.commit()
            return 200, {"status_pengiriman": "tiba_di_hub"}

        # 6. PORTAL KURIR PENGANTAR (RAYSHA JULIANA PUTRI)
        if method == "GET" and path == "/api/kurir/orders":
            _authenticate(headers, ["kurir", "admin"])
            rows = conn.execute(
                """
                SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama, u.no_hp AS customer_hp,
                       ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama,
                       ht.latitude AS tujuan_hub_lat, ht.longitude AS tujuan_hub_lon
                FROM transaksi_pesanan tp
                JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                JOIN users u ON tp.customer_id = u.id
                JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                WHERE tp.status_pengiriman IN ('tiba_di_hub', 'dalam_pengantaran', 'selesai')
                ORDER BY CASE tp.status_pengiriman WHEN 'dalam_pengantaran' THEN 1 WHEN 'tiba_di_hub' THEN 2 ELSE 3 END, tp.created_at DESC
                """
            ).fetchall()
            return 200, {"orders": _enrich_orders(conn, rows_to_dicts(rows))}

        if method == "POST" and path == "/api/kurir/generate-route":
            user = _authenticate(headers, ["kurir", "admin"])
            nodes, edges = _get_graph_data(conn)
            courier_hub_id = int(data.get("courier_hub_id") or user.get("drop_point_id") or 1)
            focus_no_trx = data.get("no_transaksi")

            ready = rows_to_dicts(
                conn.execute(
                    """
                    SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama,
                           ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama,
                           ht.latitude AS tujuan_hub_lat, ht.longitude AS tujuan_hub_lon
                    FROM transaksi_pesanan tp
                    JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                    JOIN users u ON tp.customer_id = u.id
                    JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                    JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                    WHERE tp.status_pengiriman IN ('tiba_di_hub', 'dalam_pengantaran')
                    """
                ).fetchall()
            )
            if not ready:
                raise APIError(404, "Belum ada paket siap antar di Hub saat ini.")

            prioritized = []
            for order in ready:
                d_from_courier = run_dijkstra(nodes, edges, courier_hub_id, int(order["hub_tujuan_id"]), float(order["berat_kg"]))
                d_full = run_dijkstra(nodes, edges, int(order["hub_asal_id"]), int(order["hub_tujuan_id"]), float(order["berat_kg"]))
                last_mile_km = haversine_km(
                    float(order["tujuan_hub_lat"]),
                    float(order["tujuan_hub_lon"]),
                    float(order["latitude_tujuan"]),
                    float(order["longitude_tujuan"]),
                )
                prioritized.append(
                    {
                        "no_transaksi": order["no_transaksi"],
                        "customer_nama": order["customer_nama"],
                        "nama_produk": order["nama_produk"],
                        "alamat_pengiriman": order["alamat_pengiriman"],
                        "status_pengiriman": order["status_pengiriman"],
                        "asal_nama": order["asal_nama"],
                        "tujuan_nama": order["tujuan_nama"],
                        "berat_kg": order["berat_kg"],
                        "ongkir_total": order["ongkir_total"],
                        "jarak_kurir_ke_hub_km": d_from_courier["jarak_optimal_km"],
                        "jarak_last_mile_km": last_mile_km,
                        "total_jarak_prioritas_km": round(d_from_courier["jarak_optimal_km"] + last_mile_km, 2),
                        "dijkstra_full": d_full,
                        "dijkstra_kurir": d_from_courier,
                    }
                )

            prioritized.sort(key=lambda x: x["total_jarak_prioritas_km"])
            for idx, item in enumerate(prioritized, start=1):
                item["prioritas"] = idx

            selected = next((p for p in prioritized if p["no_transaksi"] == focus_no_trx), prioritized[0])
            courier_hub = next((n for n in nodes if n["id"] == courier_hub_id), nodes[0])
            return 200, {
                "courier_hub": courier_hub,
                "prioritized_deliveries": prioritized,
                "active_route": selected["dijkstra_full"],
                "selected_no_transaksi": selected["no_transaksi"],
            }

        m_start = re.fullmatch(r"/api/kurir/orders/([A-Za-z0-9_-]+)/start-delivery", path)
        if method == "POST" and m_start:
            user = _authenticate(headers, ["kurir", "admin"])
            no_trx = m_start.group(1)
            order = row_to_dict(conn.execute("SELECT * FROM transaksi_pesanan WHERE no_transaksi = ?", (no_trx,)).fetchone())
            if not order:
                raise APIError(404, "Transaksi tidak ditemukan.")
            if order["status_pengiriman"] != "tiba_di_hub":
                raise APIError(400, "Paket belum tiba di Hub tujuan.")
            conn.execute("UPDATE transaksi_pesanan SET status_pengiriman = 'dalam_pengantaran', kurir_id = ? WHERE no_transaksi = ?", (user["sub"], no_trx))
            conn.execute(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan) VALUES (?, ?, 'dalam_pengantaran', ?, ?)",
                (no_trx, user["sub"], f"Menuju {order['alamat_pengiriman']}", f"Kurir {user['nama']} sedang mengantar paket ke alamat penerima."),
            )
            conn.commit()
            return 200, {"status_pengiriman": "dalam_pengantaran"}

        m_deliv = re.fullmatch(r"/api/kurir/orders/([A-Za-z0-9_-]+)/deliver", path)
        if method == "POST" and m_deliv:
            user = _authenticate(headers, ["kurir", "admin"])
            no_trx = m_deliv.group(1)
            order = row_to_dict(conn.execute("SELECT * FROM transaksi_pesanan WHERE no_transaksi = ?", (no_trx,)).fetchone())
            if not order:
                raise APIError(404, "Transaksi tidak ditemukan.")
            if order["status_pengiriman"] not in ("tiba_di_hub", "dalam_pengantaran"):
                raise APIError(400, "Status paket belum siap untuk serah terima.")
            penerima = str(data.get("penerima_aktual") or "Penerima di Alamat").strip()
            catatan = str(data.get("catatan_serah_terima") or "Paket diterima dalam kondisi baik dan kemasan utuh.").strip()
            conn.execute(
                "UPDATE transaksi_pesanan SET status_pengiriman = 'selesai', kurir_id = ?, penerima_aktual = ?, catatan_serah_terima = ? WHERE no_transaksi = ?",
                (user["sub"], penerima, catatan, no_trx),
            )
            conn.execute(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan) VALUES (?, ?, 'selesai', ?, ?)",
                (no_trx, user["sub"], order["alamat_pengiriman"], f"Serah terima selesai kepada {penerima}. {catatan}"),
            )
            conn.commit()
            return 200, {"status_pengiriman": "selesai"}

        # 7. ADMIN PORTAL (ADITYA PRABOWO)
        if method == "GET" and path == "/api/admin/analytics":
            _authenticate(headers, ["admin"])
            summary = row_to_dict(
                conn.execute(
                    """
                    SELECT
                        COUNT(*) AS total_transaksi,
                        COALESCE(SUM(total_harga_produk), 0) AS total_omzet_produk,
                        COALESCE(SUM(ongkir_total), 0) AS total_ongkir,
                        COALESCE(SUM(jarak_optimal_km), 0) AS total_jarak_optimal_km,
                        COALESCE(SUM(jarak_non_optimal_km), 0) AS total_jarak_non_optimal_km,
                        COALESCE(SUM(MAX(0, jarak_non_optimal_km - jarak_optimal_km)), 0) AS total_jarak_hemat_km,
                        COALESCE(SUM(co2_dihemat_kg), 0) AS total_co2_hemat_kg
                    FROM transaksi_pesanan
                    """
                ).fetchone()
            )
            orders = _enrich_orders(
                conn,
                rows_to_dicts(
                    conn.execute(
                        """
                        SELECT tp.*, p.nama_umkm, p.nama_produk, u.nama AS customer_nama,
                               ha.nama_hub AS asal_nama, ht.nama_hub AS tujuan_nama
                        FROM transaksi_pesanan tp
                        JOIN produk_umkm_hijau p ON tp.produk_id = p.id
                        JOIN users u ON tp.customer_id = u.id
                        JOIN drop_point_bandar_lampung ha ON tp.hub_asal_id = ha.id
                        JOIN drop_point_bandar_lampung ht ON tp.hub_tujuan_id = ht.id
                        ORDER BY tp.created_at DESC
                        """
                    ).fetchall()
                ),
            )
            return 200, {"summary": summary, "orders": orders}

        if path == "/api/admin/wilayah":
            _authenticate(headers, ["admin"])
            if method == "GET":
                return 200, {"wilayah": rows_to_dicts(conn.execute("SELECT * FROM master_wilayah ORDER BY id").fetchall())}
            if method == "POST":
                _require_fields(data, ["kecamatan", "kelurahan", "kode_pos"])
                cur = conn.execute(
                    "INSERT INTO master_wilayah (kota, kecamatan, kelurahan, kode_pos) VALUES (?, ?, ?, ?)",
                    (data.get("kota") or "Kota Bandar Lampung", data["kecamatan"], data["kelurahan"], data["kode_pos"]),
                )
                conn.commit()
                return 201, {"wilayah": row_to_dict(conn.execute("SELECT * FROM master_wilayah WHERE id = ?", (cur.lastrowid,)).fetchone())}

        m_wil = re.fullmatch(r"/api/admin/wilayah/(\d+)", path)
        if m_wil and method == "DELETE":
            _authenticate(headers, ["admin"])
            conn.execute("DELETE FROM master_wilayah WHERE id = ?", (int(m_wil.group(1)),))
            conn.commit()
            return 200, {"deleted": int(m_wil.group(1))}

        if path == "/api/admin/hubs":
            _authenticate(headers, ["admin"])
            if method == "GET":
                return 200, {"hubs": rows_to_dicts(conn.execute("SELECT * FROM drop_point_bandar_lampung ORDER BY id").fetchall())}
            if method == "POST":
                _require_fields(data, ["kode_node", "nama_hub", "kecamatan", "alamat_lengkap", "latitude", "longitude"])
                cur = conn.execute(
                    """
                    INSERT INTO drop_point_bandar_lampung (kode_node, nama_hub, kecamatan, alamat_lengkap, latitude, longitude, svg_x, svg_y)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        data["kode_node"],
                        data["nama_hub"],
                        data["kecamatan"],
                        data["alamat_lengkap"],
                        float(data["latitude"]),
                        float(data["longitude"]),
                        float(data.get("svg_x") or 400),
                        float(data.get("svg_y") or 190),
                    ),
                )
                conn.commit()
                return 201, {"hub": row_to_dict(conn.execute("SELECT * FROM drop_point_bandar_lampung WHERE id = ?", (cur.lastrowid,)).fetchone())}

        m_hub = re.fullmatch(r"/api/admin/hubs/(\d+)", path)
        if m_hub and method == "DELETE":
            _authenticate(headers, ["admin"])
            try:
                conn.execute("DELETE FROM drop_point_bandar_lampung WHERE id = ?", (int(m_hub.group(1)),))
                conn.commit()
            except Exception:
                raise APIError(409, "Hub masih dipakai oleh transaksi atau produk aktif.")
            return 200, {"deleted": int(m_hub.group(1))}

        if path == "/api/admin/edges":
            _authenticate(headers, ["admin"])
            if method == "GET":
                edges = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT j.*, a.kode_node AS awal_kode, a.nama_hub AS awal_nama,
                               b.kode_node AS akhir_kode, b.nama_hub AS akhir_nama
                        FROM jalur_distribusi j
                        JOIN drop_point_bandar_lampung a ON j.jalur_awal_id = a.id
                        JOIN drop_point_bandar_lampung b ON j.jalur_akhir_id = b.id
                        ORDER BY j.is_deleted ASC, j.id ASC
                        """
                    ).fetchall()
                )
                return 200, {"edges": edges}
            if method == "POST":
                _require_fields(data, ["jalur_awal_id", "jalur_akhir_id", "nama_ruas_jalan", "jarak_km"])
                awal, akhir = int(data["jalur_awal_id"]), int(data["jalur_akhir_id"])
                if awal == akhir:
                    raise APIError(400, "Hub awal dan hub akhir harus berbeda.")
                cur = conn.execute(
                    """
                    INSERT INTO jalur_distribusi (jalur_awal_id, jalur_akhir_id, nama_ruas_jalan, jarak_km, harga_per_kg, status_lalu_lintas, is_deleted)
                    VALUES (?, ?, ?, ?, ?, ?, 0)
                    """,
                    (awal, akhir, data["nama_ruas_jalan"], float(data["jarak_km"]), int(data.get("harga_per_kg") or 200), data.get("status_lalu_lintas") or "Lancar"),
                )
                conn.commit()
                return 201, {"edge": row_to_dict(conn.execute("SELECT * FROM jalur_distribusi WHERE id = ?", (cur.lastrowid,)).fetchone())}

        m_edge = re.fullmatch(r"/api/admin/edges/(\d+)", path)
        if m_edge:
            _authenticate(headers, ["admin"])
            eid = int(m_edge.group(1))
            if method == "PUT":
                _require_fields(data, ["jarak_km", "harga_per_kg", "status_lalu_lintas"])
                conn.execute(
                    "UPDATE jalur_distribusi SET jarak_km=?, harga_per_kg=?, status_lalu_lintas=?, is_deleted=? WHERE id=?",
                    (float(data["jarak_km"]), int(data["harga_per_kg"]), data["status_lalu_lintas"], int(data.get("is_deleted") or 0), eid),
                )
                conn.commit()
                return 200, {"edge": row_to_dict(conn.execute("SELECT * FROM jalur_distribusi WHERE id = ?", (eid,)).fetchone())}
            if method == "DELETE":
                conn.execute("UPDATE jalur_distribusi SET is_deleted = 1 WHERE id = ?", (eid,))
                conn.commit()
                return 200, {"soft_deleted": eid}

        if path == "/api/admin/products" and method == "POST":
            _authenticate(headers, ["admin"])
            _require_fields(data, ["nama_umkm", "hub_asal_id", "nama_produk", "kategori", "harga", "berat_kg", "keterangan_hijau", "stok"])
            cur = conn.execute(
                """
                INSERT INTO produk_umkm_hijau (nama_umkm, hub_asal_id, nama_produk, kategori, harga, berat_kg, keterangan_hijau, stok, gambar, deskripsi)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    data["nama_umkm"],
                    int(data["hub_asal_id"]),
                    data["nama_produk"],
                    data["kategori"],
                    int(data["harga"]),
                    float(data["berat_kg"]),
                    data["keterangan_hijau"],
                    int(data["stok"]),
                    data.get("gambar") or "tapis",
                    data.get("deskripsi") or "",
                ),
            )
            conn.commit()
            return 201, {"product": row_to_dict(conn.execute("SELECT * FROM produk_umkm_hijau WHERE id = ?", (cur.lastrowid,)).fetchone())}

        m_prod = re.fullmatch(r"/api/admin/products/(\d+)", path)
        if m_prod and method == "DELETE":
            _authenticate(headers, ["admin"])
            try:
                conn.execute("DELETE FROM produk_umkm_hijau WHERE id = ?", (int(m_prod.group(1)),))
                conn.commit()
            except Exception:
                raise APIError(409, "Produk sudah memiliki riwayat pesanan.")
            return 200, {"deleted": int(m_prod.group(1))}

        if path == "/api/admin/users":
            _authenticate(headers, ["admin"])
            if method == "GET":
                users = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT u.id, u.nama, u.email, u.role, u.jabatan_tim, u.no_hp, u.alamat, u.drop_point_id, dp.nama_hub
                        FROM users u
                        LEFT JOIN drop_point_bandar_lampung dp ON u.drop_point_id = dp.id
                        ORDER BY u.id
                        """
                    ).fetchall()
                )
                return 200, {"users": users}

        raise APIError(404, f"Endpoint tidak ditemukan: {method} {path}")
    finally:
        conn.close()
