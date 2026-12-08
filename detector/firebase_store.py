"""
把鏡頭的偵測結果上傳到 Firebase Cloud Firestore
==============================================
每一筆回報 = sightings 集合裡的一份文件：
    {
      "camera_id": "CAM-01 東側門",
      "lat": 24.1225, "lng": 120.6795,
      "dog_count": 2,
      "ts": 1765180800,            # Unix 時間（秒）
      "created_at": <伺服器時間>
    }

用 Firebase Admin SDK + 服務帳戶金鑰（serviceAccountKey.json）登入，
所以 Firestore 規則可以設成「網站只能讀、不能寫」，比較安全。
"""
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, firestore

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_KEY = ROOT / "serviceAccountKey.json"
COLLECTION = "sightings"
BATCH_LIMIT = 500  # Firestore 一次批次寫入最多 500 筆

_db = None


def get_db(key_path=None):
    """初始化 Firebase（只做一次），回傳 Firestore 用戶端。"""
    global _db
    if _db is not None:
        return _db
    key = Path(key_path) if key_path else DEFAULT_KEY
    if not key.exists():
        raise SystemExit(
            f"找不到 Firebase 金鑰：{key}\n"
            "請到 Firebase 主控台 → 專案設定 → 服務帳戶 → 產生新的私密金鑰，"
            "下載後改名為 serviceAccountKey.json 放在專案資料夾。"
        )
    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(str(key)))
    _db = firestore.client()
    return _db


def _validate(r):
    lat, lng, n = float(r["lat"]), float(r["lng"]), int(r["dog_count"])
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ValueError(f"經緯度超出範圍：{lat}, {lng}")
    if not (0 <= n <= 1000):
        raise ValueError(f"dog_count 不合理：{n}")
    return {
        "camera_id": str(r["camera_id"])[:64],
        "lat": lat,
        "lng": lng,
        "dog_count": n,
        "ts": int(r["ts"]),
        "source": str(r.get("source", "sim"))[:16],  # yolo = 真的鏡頭、sim = 模擬
        "created_at": firestore.SERVER_TIMESTAMP,
    }


def add_sightings(reports, key_path=None):
    """上傳多筆回報；0 隻（不是狗）的不上傳。回傳實際上傳筆數。"""
    db = get_db(key_path)
    docs = [_validate(r) for r in reports if int(r["dog_count"]) > 0]
    col = db.collection(COLLECTION)
    for i in range(0, len(docs), BATCH_LIMIT):
        batch = db.batch()
        for d in docs[i:i + BATCH_LIMIT]:
            batch.set(col.document(), d)
        batch.commit()
    return len(docs)


def clear_sightings(key_path=None):
    """刪除 sightings 集合裡的所有文件（示範用）。回傳刪除筆數。"""
    db = get_db(key_path)
    col = db.collection(COLLECTION)
    deleted = 0
    while True:
        snaps = list(col.limit(BATCH_LIMIT).stream())
        if not snaps:
            return deleted
        batch = db.batch()
        for s in snaps:
            batch.delete(s.reference)
        batch.commit()
        deleted += len(snaps)
