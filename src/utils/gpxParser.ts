import type {
  ActivitySplit,
  ActivityType,
  GpxPoint,
  ParsedActivity,
  TelemetrySample,
} from '../types/gpx';

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function calculateBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLam = toRad(lon2 - lon1);
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  const brng = (toDeg(Math.atan2(y, x)) + 360) % 360;
  return Number.isFinite(brng) ? brng : 0;
}

export function interpolateAngle(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + diff * t) % 360) + 360) % 360;
}

function getChildTextByLocalName(parent: Element, names: string[]): string | null {
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const local = (el.localName || el.tagName.split(':').pop() || '').toLowerCase();
    if (names.includes(local) && el.textContent) {
      return el.textContent.trim();
    }
  }
  return null;
}

function inferActivityType(rawType: string | null, avgSpeedKmh: number): ActivityType {
  const lower = (rawType || '').toLowerCase();
  if (lower.includes('cycl') || lower.includes('ride') || lower.includes('bike') || lower.includes('biking')) {
    return 'ride';
  }
  if (lower.includes('hike') || lower.includes('hiking') || lower.includes('mount')) {
    return 'hike';
  }
  if (lower.includes('walk')) {
    return 'walk';
  }
  if (lower.includes('run') || lower.includes('trail')) {
    return 'run';
  }
  if (avgSpeedKmh > 19) return 'ride';
  return 'run';
}

function smoothNumbers(values: number[], radius: number): number[] {
  const n = values.length;
  if (n <= 2) return [...values];
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let weightSum = 0;
    const start = Math.max(0, i - radius);
    const end = Math.min(n - 1, i + radius);
    for (let j = start; j <= end; j++) {
      const w = radius + 1 - Math.abs(j - i);
      sum += values[j] * w;
      weightSum += w;
    }
    out[i] = sum / weightSum;
  }
  return out;
}

