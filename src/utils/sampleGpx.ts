export interface SampleRouteMeta {
  id: string;
  label: string;
  subtitle: string;
  type: 'run' | 'ride' | 'hike';
  generateGpx: () => string;
}

interface Waypoint {
  lat: number;
  lon: number;
  ele: number;
}

function buildGpxFromWaypoints(
  name: string,
  type: string,
  waypoints: Waypoint[],
  totalDurationSec: number,
  baseHr: number,
  subdivisionsPerSegment = 14
): string {
  const dense: Waypoint[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    for (let s = 0; s < subdivisionsPerSegment; s++) {
      const t = s / subdivisionsPerSegment;
      // Gentle Catmull-like curve offset for organic trail feel
      const curve = Math.sin(t * Math.PI) * 0.00018 * (i % 2 === 0 ? 1 : -1);
      dense.push({
        lat: a.lat + (b.lat - a.lat) * t + curve,
        lon: a.lon + (b.lon - a.lon) * t - curve * 0.7,
        ele: a.ele + (b.ele - a.ele) * t,
      });
    }
  }
  dense.push(waypoints[waypoints.length - 1]);

  const startMs = Date.UTC(2026, 8, 14, 7, 15, 0);
  const trkpts = dense
    .map((pt, idx) => {
      const frac = idx / Math.max(1, dense.length - 1);
      const iso = new Date(startMs + Math.round(frac * totalDurationSec * 1000)).toISOString();
      const prevEle = idx > 0 ? dense[idx - 1].ele : pt.ele;
      const gradeFactor = Math.max(-8, Math.min(18, (pt.ele - prevEle) * 1.5));
      const hr = Math.round(baseHr + gradeFactor + Math.sin(frac * Math.PI * 6) * 4);
      return `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">
        <ele>${pt.ele.toFixed(1)}</ele>
        <time>${iso}</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Strava3D Studio"
  xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata>
    <name>${name}</name>
    <time>${new Date(startMs).toISOString()}</time>
  </metadata>
  <trk>
    <name>${name}</name>
    <type>${type}</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export const SAMPLE_ROUTES: SampleRouteMeta[] = [
  {
    id: 'chamonix-ridge',
    label: 'Chamonix Alpine Trail',
    subtitle: '8.6 km · +610 m · French Alps',
    type: 'run',
    generateGpx: () =>
      buildGpxFromWaypoints(
        'Chamonix Montenvers Skyrun',
        'running',
        [
          { lat: 45.9231, lon: 6.8703, ele: 1038 },
          { lat: 45.9255, lon: 6.8768, ele: 1120 },
          { lat: 45.9284, lon: 6.8842, ele: 1245 },
          { lat: 45.9301, lon: 6.8925, ele: 1390 },
          { lat: 45.9332, lon: 6.9012, ele: 1560 },
          { lat: 45.9318, lon: 6.9104, ele: 1715 },
          { lat: 45.9281, lon: 6.9175, ele: 1860 },
          { lat: 45.9232, lon: 6.9191, ele: 1913 },
          { lat: 45.9188, lon: 6.9125, ele: 1795 },
          { lat: 45.9165, lon: 6.9022, ele: 1620 },
          { lat: 45.9179, lon: 6.8911, ele: 1410 },
          { lat: 45.9198, lon: 6.8808, ele: 1215 },
          { lat: 45.9222, lon: 6.8721, ele: 1052 },
        ],
        3420,
        156,
        16
      ),
  },
  {
    id: 'golden-gate',
    label: 'Golden Gate & Hawk Hill',
    subtitle: '10.4 km · +290 m · San Francisco',
    type: 'run',
    generateGpx: () =>
      buildGpxFromWaypoints(
        'Golden Gate to Hawk Hill Tempo',
        'running',
        [
          { lat: 37.8045, lon: -122.4655, ele: 6 },
          { lat: 37.8079, lon: -122.4735, ele: 28 },
          { lat: 37.8124, lon: -122.4774, ele: 67 },
          { lat: 37.8199, lon: -122.4785, ele: 72 },
          { lat: 37.8275, lon: -122.4796, ele: 68 },
          { lat: 37.8321, lon: -122.4825, ele: 92 },
          { lat: 37.8295, lon: -122.4892, ele: 145 },
          { lat: 37.8268, lon: -122.4958, ele: 215 },
          { lat: 37.8261, lon: -122.4995, ele: 281 },
          { lat: 37.8288, lon: -122.4961, ele: 224 },
          { lat: 37.8318, lon: -122.4891, ele: 140 },
          { lat: 37.8329, lon: -122.4812, ele: 65 },
        ],
        3180,
        152,
        16
      ),
  },
  {
    id: 'alpe-dhuez',
    label: "Alpe d'Huez 21 Switchbacks",
    subtitle: '13.5 km · +1,070 m · Cycling Climb',
    type: 'ride',
    generateGpx: () =>
      buildGpxFromWaypoints(
        "Alpe d'Huez HC Climb",
        'cycling',
        [
          { lat: 45.0603, lon: 6.0329, ele: 740 },
          { lat: 45.0631, lon: 6.0352, ele: 795 },
          { lat: 45.0625, lon: 6.0412, ele: 865 },
          { lat: 45.0665, lon: 6.0389, ele: 940 },
          { lat: 45.0662, lon: 6.0462, ele: 1030 },
          { lat: 45.0704, lon: 6.0428, ele: 1125 },
          { lat: 45.0715, lon: 6.0511, ele: 1230 },
          { lat: 45.0762, lon: 6.0472, ele: 1320 },
          { lat: 45.0778, lon: 6.0558, ele: 1435 },
          { lat: 45.0825, lon: 6.0528, ele: 1525 },
          { lat: 45.0848, lon: 6.0612, ele: 1630 },
          { lat: 45.0888, lon: 6.0645, ele: 1735 },
          { lat: 45.0916, lon: 6.0684, ele: 1815 },
        ],
        2950,
        164,
        14
      ),
  },
];
