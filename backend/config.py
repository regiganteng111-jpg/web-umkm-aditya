import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATABASE_DIR = os.path.join(BASE_DIR, "database")
DB_PATH = os.environ.get("SIGERGREEN_DB_PATH", os.path.join(DATABASE_DIR, "sigergreen.db"))
SCHEMA_SQLITE_PATH = os.path.join(DATABASE_DIR, "schema_sqlite.sql")
SEED_SQL_PATH = os.path.join(DATABASE_DIR, "seed_bandar_lampung.sql")
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")

TOKEN_SECRET = os.environ.get("SIGERGREEN_SECRET", "sigergreen-bandar-lampung-korah-2023-secret")
TOKEN_TTL_SECONDS = 60 * 60 * 24

CO2_EMISSION_FACTOR_KG_PER_KM = 0.21
DEFAULT_PORT = int(os.environ.get("PORT", "8080"))

TRAFFIC_FACTOR_MAP = {
    "Lancar": 1.0,
    "Padat": 1.25,
    "Macet": 1.6,
}