export function parseGpxString(xmlText: string, fileName?: string): ParsedActivity {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Invalid GPX XML file. Please upload a valid .gpx file.');
  }

  let ptElements = Array.from(doc.getElementsByTagName('trkpt'));
  if (ptElements.length === 0) {
    ptElements = Array.from(doc.getElementsByTagName('rtept'));
  }
  if (ptElements.length === 0) {
    ptElements = Array.from(doc.getElementsByTagName('wpt'));
  }

  if (ptElements.length < 2) {
    throw new Error('GPX file must contain at least 2 track points.');
  }

  const trkNameEl = doc.querySelector('trk > name') || doc.querySelector('metadata > name') || doc.querySelector('rte > name');
  const trkTypeEl = doc.querySelector('trk > type');
  const defaultTitle = fileName
    ? fileName.replace(/\.gpx$/i, '').replace(/[_-]+/g, ' ')
    : 'GPX Activity';
  const activityName = trkNameEl?.textContent?.trim() || defaultTitle;
  const rawType = trkTypeEl?.textContent?.trim() || null;

  interface RawPt {
    lat: number;
    lon: number;
    ele: number;
    timeMs: number | null;
    hr?: number;
    cad?: number;
    power?: number;
  }

  const rawPoints: RawPt[] = [];
  let lastValidEle = 0;

  for (const el of ptElements) {
    const lat = parseFloat(el.getAttribute('lat') || '');
    const lon = parseFloat(el.getAttribute('lon') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const eleEl = el.getElementsByTagName('ele')[0];
    const parsedEle = eleEl?.textContent ? parseFloat(eleEl.textContent) : NaN;
    const ele = Number.isFinite(parsedEle) ? parsedEle : lastValidEle;
    if (Number.isFinite(parsedEle)) lastValidEle = parsedEle;

    const timeEl = el.getElementsByTagName('time')[0];
    let timeMs: number | null = null;
    if (timeEl?.textContent) {
      const t = Date.parse(timeEl.textContent.trim());
      if (Number.isFinite(t)) timeMs = t;
    }

    const hrText = getChildTextByLocalName(el, ['hr', 'heartrate']);
    const cadText = getChildTextByLocalName(el, ['cad', 'cadence']);
    const powerText = getChildTextByLocalName(el, ['power', 'watts']);

    const hr = hrText ? parseFloat(hrText) : undefined;
    const cad = cadText ? parseFloat(cadText) : undefined;
    const power = powerText ? parseFloat(powerText) : undefined;

    rawPoints.push({
      lat,
      lon,
      ele,
      timeMs,
      hr: hr && Number.isFinite(hr) ? hr : undefined,
      cad: cad && Number.isFinite(cad) ? cad : undefined,
      power: power && Number.isFinite(power) ? power : undefined,
    });
  }

  if (rawPoints.length < 2) {
    throw new Error('Could not read enough valid GPS coordinates from this GPX.');
  }

  // Filter out duplicate consecutive points with 0 distance & identical timestamp
  const filtered: RawPt[] = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = filtered[filtered.length - 1];
    const curr = rawPoints[i];
    const d = haversineMeters(prev.lat, prev.lon, curr.lat, curr.lon);
    if (d > 0.25 || i === rawPoints.length - 1) {
      filtered.push(curr);
    }
  }

  const hasTimestamps = filtered.every((p) => p.timeMs !== null);
  const smoothedEles = smoothNumbers(
    filtered.map((p) => p.ele),
    Math.min(4, Math.floor(filtered.length / 8))
  );

  // Compute cumulative distance, elapsed time, speeds, and elevation gain/loss
  const points: GpxPoint[] = [];
  let cumDistM = 0;
  let cumGainM = 0;
  let cumLossM = 0;
  let eleAnchor = smoothedEles[0];
  const GAIN_THRESHOLD_M = 1.8;

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  let minEleM = Infinity;
  let maxEleM = -Infinity;

  const startMs = hasTimestamps && filtered[0].timeMs !== null ? filtered[0].timeMs : 0;

  // First pass: raw segment speed
  const rawSpeedsKmh: number[] = new Array(filtered.length).fill(0);
  const rawGradesPct: number[] = new Array(filtered.length).fill(0);

  let movingDurationSec = 0;

  for (let i = 0; i < filtered.length; i++) {
    const p = filtered[i];
    const ele = smoothedEles[i];

    minLon = Math.min(minLon, p.lon);
    minLat = Math.min(minLat, p.lat);
    maxLon = Math.max(maxLon, p.lon);
    maxLat = Math.max(maxLat, p.lat);
    minEleM = Math.min(minEleM, ele);
    maxEleM = Math.max(maxEleM, ele);

    if (i > 0) {
      const prev = filtered[i - 1];
      const segM = haversineMeters(prev.lat, prev.lon, p.lat, p.lon);
      cumDistM += segM;

      const dEle = ele - eleAnchor;
      if (dEle >= GAIN_THRESHOLD_M) {
        cumGainM += dEle;
        eleAnchor = ele;
      } else if (dEle <= -GAIN_THRESHOLD_M) {
        cumLossM += Math.abs(dEle);
        eleAnchor = ele;
      }

      if (hasTimestamps && p.timeMs !== null && prev.timeMs !== null) {
        const dtSec = Math.max(0.1, (p.timeMs - prev.timeMs) / 1000);
        const speed = (segM / dtSec) * 3.6;
        rawSpeedsKmh[i] = Math.min(speed, 110);
        if (speed > 1.2 && dtSec < 120) {
          movingDurationSec += dtSec;
        }
      } else {
        rawSpeedsKmh[i] = 10.5; // fallback synthetic ~5:42/km pace
      }

      if (segM > 1) {
        const grade = ((ele - smoothedEles[i - 1]) / segM) * 100;
        rawGradesPct[i] = Math.max(-45, Math.min(45, grade));
      }
    }
  }

  rawSpeedsKmh[0] = rawSpeedsKmh[1] || 10;
  rawGradesPct[0] = rawGradesPct[1] || 0;

  const smoothSpeeds = smoothNumbers(rawSpeedsKmh, 4);
  const smoothGrades = smoothNumbers(rawGradesPct, 4);

  // Recompute cumulative distance cleanly into points array
  let runningDistM = 0;
  let runningGainM = 0;
  let runningLossM = 0;
  let gainAnchor = smoothedEles[0];
  let hrSum = 0;
  let hrCount = 0;
  let maxHr = 0;
  let maxSpeedKmh = 0;

  for (let i = 0; i < filtered.length; i++) {
    const p = filtered[i];
    const ele = smoothedEles[i];

    if (i > 0) {
      const prev = filtered[i - 1];
      runningDistM += haversineMeters(prev.lat, prev.lon, p.lat, p.lon);
      const dEle = ele - gainAnchor;
      if (dEle >= GAIN_THRESHOLD_M) {
        runningGainM += dEle;
        gainAnchor = ele;
      } else if (dEle <= -GAIN_THRESHOLD_M) {
        runningLossM += Math.abs(dEle);
        gainAnchor = ele;
      }
    }

    const next = filtered[Math.min(filtered.length - 1, i + 1)];
    const prevPt = filtered[Math.max(0, i - 1)];
    const bearing =
      i < filtered.length - 1
        ? calculateBearing(p.lat, p.lon, next.lat, next.lon)
        : calculateBearing(prevPt.lat, prevPt.lon, p.lat, p.lon);

    const distKm = runningDistM / 1000;
    const elapsedSec =
      hasTimestamps && p.timeMs !== null
        ? Math.max(0, (p.timeMs - startMs) / 1000)
        : distKm * 340; // ~5:40/km fallback

    const spd = Math.max(0.5, smoothSpeeds[i]);
    const paceSecPerKm = 3600 / spd;
    maxSpeedKmh = Math.max(maxSpeedKmh, spd);

    if (p.hr) {
      hrSum += p.hr;
      hrCount++;
      maxHr = Math.max(maxHr, p.hr);
    }

    points.push({
      index: i,
      lat: p.lat,
      lon: p.lon,
      ele,
      rawEle: p.ele,
      timeMs: p.timeMs,
      elapsedSec,
      distKm,
      cumGainM: runningGainM,
      cumLossM: runningLossM,
      speedKmh: spd,
      paceSecPerKm,
      gradePct: smoothGrades[i],
      bearing,
      hr: p.hr,
      cad: p.cad,
      power: p.power,
    });
  }

  const totalDistanceKm = cumDistM / 1000;
  const totalDurationSec = points[points.length - 1].elapsedSec;
  if (!hasTimestamps || movingDurationSec <= 0) {
    movingDurationSec = totalDurationSec;
  }

  const avgSpeedKmh =
    movingDurationSec > 0 ? totalDistanceKm / (movingDurationSec / 3600) : 10;
  const avgPaceSecPerKm = avgSpeedKmh > 0 ? 3600 / avgSpeedKmh : 360;

  // Build 1 km splits
  const splits: ActivitySplit[] = [];
  let splitStartIdx = 0;
  let currentKmTarget = 1;
  for (let i = 1; i < points.length; i++) {
    if (points[i].distKm >= currentKmTarget || i === points.length - 1) {
      const startPt = points[splitStartIdx];
      const endPt = points[i];
      const segDist = endPt.distKm - startPt.distKm;
      const segTime = endPt.elapsedSec - startPt.elapsedSec;
      if (segDist > 0.15) {
        const splitPts = points.slice(splitStartIdx, i + 1).filter((pt) => pt.hr);
        const avgSplitHr =
          splitPts.length > 0
            ? Math.round(splitPts.reduce((acc, pt) => acc + (pt.hr || 0), 0) / splitPts.length)
            : undefined;
        splits.push({
          km: currentKmTarget,
          paceSecPerKm: segTime / segDist,
          elevDiffM: Math.round(endPt.ele - startPt.ele),
          avgHr: avgSplitHr,
        });
      }
      splitStartIdx = i;
      currentKmTarget++;
    }
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: activityName,
    type: inferActivityType(rawType, avgSpeedKmh),
    startDateIso:
      hasTimestamps && filtered[0].timeMs
        ? new Date(filtered[0].timeMs).toISOString()
        : null,
    points,
    totalDistanceKm,
    totalDurationSec,
    movingDurationSec,
    totalElevGainM: cumGainM,
    totalElevLossM: cumLossM,
    minEleM,
    maxEleM,
    avgSpeedKmh,
    avgPaceSecPerKm,
    maxSpeedKmh,
    avgHr: hrCount > 0 ? Math.round(hrSum / hrCount) : undefined,
    maxHr: hrCount > 0 ? maxHr : undefined,
    hasTimestamps,
    hasHeartRate: hrCount > 0,
    bounds: [
      [minLon, minLat],
      [maxLon, maxLat],
    ],
    splits,
  };
}

