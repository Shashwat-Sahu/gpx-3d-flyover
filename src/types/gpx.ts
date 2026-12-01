export type ActivityType = 'run' | 'ride' | 'hike' | 'walk';

export type MapStyleId = 'satellite' | 'dark' | 'topo' | 'voyager';

export type CameraMode = 'chase' | 'orbit' | 'overview';

export type AspectRatioId = '16:9' | '9:16' | '1:1';

export type ExportQuality = '1080p' | '720p';

export type UnitSystem = 'metric' | 'imperial';

export interface GpxPoint {
  index: number;
  lat: number;
  lon: number;
  ele: number;
  rawEle: number;
  timeMs: number | null;
  elapsedSec: number;
  distKm: number;
  cumGainM: number;
  cumLossM: number;
  speedKmh: number;
  paceSecPerKm: number;
  gradePct: number;
  bearing: number;
  hr?: number;
  cad?: number;
  power?: number;
}

export interface ActivitySplit {
  km: number;
  paceSecPerKm: number;
  elevDiffM: number;
  avgHr?: number;
}

export interface ParsedActivity {
  id: string;
  name: string;
  type: ActivityType;
  startDateIso: string | null;
  points: GpxPoint[];
  totalDistanceKm: number;
  totalDurationSec: number;
  movingDurationSec: number;
  totalElevGainM: number;
  totalElevLossM: number;
  minEleM: number;
  maxEleM: number;
  avgSpeedKmh: number;
  avgPaceSecPerKm: number;
  maxSpeedKmh: number;
  avgHr?: number;
  maxHr?: number;
  hasTimestamps: boolean;
  hasHeartRate: boolean;
  bounds: [[number, number], [number, number]]; // [[minLon, minLat], [maxLon, maxLat]]
  splits: ActivitySplit[];
}

export interface TelemetrySample {
  progress: number; // 0..1
  pointIndex: number;
  lat: number;
  lon: number;
  ele: number;
  bearing: number;
  smoothBearing: number;
  distKm: number;
  cumGainM: number;
  speedKmh: number;
  paceSecPerKm: number;
  gradePct: number;
  elapsedSec: number;
  hr?: number;
}

export interface FlyoverSettings {
  mapStyle: MapStyleId;
  cameraMode: CameraMode;
  aspectRatio: AspectRatioId;
  exportQuality: ExportQuality;
  units: UnitSystem;
  durationSec: number; // target flyover video duration in seconds
  terrainExaggeration: number; // 1.0 - 2.5
  pitchDeg: number; // 35 - 75
  zoomOffset: number; // -1.5 to +1.5
  routeColor: string;
  showHud: boolean;
  showElevationChart: boolean;
  showIntroOutro: boolean;
  activityTitleOverride?: string;
}

export interface ExportStatus {
  state: 'idle' | 'recording' | 'finalizing' | 'done' | 'error';
  progress: number; // 0..1
  formatLabel: string;
  downloadUrl: string | null;
  fileName: string | null;
  errorMessage?: string;
  etaSec?: number | null;
}
