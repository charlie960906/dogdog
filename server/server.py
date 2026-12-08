"""
流浪狗熱點平台 - 後端伺服器（只用 Python 標準函式庫，不需安裝套件）

API：
  POST /api/detections          鏡頭回報（單筆物件或陣列）
       {"camera_id": "CAM-01", "lat": 24.126, "lng": 120.675, "dog_count": 2, "ts": 1765180800}
  GET  /api/hotspots?hours=24   取得時間窗內的熱區、熱力圖點、鏡頭統計、每小時趨勢
  POST /api/reset               清空所有資料（示範用）
其他路徑：提供 web/ 資料夾裡的網頁。

啟動：python server/server.py      然後打開 http://localhost:5050
"""
import argparse
import json
import sqlite3
import sys
import time
from contextlib import closing
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hotspot import camera_summary, find_hotspots, heat_geojson, hourly_counts  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
DB_PATH = ROOT / "server" / "sightings.db"


def connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with closing(connect()) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS sightings (
                id        INTEGER PRIMARY KEY AUTOINCREMENT,
                camera_id TEXT    NOT NULL,
                lat       REAL    NOT NULL,
                lng       REAL    NOT NULL,
                dog_count INTEGER NOT NULL,
                ts        INTEGER NOT NULL
            )""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sightings_ts ON sightings(ts)")
        conn.commit()


def parse_detection(item):
    camera_id = str(item["camera_id"]).strip()[:64]
    lat, lng = float(item["lat"]), float(item["lng"])
    count = int(item["dog_count"])
    ts = int(item.get("ts") or time.time())
    if not camera_id:
        raise ValueError("camera_id 不可空白")
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ValueError("經緯度超出範圍")
    if not (0 <= count <= 1000):
        raise ValueError("dog_count 不合理")
    return camera_id, lat, lng, count, ts


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def log_message(self, fmt, *args):
        if "/api/" in self.path:
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/hotspots":
            return self.get_hotspots(parse_qs(url.query))
        if url.path.startswith("/api/"):
            return self.send_json(404, {"error": "找不到此 API"})
        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/api/detections":
            return self.post_detections()
        if path == "/api/reset":
            with closing(connect()) as conn:
                conn.execute("DELETE FROM sightings")
                conn.commit()
            return self.send_json(200, {"ok": True})
        return self.send_json(404, {"error": "找不到此 API"})

    def post_detections(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length > 5_000_000:
                return self.send_json(413, {"error": "資料太大"})
            data = json.loads(self.rfile.read(length) or b"null")
            items = data if isinstance(data, list) else [data]
            rows = [parse_detection(it) for it in items]
        except (ValueError, KeyError, TypeError, json.JSONDecodeError) as e:
            return self.send_json(400, {"error": f"格式錯誤：{e}"})

        rows = [r for r in rows if r[3] > 0]  # 0 隻 = 不是狗，不需要存
        with closing(connect()) as conn:
            conn.executemany(
                "INSERT INTO sightings (camera_id, lat, lng, dog_count, ts) VALUES (?, ?, ?, ?, ?)", rows)
            conn.commit()
        return self.send_json(201, {"ok": True, "inserted": len(rows)})

    def get_hotspots(self, q):
        try:
            hours = max(1, min(int(q.get("hours", ["24"])[0]), 24 * 30))
            cell_min = max(1, int(q.get("cell_min", ["3"])[0]))
        except ValueError:
            return self.send_json(400, {"error": "參數錯誤"})
        now = int(time.time())
        with closing(connect()) as conn:
            sightings = [dict(r) for r in conn.execute(
                "SELECT camera_id, lat, lng, dog_count, ts FROM sightings WHERE ts >= ? AND ts <= ?",
                (now - hours * 3600, now + 300))]

        return self.send_json(200, {
            "generated_at": now,
            "window_hours": hours,
            "total_dogs": sum(s["dog_count"] for s in sightings),
            "total_reports": len(sightings),
            "hotspots": find_hotspots(sightings, cell_min=cell_min),
            "cameras": camera_summary(sightings),
            "hourly": hourly_counts(sightings, now, min(hours, 168)),
            "heat": heat_geojson(sightings),
        })


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=5050)
    args = p.parse_args()
    init_db()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"流浪狗熱點平台已啟動：http://localhost:{args.port}  （Ctrl+C 結束）")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已關閉")


if __name__ == "__main__":
    main()
