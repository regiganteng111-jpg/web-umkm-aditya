import json
import os
import sqlite3
from typing import Any, Dict, List, Optional

from backend.auth import hash_password
from backend.config import DB_PATH, SCHEMA_SQLITE_PATH, SEED_SQL_PATH
from backend.dijkstra import run_dijkstra


def get_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    path = db_path or DB_PATH
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def rows_to_dicts(rows: List[sqlite3.Row]) -> List[Dict[str, Any]]:
    return [dict(r) for r in rows]


def row_to_dict(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    return dict(row) if row is not None else None


def init_db(db_path: Optional[str] = None) -> None:
    conn = get_connection(db_path)
    try:
        with open(SCHEMA_SQLITE_PATH, "r", encoding="utf-8") as f:
            conn.executescript(f.read())

        count = conn.execute("SELECT COUNT(*) FROM drop_point_bandar_lampung").fetchone()[0]
        if count == 0:
            with open(SEED_SQL_PATH, "r", encoding="utf-8") as f:
                conn.executescript(f.read())

            demo_pass = hash_password("sigergreen123")
            users_seed = [
                (
                    1,
                    "Naysila Julia Sarendra",
                    "naysila@sigergreen.id",
                    demo_pass,
                    "customer",
                    "Pembeli (Pelanggan UMKM)",
                    "0812-7200-1001",
                    "Jl. Way Rarem No. 12, Pahoman / Teluk Betung, Bandar Lampung",
                    -5.439500,
                    105.265200,
                    6,
                ),
                (
                    2,
                    "Aditya Prabowo",
                    "aditya@sigergreen.id",
                    demo_pass,
                    "admin",
                    "Admin Sistem & Jaringan Rute",
                    "0811-7200-1002",
                    "Kantor Pengelola Jaringan Rute, Tanjung Karang Pusat, Bandar Lampung",
                    -5.417500,
                    105.259500,
                    5,
                ),
                (
                    3,
                    "Rama Alya",
                    "rama@sigergreen.id",
                    demo_pass,
                    "angkutan",
                    "Petugas Angkutan (Armada Hub)",
                    "0813-7200-1003",
                    "Pool Armada Hub Kemiling, Jl. Teuku Cik Ditiro, Bandar Lampung",
                    -5.398500,
                    105.211000,
                    1,
                ),
                (
                    4,
                    "Raysha Juliana Putri",
                    "raysha@sigergreen.id",
                    demo_pass,
                    "kurir",
                    "Kurir Pengantar",
                    "0852-7200-1004",
                    "Pos Kurir Hub Teluk Betung, Jl. Wolter Monginsidi, Bandar Lampung",
                    -5.442000,
                    105.266000,
                    6,
                ),
            ]
            conn.executemany(
                """
                INSERT INTO users (id, nama, email, password, role, jabatan_tim, no_hp, alamat, latitude, longitude, drop_point_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                users_seed,
            )

            nodes = rows_to_dicts(conn.execute("SELECT * FROM drop_point_bandar_lampung ORDER BY id").fetchall())
            edges = rows_to_dicts(conn.execute("SELECT * FROM jalur_distribusi WHERE is_deleted = 0").fetchall())

            # Transaksi 1: Studi Kasus Utama (Briket Arang Kelapa 2 kg dari Kemiling ke Teluk Betung = 20 km, Rp 8.000, CO2 hemat 2.31 kg)
            d1 = run_dijkstra(nodes, edges, 1, 6, 2.0)
            conn.execute(
                """
                INSERT INTO transaksi_pesanan (
                    no_transaksi, customer_id, produk_id, hub_asal_id, hub_tujuan_id,
                    alamat_pengiriman, latitude_tujuan, longitude_tujuan,
                    berat_kg, total_harga_produk, jarak_optimal_km, jarak_non_optimal_km,
                    rute_terpilih, ongkir_total, co2_dihemat_kg,
                    status_pengiriman, angkutan_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-2 hours'))
                """,
                (
                    "SGR20261208001",
                    1,
                    1,
                    1,
                    6,
                    "Jl. Way Rarem No. 12, Pahoman / Teluk Betung, Bandar Lampung",
                    -5.439500,
                    105.265200,
                    2.0,
                    45000,
                    d1["jarak_optimal_km"],
                    d1["baseline_route"]["jarak_km"],
                    json.dumps(d1["route_nodes"]),
                    d1["ongkir_total"],
                    d1["green_impact"]["co2_dihemat_kg"],
                    "tiba_di_hub",
                    3,
                ),
            )
            conn.execute(
                "INSERT INTO detail_pesanan (no_transaksi, produk_id, qty, harga_satuan, berat_satuan_kg, subtotal) VALUES (?, ?, ?, ?, ?, ?)",
                ("SGR20261208001", 1, 1, 45000, 2.0, 45000),
            )
            conn.executemany(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan, timestamp) VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime', ?))",
                [
                    ("SGR20261208001", 1, "menunggu_pickup", "UMKM Kelapa Hijau Kemiling (Node 1)", "Pesanan dibuat. Rute tercepat: Kemiling -> Kedaton -> Tanjung Karang -> Teluk Betung (20 km).", "-120 minutes"),
                    ("SGR20261208001", 3, "proses_angkutan", "Hub Kemiling -> Hub Kedaton -> Hub Tanjung Karang", "Diambil oleh Rama Alya (Petugas Angkutan).", "-75 minutes"),
                    ("SGR20261208001", 3, "tiba_di_hub", "Hub Teluk Betung (Node 6)", "Paket tiba di Hub Teluk Betung, siap diantar Raysha Juliana Putri.", "-25 minutes"),
                ],
            )

            # Transaksi 2: Menunggu Pickup Angkutan (Kopi Robusta 1 kg dari Rajabasa ke Tanjung Karang)
            d2 = run_dijkstra(nodes, edges, 2, 5, 1.0)
            conn.execute(
                """
                INSERT INTO transaksi_pesanan (
                    no_transaksi, customer_id, produk_id, hub_asal_id, hub_tujuan_id,
                    alamat_pengiriman, latitude_tujuan, longitude_tujuan,
                    berat_kg, total_harga_produk, jarak_optimal_km, jarak_non_optimal_km,
                    rute_terpilih, ongkir_total, co2_dihemat_kg,
                    status_pengiriman, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-35 minutes'))
                """,
                (
                    "SGR20261208002",
                    1,
                    3,
                    2,
                    5,
                    "Jl. Raden Intan No. 22, Tanjung Karang Pusat, Bandar Lampung",
                    -5.418200,
                    105.260100,
                    1.0,
                    75000,
                    d2["jarak_optimal_km"],
                    d2["baseline_route"]["jarak_km"],
                    json.dumps(d2["route_nodes"]),
                    d2["ongkir_total"],
                    d2["green_impact"]["co2_dihemat_kg"],
                    "menunggu_pickup",
                ),
            )
            conn.execute(
                "INSERT INTO detail_pesanan (no_transaksi, produk_id, qty, harga_satuan, berat_satuan_kg, subtotal) VALUES (?, ?, ?, ?, ?, ?)",
                ("SGR20261208002", 3, 1, 75000, 1.0, 75000),
            )
            conn.execute(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan, timestamp) VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime', '-35 minutes'))",
                ("SGR20261208002", 1, "menunggu_pickup", "Tani Kopi Lestari Sumber Jaya (Hub Rajabasa - Node 2)", "Menunggu petugas angkutan melakukan pickup."),
            )

            # Transaksi 3: Selesai (Pupuk Kompos 3 kg dari Sukarame ke Kedaton)
            d3 = run_dijkstra(nodes, edges, 4, 3, 3.0)
            conn.execute(
                """
                INSERT INTO transaksi_pesanan (
                    no_transaksi, customer_id, produk_id, hub_asal_id, hub_tujuan_id,
                    alamat_pengiriman, latitude_tujuan, longitude_tujuan,
                    berat_kg, total_harga_produk, jarak_optimal_km, jarak_non_optimal_km,
                    rute_terpilih, ongkir_total, co2_dihemat_kg,
                    status_pengiriman, angkutan_id, kurir_id, penerima_aktual, catatan_serah_terima, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-1 day'))
                """,
                (
                    "SGR20261208003",
                    1,
                    4,
                    4,
                    3,
                    "Jl. Teuku Umar Gang Melati No. 7, Kedaton, Bandar Lampung",
                    -5.389100,
                    105.257200,
                    3.0,
                    30000,
                    d3["jarak_optimal_km"],
                    d3["baseline_route"]["jarak_km"],
                    json.dumps(d3["route_nodes"]),
                    d3["ongkir_total"],
                    d3["green_impact"]["co2_dihemat_kg"],
                    "selesai",
                    3,
                    4,
                    "Naysila Julia Sarendra",
                    "Diterima langsung dalam kondisi baik.",
                ),
            )
            conn.execute(
                "INSERT INTO detail_pesanan (no_transaksi, produk_id, qty, harga_satuan, berat_satuan_kg, subtotal) VALUES (?, ?, ?, ?, ?, ?)",
                ("SGR20261208003", 4, 1, 30000, 3.0, 30000),
            )
            conn.executemany(
                "INSERT INTO log_tracking (no_transaksi, aktor_id, status, keterangan_lokasi, catatan, timestamp) VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime', ?))",
                [
                    ("SGR20261208003", 1, "menunggu_pickup", "Bank Sampah Hijau Sukarame (Hub Sukarame - Node 4)", "Pesanan dikonfirmasi", "-24 hours"),
                    ("SGR20261208003", 3, "proses_angkutan", "Hub Sukarame -> Jl. Sultan Agung -> Hub Kedaton", "Diangkut menuju Hub Kedaton", "-22 hours"),
                    ("SGR20261208003", 3, "tiba_di_hub", "Hub Kedaton (Node 3)", "Tiba di Hub tujuan", "-20 hours"),
                    ("SGR20261208003", 4, "dalam_pengantaran", "Hub Kedaton -> Jl. Teuku Umar Gang Melati No. 7", "Raysha mengantar ke alamat penerima", "-19 hours"),
                    ("SGR20261208003", 4, "selesai", "Jl. Teuku Umar Gang Melati No. 7, Kedaton", "Serah terima selesai kepada Naysila Julia Sarendra", "-18 hours"),
                ],
            )

        conn.commit()
    finally:
        conn.close()
