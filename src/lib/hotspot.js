// 熱點分析（在瀏覽器裡計算）
// 1. 把地圖切成約 150 公尺 x 150 公尺的網格
// 2. 統計每個網格在時間窗內出現的狗隻總數
// 3. 狗隻數 >= 門檻的網格視為「熱格」
// 4. 相鄰（含斜角）的熱格合併成一個「熱區」
// 5. 依熱區總狗數分成 高 / 中 / 低

export const CELL_DEG = 0.0015; // 網格大小（度），約 150 公尺
export const DEFAULT_CELL_MIN = 3; // 一格至少幾隻狗才算熱格

const cellOf = (lat, lng) => [Math.floor(lat / CELL_DEG), Math.floor(lng / CELL_DEG)];
const keyOf = (i, j) => `${i},${j}`;

function distanceM(lat1, lng1, lat2, lng2) {
  const r = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const p1 = toRad(lat1), p2 = toRad(lat2);
  const dp = p2 - p1, dl = toRad(lng2 - lng1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

/** sightings: [{lat, lng, dog_count, camera_id, ts}] → 熱區（狗數多的在前） */
export function findHotspots(sightings, cellMin = DEFAULT_CELL_MIN) {
  const cells = new Map();
  for (const s of sightings) {
    const [i, j] = cellOf(s.lat, s.lng);
    const k = keyOf(i, j);
    if (!cells.has(k)) cells.set(k, { i, j, dogs: 0, latW: 0, lngW: 0, cameras: new Set() });
    const c = cells.get(k);
    c.dogs += s.dog_count;
    c.latW += s.lat * s.dog_count;
    c.lngW += s.lng * s.dog_count;
    c.cameras.add(s.camera_id);
  }

  const hot = new Set([...cells].filter(([, c]) => c.dogs >= cellMin).map(([k]) => k));
  const visited = new Set();
  const clusters = [];

  for (const start of hot) {
    if (visited.has(start)) continue;
    const group = [];
    const queue = [start];
    visited.add(start);
    while (queue.length) {
      const cur = cells.get(queue.shift());
      group.push(cur);
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const nb = keyOf(cur.i + di, cur.j + dj);
          if (hot.has(nb) && !visited.has(nb)) {
            visited.add(nb);
            queue.push(nb);
          }
        }
      }
    }

    const dogs = group.reduce((a, c) => a + c.dogs, 0);
    const lat = group.reduce((a, c) => a + c.latW, 0) / dogs;
    const lng = group.reduce((a, c) => a + c.lngW, 0) / dogs;
    const cameras = new Set(group.flatMap((c) => [...c.cameras]));
    const half = (CELL_DEG * 111000) / 2;
    const radius =
      Math.max(...group.map((c) => distanceM(lat, lng, (c.i + 0.5) * CELL_DEG, (c.j + 0.5) * CELL_DEG))) + half;
    clusters.push({
      lat: round(lat, 6),
      lng: round(lng, 6),
      dogs,
      cells: group.length,
      cameras: [...cameras].sort(),
      radius_m: Math.round(Math.max(radius, 80)),
    });
  }

  clusters.sort((a, b) => b.dogs - a.dogs);
  const top = clusters.length ? clusters[0].dogs : 0;
  clusters.forEach((c, idx) => {
    c.rank = idx + 1;
    const ratio = c.dogs / top;
    c.level = ratio >= 0.6 ? "高" : ratio >= 0.3 ? "中" : "低";
  });
  return clusters;
}

/**
 * 固定熱區：每個監測點一個熱區，沒有資料時次數 = 0。
 * 鏡頭回報：鏡頭名稱相同、或位置落在半徑內，就算進該熱區（每筆只算一次）。
 * 民眾通報（選用）：落在 reportRadius 公尺內的通報，算進「最近」的熱區。
 * 狗數 dogs = 每小時平均隻數 = 時間窗內偵測隻次 ÷ hours（四捨五入到小數 1 位）；total = 原始累計隻次。
 * 熱度分數 score = 每小時平均隻數 + 通報件數 × reportWeight；依分數排名，同分時照 zones 的順序。
 */
