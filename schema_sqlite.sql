-- ============================================================================
-- SIGER GREEN LOGISTIC — Platform E-Commerce & Optimasi Rute UMKM Hijau
-- Kota Bandar Lampung (Skema Relasional SQLite 3)
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS master_wilayah (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kota TEXT NOT NULL DEFAULT 'Kota Bandar Lampung',
    kecamatan TEXT NOT NULL,
    kelurahan TEXT NOT NULL,
    kode_pos TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drop_point_bandar_lampung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_node TEXT NOT NULL UNIQUE,
    nama_hub TEXT NOT NULL,
    kecamatan TEXT NOT NULL,
    alamat_lengkap TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    svg_x REAL DEFAULT 0,
    svg_y REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('customer', 'admin', 'angkutan', 'kurir')),
    jabatan_tim TEXT NOT NULL,
    no_hp TEXT NOT NULL,
    alamat TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    drop_point_id INTEGER REFERENCES drop_point_bandar_lampung(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS jalur_distribusi (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jalur_awal_id INTEGER NOT NULL REFERENCES drop_point_bandar_lampung(id) ON DELETE CASCADE,
    jalur_akhir_id INTEGER NOT NULL REFERENCES drop_point_bandar_lampung(id) ON DELETE CASCADE,
    nama_ruas_jalan TEXT NOT NULL,
    jarak_km REAL NOT NULL CHECK (jarak_km > 0),
    harga_per_kg INTEGER NOT NULL DEFAULT 200 CHECK (harga_per_kg >= 0),
    status_lalu_lintas TEXT NOT NULL DEFAULT 'Lancar' CHECK (status_lalu_lintas IN ('Lancar', 'Padat', 'Macet')),
    is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
    CHECK (jalur_awal_id <> jalur_akhir_id)
);

CREATE TABLE IF NOT EXISTS produk_umkm_hijau (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_umkm TEXT NOT NULL,
    hub_asal_id INTEGER NOT NULL REFERENCES drop_point_bandar_lampung(id),
    nama_produk TEXT NOT NULL,
    kategori TEXT NOT NULL,
    harga INTEGER NOT NULL CHECK (harga >= 0),
    berat_kg REAL NOT NULL CHECK (berat_kg > 0),
    keterangan_hijau TEXT NOT NULL,
    stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0),
    gambar TEXT NOT NULL,
    deskripsi TEXT
);

CREATE TABLE IF NOT EXISTS transaksi_pesanan (
    no_transaksi TEXT PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES users(id),
    produk_id INTEGER NOT NULL REFERENCES produk_umkm_hijau(id),
    hub_asal_id INTEGER NOT NULL REFERENCES drop_point_bandar_lampung(id),
    hub_tujuan_id INTEGER NOT NULL REFERENCES drop_point_bandar_lampung(id),
    alamat_pengiriman TEXT NOT NULL,
    latitude_tujuan REAL NOT NULL,
    longitude_tujuan REAL NOT NULL,
    berat_kg REAL NOT NULL,
    total_harga_produk INTEGER NOT NULL,
    jarak_optimal_km REAL NOT NULL,
    jarak_non_optimal_km REAL NOT NULL DEFAULT 0,
    rute_terpilih TEXT NOT NULL,
    ongkir_total INTEGER NOT NULL,
    co2_dihemat_kg REAL NOT NULL,
    status_pengiriman TEXT NOT NULL DEFAULT 'menunggu_pickup'
        CHECK (status_pengiriman IN (
            'menunggu_pickup',
            'proses_angkutan',
            'tiba_di_hub',
            'dalam_pengantaran',
            'selesai'
        )),
    angkutan_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    kurir_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    penerima_aktual TEXT,
    catatan_serah_terima TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS detail_pesanan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    no_transaksi TEXT NOT NULL REFERENCES transaksi_pesanan(no_transaksi) ON DELETE CASCADE,
    produk_id INTEGER NOT NULL REFERENCES produk_umkm_hijau(id),
    qty INTEGER NOT NULL CHECK (qty > 0),
    harga_satuan INTEGER NOT NULL,
    berat_satuan_kg REAL NOT NULL,
    subtotal INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS log_tracking (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    no_transaksi TEXT NOT NULL REFERENCES transaksi_pesanan(no_transaksi) ON DELETE CASCADE,
    aktor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL,
    keterangan_lokasi TEXT NOT NULL,
    catatan TEXT,
    timestamp TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_sg_jalur_aktif ON jalur_distribusi(is_deleted, jalur_awal_id, jalur_akhir_id);
CREATE INDEX IF NOT EXISTS idx_sg_trx_status ON transaksi_pesanan(status_pengiriman);
CREATE INDEX IF NOT EXISTS idx_sg_tracking_trx ON log_tracking(no_transaksi);