/**
 * Binary search + linear interpolation along distance so flyover speed is silky smooth
 * regardless of uneven GPX sampling intervals.
 */
export function sampleActivityAtProgress(
  activity: ParsedActivity,
  progress: number
): TelemetrySample {
  const clamped = Math.max(0, Math.min(1, progress));
  const pts = activity.points;
  const totalDist = activity.totalDistanceKm;

  if (pts.length === 0) {
    throw new Error('Empty activity');
  }
  if (clamped <= 0 || totalDist <= 0) {
    const p = pts[0];
    return {
      progress: 0,
      pointIndex: 0,
      lat: p.lat,
      lon: p.lon,
      ele: p.ele,
      bearing: p.bearing,
      smoothBearing: p.bearing,
      distKm: 0,
      cumGainM: 0,
      speedKmh: p.speedKmh,
      paceSecPerKm: p.paceSecPerKm,
      gradePct: p.gradePct,
      elapsedSec: 0,
      hr: p.hr,
    };
  }
  if (clamped >= 1) {
    const p = pts[pts.length - 1];
    return {
      progress: 1,
      pointIndex: pts.length - 1,
      lat: p.lat,
      lon: p.lon,
      ele: p.ele,
      bearing: p.bearing,
      smoothBearing: p.bearing,
      distKm: p.distKm,
      cumGainM: p.cumGainM,
      speedKmh: p.speedKmh,
      paceSecPerKm: p.paceSecPerKm,
      gradePct: p.gradePct,
      elapsedSec: p.elapsedSec,
      hr: p.hr,
    };
  }

  const targetDist = clamped * totalDist;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].distKm <= targetDist) lo = mid;
    else hi = mid;
  }

  const a = pts[lo];
  const b = pts[hi];
  const span = Math.max(1e-9, b.distKm - a.distKm);
  const t = Math.max(0, Math.min(1, (targetDist - a.distKm) / span));

  const lerp = (x: number, y: number) => x + (y - x) * t;
  const lat = lerp(a.lat, b.lat);
  const lon = lerp(a.lon, b.lon);

  // Look ahead ~250m or ~4% of the route for smooth cinematic camera yaw
  const lookAheadDist = Math.min(totalDist, targetDist + Math.max(0.08, totalDist * 0.03));
  let lLo = lo;
  let lHi = pts.length - 1;
  while (lLo < lHi - 1) {
    const mid = (lLo + lHi) >> 1;
    if (pts[mid].distKm <= lookAheadDist) lLo = mid;
    else lHi = mid;
  }
  const aheadPt = pts[lHi];
  const smoothBearing =
    haversineMeters(lat, lon, aheadPt.lat, aheadPt.lon) > 5
      ? calculateBearing(lat, lon, aheadPt.lat, aheadPt.lon)
      : interpolateAngle(a.bearing, b.bearing, t);

  return {
    progress: clamped,
    pointIndex: lo,
    lat,
    lon,
    ele: lerp(a.ele, b.ele),
    bearing: interpolateAngle(a.bearing, b.bearing, t),
    smoothBearing,
    distKm: targetDist,
    cumGainM: lerp(a.cumGainM, b.cumGainM),
    speedKmh: lerp(a.speedKmh, b.speedKmh),
    paceSecPerKm: lerp(a.paceSecPerKm, b.paceSecPerKm),
    gradePct: lerp(a.gradePct, b.gradePct),
    elapsedSec: lerp(a.elapsedSec, b.elapsedSec),
    hr: a.hr !== undefined && b.hr !== undefined ? Math.round(lerp(a.hr, b.hr)) : a.hr,
  };
}
