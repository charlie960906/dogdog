"""
熱點分析
========
做法（容易在報告中解釋）：
1. 把地圖切成約 150 公尺 x 150 公尺的網格。
2. 統計每個網格在時間窗內（例如 24 小時）出現的狗隻總數。
3. 狗隻數 >= 門檻的網格視為「熱格」。
4. 相鄰（含斜角）的熱格合併成一個「熱區」（連通區塊）。
5. 依熱區總狗數分成 高 / 中 / 低 三個等級。
"""
import math
from collections import defaultdict, deque

CELL_DEG = 0.0015          # 網格大小（度），約 150 公尺
DEFAULT_CELL_MIN = 3       # 一個網格至少要有幾隻狗才算熱格


def _cell_of(lat, lng):
    return (math.floor(lat / CELL_DEG), math.floor(lng / CELL_DEG))


def _distance_m(lat1, lng1, lat2, lng2):
    """兩點距離（公尺），Haversine 公式。"""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def find_hotspots(sightings, cell_min=DEFAULT_CELL_MIN):
    """sightings: [{lat, lng, dog_count, camera_id}, ...] → 熱區清單（狗數多的在前）"""
    cells = defaultdict(lambda: {"dogs": 0, "lat_w": 0.0, "lng_w": 0.0, "cameras": set()})
    for s in sightings:
        c = cells[_cell_of(s["lat"], s["lng"])]
        n = s["dog_count"]
        c["dogs"] += n
        c["lat_w"] += s["lat"] * n
        c["lng_w"] += s["lng"] * n
        c["cameras"].add(s["camera_id"])

    hot = {k for k, c in cells.items() if c["dogs"] >= cell_min}
    visited = set()
    clusters = []

    for start in hot:
        if start in visited:
            continue
        # BFS 找出相連的熱格
        group, queue = [], deque([start])
        visited.add(start)
        while queue:
            cur = queue.popleft()
            group.append(cur)
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    nb = (cur[0] + di, cur[1] + dj)
                    if nb in hot and nb not in visited:
                        visited.add(nb)
                        queue.append(nb)

        dogs = sum(cells[k]["dogs"] for k in group)
        lat = sum(cells[k]["lat_w"] for k in group) / dogs
        lng = sum(cells[k]["lng_w"] for k in group) / dogs
        cameras = set().union(*(cells[k]["cameras"] for k in group))
        # 半徑：中心到最遠網格中心的距離，再加半個網格
        half = CELL_DEG * 111000 / 2
        radius = max(
            _distance_m(lat, lng, (k[0] + 0.5) * CELL_DEG, (k[1] + 0.5) * CELL_DEG)
            for k in group
        ) + half
        clusters.append({
            "lat": round(lat, 6),
            "lng": round(lng, 6),
            "dogs": dogs,
            "cells": len(group),
            "cameras": sorted(cameras),
            "radius_m": round(max(radius, 80)),
        })

    clusters.sort(key=lambda c: c["dogs"], reverse=True)
    top = clusters[0]["dogs"] if clusters else 0
    for i, c in enumerate(clusters, 1):
        c["rank"] = i
        ratio = c["dogs"] / top
        c["level"] = "高" if ratio >= 0.6 else ("中" if ratio >= 0.3 else "低")
    return clusters


def heat_geojson(sightings):
    """熱力圖用的點資料：同一位置合併，權重 = 狗數。"""
    agg = defaultdict(int)
    for s in sightings:
        agg[(round(s["lat"], 5), round(s["lng"], 5))] += s["dog_count"]
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lng, lat]},
                "properties": {"dogs": n},
            }
            for (lat, lng), n in agg.items()
        ],
    }


def camera_summary(sightings):
    """每支鏡頭在時間窗內的狗數統計。"""
    cams = {}
    for s in sightings:
        c = cams.setdefault(s["camera_id"], {"camera_id": s["camera_id"], "dogs": 0, "reports": 0,
                                             "lat_sum": 0.0, "lng_sum": 0.0, "last_ts": 0})
        c["dogs"] += s["dog_count"]
        c["reports"] += 1
        c["lat_sum"] += s["lat"]
        c["lng_sum"] += s["lng"]
        c["last_ts"] = max(c["last_ts"], s["ts"])
    out = []
    for c in cams.values():
        out.append({
            "camera_id": c["camera_id"],
            "dogs": c["dogs"],
            "reports": c["reports"],
            "lat": round(c["lat_sum"] / c["reports"], 6),
            "lng": round(c["lng_sum"] / c["reports"], 6),
            "last_ts": c["last_ts"],
        })
    out.sort(key=lambda c: c["dogs"], reverse=True)
    return out


def hourly_counts(sightings, now, hours):
    """每小時狗數（給趨勢圖用），最舊的在前。"""
    buckets = [0] * hours
    for s in sightings:
        idx = hours - 1 - int((now - s["ts"]) // 3600)
        if 0 <= idx < hours:
            buckets[idx] += s["dog_count"]
    return buckets