export function zoneHotspots(sightings, zones, reports = [], { reportWeight = 0, reportRadius = 300, hours = 1 } = {}) {
  const result = zones.map((z) => ({
    lat: z.lat,
    lng: z.lng,
    dogs: 0,
    total: 0,
    reports: 0,
    score: 0,
    cells: 1,
    cameras: [z.camera_id],
    radius_m: z.radius_m || 150,
  }));
  for (const s of sightings) {
    let idx = zones.findIndex((z) => z.camera_id === s.camera_id);
    if (idx < 0) idx = zones.findIndex((z) => distanceM(z.lat, z.lng, s.lat, s.lng) <= (z.radius_m || 150));
    if (idx >= 0) result[idx].total += s.dog_count;
  }
  for (const r of reports) {
    const idx = nearestZoneIndex(zones, r.lat, r.lng, reportRadius);
    if (idx >= 0) result[idx].reports += 1;
  }
  const div = Math.max(hours, 1);
  result.forEach((h) => {
    h.dogs = round(h.total / div, 1);
    h.score = round(h.dogs + h.reports * reportWeight, 1);
  });
  result.sort((a, b) => b.score - a.score); // 穩定排序：同分維持原順序
  const top = result.length ? result[0].score : 0;
  result.forEach((h, i) => {
    h.rank = i + 1;
    const ratio = top > 0 ? h.score / top : 0;
    h.level = h.score === 0 ? "無" : ratio >= 0.6 ? "高" : ratio >= 0.3 ? "中" : "低";
  });
  return result;
}

/** 找出 maxM 公尺內最近的監測點；都太遠就回傳 -1 */
export function nearestZoneIndex(zones, lat, lng, maxM) {
  let best = -1;
  let bestD = Infinity;
  zones.forEach((z, i) => {
    const d = distanceM(z.lat, z.lng, lat, lng);
    if (d <= maxM && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

export { distanceM };

/** 熱力圖用的點：同一位置合併，權重 = 狗數 */
export function heatGeojson(sightings) {
  const agg = new Map();
  for (const s of sightings) {
    const k = `${round(s.lat, 5)},${round(s.lng, 5)}`;
    agg.set(k, (agg.get(k) || 0) + s.dog_count);
  }
  return {
    type: "FeatureCollection",
    features: [...agg].map(([k, dogs]) => {
      const [lat, lng] = k.split(",").map(Number);
      return { type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { dogs } };
    }),
  };
}

/** 每支鏡頭的統計 */
export function cameraSummary(sightings) {
  const cams = new Map();
  for (const s of sightings) {
    if (!cams.has(s.camera_id)) cams.set(s.camera_id, { camera_id: s.camera_id, dogs: 0, reports: 0, latSum: 0, lngSum: 0, last_ts: 0 });
    const c = cams.get(s.camera_id);
    c.dogs += s.dog_count;
    c.reports += 1;
    c.latSum += s.lat;
    c.lngSum += s.lng;
    c.last_ts = Math.max(c.last_ts, s.ts);
  }
  return [...cams.values()]
    .map((c) => ({
      camera_id: c.camera_id,
      dogs: c.dogs,
      reports: c.reports,
      lat: round(c.latSum / c.reports, 6),
      lng: round(c.lngSum / c.reports, 6),
      last_ts: c.last_ts,
    }))
    .sort((a, b) => b.dogs - a.dogs);
}

/**
 * 實際有資料的小時數：從時間窗內最早一筆回報到現在（至少 1 小時、最多 hours）。
 * 資料只累積了 24 小時卻選「最近 7 天」時，用 24 去平均，才不會把平均值稀釋掉。
 */
export function coveredHours(sightings, now, hours) {
  if (!sightings.length) return Math.max(hours, 1);
  const first = Math.min(...sightings.map((s) => s.ts));
  return Math.min(Math.max(Math.ceil((now - first) / 3600), 1), Math.max(hours, 1));
}

/** 每小時狗數（最舊的在前） */
export function hourlyCounts(sightings, now, hours) {
  const buckets = new Array(hours).fill(0);
  for (const s of sightings) {
    const idx = hours - 1 - Math.floor((now - s.ts) / 3600);
    if (idx >= 0 && idx < hours) buckets[idx] += s.dog_count;
  }
  return buckets;
}

/**
 * 同一個地點（約 1 公尺內）的民眾通報合併成一個地圖點，避免圓點和字疊在一起。
 * 回傳 GeoJSON：count = 件數；source = 'found' / 'lost' / 'mixed'；items = 該點所有通報（JSON 字串）
 */
export function reportPointsGeojson(reports) {
  const groups = new Map();
  for (const r of reports) {
    const k = `${round(r.lat, 5)},${round(r.lng, 5)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return {
    type: "FeatureCollection",
    features: [...groups.values()].map((list) => {
      const sources = new Set(list.map((r) => r.source));
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [list[0].lng, list[0].lat] },
        properties: {
          count: list.length,
          source: sources.size > 1 ? "mixed" : list[0].source,
          label: list.length > 1 ? String(list.length) : list[0].source === "lost" ? "失" : "發",
          items: JSON.stringify(
            list.map((r) => ({ id: r.id, source: r.source, sourceLabel: r.sourceLabel, name: r.name, date: r.date, location: r.location, zoneCamera: r.zoneCamera || "" }))
          ),
        },
      };
    }),
  };
}
