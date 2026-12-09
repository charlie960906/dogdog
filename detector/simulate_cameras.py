"""
模擬 YOLO 鏡頭（沒有真的鏡頭時，用來產生示範資料）
================================================
假裝中興大學附近裝了幾支 YOLO 鏡頭，產生「過去 24 小時」的流浪狗回報，
上傳到 Firebase Firestore，再用 --live 持續即時回報，網頁地圖就會看到熱點在變化。

※ 鏡頭位置與狗數都是隨機模擬的，不是真實資料。
※ 需要專案資料夾裡有 serviceAccountKey.json（見「Firebase設定教學.md」）。

用法：
    python detector/simulate_cameras.py                 # 上傳過去 24 小時的模擬資料
    python detector/simulate_cameras.py --live          # 上傳後每 10 秒即時回報一次
    python detector/simulate_cameras.py --reset --live  # 先清空 Firebase 上的舊資料
"""
import argparse
import math
import random
import time

from demo_config import DEMO_CAMERA
from firebase_store import add_sightings, clear_sightings

# 虛擬鏡頭：名稱、位置、熱門程度 rate = 一整天平均每小時幾隻狗（網頁熱區顯示的就是這個平均，約 1～10 隻）
# ※ 電腦鏡頭那支（demo_config.py 的 CAM-03）永遠不模擬，它的資料只來自 detect_dogs.py
CAMERAS = [
    {"camera_id": "CAM-01 東側門",     "lat": 24.1225, "lng": 120.6795, "rate": 7.8},
    {"camera_id": "CAM-02 圖書館旁",   "lat": 24.1213, "lng": 120.6750, "rate": 4.8},
    {"camera_id": "CAM-04 宿舍區",     "lat": 24.1255, "lng": 120.6720, "rate": 3.5},
    {"camera_id": "CAM-05 校外街口",   "lat": 24.1290, "lng": 120.6810, "rate": 8.3},
    {"camera_id": "CAM-06 市場周邊",   "lat": 24.1150, "lng": 120.6830, "rate": 6.2},
    {"camera_id": "CAM-07 公園",       "lat": 24.1300, "lng": 120.6690, "rate": 2.2},
    {"camera_id": "CAM-08 停車場",     "lat": 24.1170, "lng": 120.6700, "rate": 1.7},
]
# 保險：電腦鏡頭的名稱不能出現在模擬清單裡
CAMERAS = [c for c in CAMERAS if c["camera_id"] != DEMO_CAMERA["camera_id"]]


def _raw_activity(hour):
    # 用「離某時刻幾小時」繞一圈計算，23 點和 0 點才會接得起來
    def bump(center, width):
        d = min(abs(hour - center), 24 - abs(hour - center))
        return math.exp(-(d ** 2) / width)
    return 1.0 + 0.35 * bump(6.5, 8) + 0.45 * bump(20.5, 12)


_MEAN = sum(_raw_activity(h) for h in range(24)) / 24


def activity(hour):
    """一天中流浪狗的活動量（24 小時平均 = 1）：清晨與傍晚到晚上比較多、白天和深夜比較少。"""
    return _raw_activity(hour) / _MEAN


def poisson(lam):
    # Knuth 演算法，lam 不大時夠用
    limit, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= limit:
            return k
        k += 1


def make_report(cam, ts, count):
    return {
        "camera_id": cam["camera_id"],
        # 同一支鏡頭看到的範圍有幾十公尺，加一點抖動讓熱力圖更自然
        "lat": round(cam["lat"] + random.uniform(-0.0003, 0.0003), 6),
        "lng": round(cam["lng"] + random.uniform(-0.0003, 0.0003), 6),
        "dog_count": count,
        "ts": int(ts),
        "source": "sim",
    }


def upload(reports, args):
    if args.dry_run:
        return len(reports)
    return add_sightings(reports, key_path=args.key)


def seed_history(args, hours):
    now = time.time()
    reports = []
    for h in range(hours, 0, -1):
        start = now - h * 3600
        hour_of_day = time.localtime(start).tm_hour
        for cam in CAMERAS:
            # 每小時 6 次回報（每 10 分鐘一次）
            for slot in range(6):
                lam = cam["rate"] * activity(hour_of_day) / 6
                n = poisson(lam)
                if n > 0:
                    reports.append(make_report(cam, start + slot * 600 + random.uniform(0, 600), n))
    print(f"※ {DEMO_CAMERA['camera_id'].split()[0]}使用電腦鏡頭實際辨識 不使用模擬資料")
    inserted = upload(reports, args)
    total = sum(r["dog_count"] for r in reports)
    where = "（測試模式，未上傳）" if args.dry_run else "到 Firebase"
    print(f"已上傳過去 {hours} 小時的模擬資料{where}：{inserted} 筆回報、共 {total} 隻次")


def live(args, interval):
    print(f"傳送模擬資料，每{interval:g}秒回報一次（Ctrl+C 停止）")
    print(f"※ {DEMO_CAMERA['camera_id'].split()[0]}使用電腦鏡頭實際辨識 不使用模擬資料")
    while True:
        hour_of_day = time.localtime().tm_hour
        batch = []
        for cam in CAMERAS:
            # 每輪的期望值 = 每小時 rate × 活動量 × (間隔秒數 / 3600)，即時資料才會跟過去資料同一個量級
            n = poisson(cam["rate"] * activity(hour_of_day) * interval / 3600)
            if n > 0:
                batch.append(make_report(cam, time.time(), n))
        if batch:
            upload(batch, args)
            msg = "、".join(f"{b['camera_id'].split()[0]}:{b['dog_count']}隻" for b in batch)
            print(f"[{time.strftime('%H:%M:%S')}] 是小狗 → {msg}")
        else:
            print(f"[{time.strftime('%H:%M:%S')}] 這輪沒有偵測到小狗")
        time.sleep(interval)


def main():
    p = argparse.ArgumentParser(description="模擬 YOLO 流浪狗鏡頭")
    p.add_argument("--key", help="Firebase 服務帳戶金鑰路徑（預設：專案資料夾/serviceAccountKey.json）")
    p.add_argument("--hours", type=int, default=24, help="要產生過去幾小時的資料（0 = 不產生）")
    p.add_argument("--live", action="store_true", help="持續即時回報")
    p.add_argument("--interval", type=float, default=10,
                   help="即時回報間隔（秒）。免費方案每天限 2 萬次寫入，不要設太小")
    p.add_argument("--reset", action="store_true", help="先清空 Firebase 上的舊資料")
    p.add_argument("--seed", type=int, help="亂數種子（固定後每次結果一樣）")
    p.add_argument("--dry-run", action="store_true", help="只產生資料、不上傳（測試用）")
    args = p.parse_args()

    if args.seed is not None:
        random.seed(args.seed)
    if args.reset and not args.dry_run:
        print(f"已清空 Firebase 上的舊資料：{clear_sightings(key_path=args.key)} 筆")
    if args.hours > 0:
        seed_history(args, args.hours)
    if args.live:
        try:
            live(args, args.interval)
        except KeyboardInterrupt:
            print("\n停止模擬")


if __name__ == "__main__":
    main()
