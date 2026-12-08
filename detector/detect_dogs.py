"""
流浪狗辨識鏡頭（YOLO）
======================
使用 Ultralytics 官方的 YOLOv8 預訓練模型（COCO 資料集，第 16 類 = dog）。
不需要自己訓練：COCO 本來就有「狗」這個類別，
所以「畫面中偵測到 dog → 是小狗；沒偵測到 → 不是小狗」。

每隔一段時間（預設 30 秒）把這段時間內看到的「不同狗隻數」上傳到 Firebase Firestore，
網站再從 Firebase 讀取。需要專案資料夾裡有 serviceAccountKey.json。
用追蹤器（ByteTrack）給每隻狗一個 ID，避免同一隻狗在連續畫面中被重複計算。

用法範例：
    python detector/detect_dogs.py                       # 用電腦鏡頭（按 Q 或關閉視窗結束）
    python detector/detect_dogs.py --source 1            # 第二支鏡頭（例如外接 USB 鏡頭）
    python detector/detect_dogs.py --source dog_video.mp4 --camera-id CAM-02 --lat 24.1213 --lng 120.6750
    python detector/detect_dogs.py --source dog.jpg --no-report
"""
import argparse
import os
import time
from pathlib import Path

import cv2
from ultralytics import YOLO

from demo_config import DEMO_CAMERA
from firebase_store import add_sightings

DOG_CLASS_ID = 16  # COCO 類別編號：16 = dog
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def report(args, dog_count):
    payload = {
        "camera_id": args.camera_id,
        "lat": args.lat,
        "lng": args.lng,
        "dog_count": dog_count,
        "ts": int(time.time()),
        "source": "yolo",
    }
    try:
        add_sightings([payload], key_path=args.key)
        print(f"  -> 已上傳 {dog_count} 隻狗到 Firebase")
    except Exception as e:  # 網路斷線等狀況不要讓鏡頭程式整個停掉
        print(f"  !! 上傳失敗：{e}")


def detect_image(model, args):
    """單張圖片：直接判斷是不是小狗。"""
    res = model.predict(args.source, classes=[DOG_CLASS_ID], conf=args.conf, verbose=False)[0]
    n = len(res.boxes)
    label = f"是小狗（{n} 隻）" if n > 0 else "不是小狗"
    print(f"[{args.source}] {label}")
    if not args.no_show:
        res.show()
    if n > 0 and not args.no_report:
        report(args, n)


def open_source(source):
    """打開鏡頭或影片。Windows 的電腦鏡頭用 DirectShow 開比較快。"""
    if isinstance(source, int) and os.name == "nt":
        cap = cv2.VideoCapture(source, cv2.CAP_DSHOW)
        if cap.isOpened():
            return cap
    return cv2.VideoCapture(source)


def draw_overlay(img, n_now, window_count, remain, uploading):
    """在畫面左上角畫狀態（OpenCV 不支援中文字，所以用英文）。"""
    if n_now > 0:
        text, color = f"DOG x{n_now}", (0, 200, 0)
    else:
        text, color = "NO DOG", (160, 160, 160)
    cv2.rectangle(img, (0, 0), (360, 78), (0, 0, 0), -1)
    cv2.putText(img, text, (10, 34), cv2.FONT_HERSHEY_SIMPLEX, 1.0, color, 2)
    sub = f"this window: {window_count} dog(s) | " + (f"upload in {remain:.0f}s" if uploading else "upload OFF")
    cv2.putText(img, sub, (10, 62), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
    cv2.putText(img, "Q: quit", (img.shape[1] - 90, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 2)


def detect_stream(model, args):
    """電腦鏡頭 / 影片 / RTSP：持續偵測，每個時間窗上傳一次。"""
    source = int(args.source) if args.source.isdigit() else args.source
    cap = open_source(source)
    if not cap.isOpened():
        raise SystemExit(
            f"打不開來源：{args.source}\n"
            "如果是電腦鏡頭：\n"
            "  1. 關掉正在用鏡頭的程式（Teams、Line、相機 App、Google Meet 分頁…）\n"
            "  2. Windows 設定 → 隱私權與安全性 → 相機 → 開啟「讓傳統型應用程式存取您的相機」\n"
            "  3. 有外接鏡頭的話試試 --source 1"
        )

    win = "Stray Dog Camera"
    seen_ids = set()      # 這個時間窗內看過的狗 ID（同一隻狗只算一次）
    max_in_frame = 0      # 追蹤器還沒給 ID 時的備援：單一畫面最多幾隻
    window_start = time.time()
    last_state = None
    uploading = not args.no_report

    def flush():
        nonlocal max_in_frame, window_start
        count = max(len(seen_ids), max_in_frame)
        stamp = time.strftime("%H:%M:%S")
        print(f"[{stamp}] 這 {args.report_every:.0f} 秒：{'是小狗，共 ' + str(count) + ' 隻' if count else '沒有小狗'}")
        if count > 0 and uploading:
            report(args, count)
        seen_ids.clear()
        max_in_frame = 0
        window_start = time.time()

    print(f"鏡頭啟動：{args.camera_id}（{args.lat}, {args.lng}），每 {args.report_every:.0f} 秒"
          f"{'上傳一次到 Firebase' if uploading else '統計一次（不上傳）'}。按 Q 或關閉視窗結束。")
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                if isinstance(source, int):
                    print("讀不到鏡頭畫面，結束。")
                break

            res = model.track(frame, classes=[DOG_CLASS_ID], conf=args.conf, persist=True, verbose=False)[0]
            n = len(res.boxes)
            max_in_frame = max(max_in_frame, n)
            if res.boxes.id is not None:
                seen_ids.update(int(i) for i in res.boxes.id.tolist())

            state = n > 0
            if state != last_state:
                print(f"[{time.strftime('%H:%M:%S')}] {'是小狗（' + str(n) + ' 隻）' if state else '不是小狗'}")
                last_state = state

            if time.time() - window_start >= args.report_every:
                flush()

            if not args.no_show:
                img = res.plot()
                remain = args.report_every - (time.time() - window_start)
                draw_overlay(img, n, max(len(seen_ids), max_in_frame), remain, uploading)
                cv2.imshow(win, img)
                key = cv2.waitKey(1) & 0xFF
                if key in (ord("q"), ord("Q"), 27):
                    break
                if cv2.getWindowProperty(win, cv2.WND_PROP_VISIBLE) < 1:
                    break
    except KeyboardInterrupt:
        pass
    finally:
        # 結束前把最後這段時間的結果也送出去
        if max(len(seen_ids), max_in_frame) > 0:
            flush()
        cap.release()
        cv2.destroyAllWindows()
        print("鏡頭已關閉")


def main():
    p = argparse.ArgumentParser(description="YOLO 流浪狗辨識鏡頭")
    p.add_argument("--source", default="0", help="0 = 電腦攝影機；或影片 / 圖片路徑 / RTSP 網址")
    # 預設 = 熱區 #1 那支鏡頭（demo_config.py），現場演示時偵測到的狗會直接加到熱區 #1
    p.add_argument("--camera-id", default=DEMO_CAMERA["camera_id"], help="鏡頭名稱（會顯示在地圖上）")
    p.add_argument("--lat", type=float, default=DEMO_CAMERA["lat"], help="鏡頭所在緯度（假裝鏡頭裝在哪裡）")
    p.add_argument("--lng", type=float, default=DEMO_CAMERA["lng"], help="鏡頭所在經度")
    p.add_argument("--key", help="Firebase 服務帳戶金鑰路徑（預設：專案資料夾/serviceAccountKey.json）")
    p.add_argument("--report-every", type=float, default=10,
                   help="每幾秒上傳一次（只有看到狗才會上傳，演示用 10 秒反應比較快）")
    p.add_argument("--conf", type=float, default=0.4, help="信心門檻 (0~1)")
    p.add_argument("--model", default="yolov8n.pt", help="YOLO 權重檔（第一次會自動下載）")
    p.add_argument("--show", action="store_true", help=argparse.SUPPRESS)  # 舊參數，現在預設就會顯示
    p.add_argument("--no-show", action="store_true", help="不顯示偵測畫面")
    p.add_argument("--no-report", action="store_true", help="只辨識，不上傳 Firebase")
    args = p.parse_args()

    model = YOLO(args.model)
    if Path(args.source).suffix.lower() in IMAGE_EXTS:
        detect_image(model, args)
    else:
        detect_stream(model, args)


if __name__ == "__main__":
    main()
