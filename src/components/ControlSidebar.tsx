import React from 'react';
import {
  Activity,
  Compass,
  ExternalLink,
  Eye,
  Film,
  Footprints,
  Maximize2,
  Mountain,
  Bike,
  Upload,
} from 'lucide-react';
import type {
  ActivityType,
  AspectRatioId,
  CameraMode,
  ExportQuality,
  FlyoverSettings,
  ParsedActivity,
} from '../types/gpx';
import { MAP_STYLE_OPTIONS } from '../utils/mapStyles';
import { SAMPLE_ROUTES } from '../utils/sampleGpx';
import {
  formatDistance,
  formatDuration,
  formatElevation,
  formatPace,
  formatSpeed,
} from '../utils/formatters';

interface ControlSidebarProps {
  activity: ParsedActivity;
  activeSampleId: string | null;
  settings: FlyoverSettings;
  onUpdateSettings: (patch: Partial<FlyoverSettings>) => void;
  onUpdateActivityType: (type: ActivityType) => void;
  onSelectSample: (sampleId: string) => void;
  onUploadClick: () => void;
  onFitRoute: () => void;
  disabled: boolean;
}

const ROUTE_COLORS = [
  { id: '#FC4C02', label: 'Strava Orange' },
  { id: '#FF3B6B', label: 'Neon Coral' },
  { id: '#22D3EE', label: 'Electric Cyan' },
  { id: '#10B981', label: 'Alpine Green' },
  { id: '#FACC15', label: 'Summit Gold' },
];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  activity,
  activeSampleId,
  settings,
  onUpdateSettings,
  onUpdateActivityType,
  onSelectSample,
  onUploadClick,
  onFitRoute,
  disabled,
}) => {
  const avgMetric =
    activity.type === 'ride'
      ? formatSpeed(activity.avgSpeedKmh, settings.units)
      : formatPace(activity.avgPaceSecPerKm, settings.units);

  return (
    <aside className="sidebar">
      {/* Activity Header Card */}
      <div className="panel-card">
        <div className="panel-header-row">
          <span className="section-label">ACTIVITY TRACK</span>
          <button
            type="button"
            className="ghost-btn-sm"
            onClick={onUploadClick}
            disabled={disabled}
            title="Upload a .gpx file"
          >
            <Upload size={13} />
            Load GPX
          </button>
        </div>

        <input
          type="text"
          className="title-input"
          value={settings.activityTitleOverride ?? activity.name}
          onChange={(e) => onUpdateSettings({ activityTitleOverride: e.target.value })}
          placeholder="Activity name..."
          disabled={disabled}
        />

        <div className="pill-group" style={{ marginTop: 10 }}>
          {(
            [
              { id: 'run', label: 'Run', icon: Footprints },
              { id: 'ride', label: 'Ride', icon: Bike },
              { id: 'hike', label: 'Hike', icon: Mountain },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activity.type === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`seg-btn ${active ? 'active' : ''}`}
                onClick={() => onUpdateActivityType(item.id)}
                disabled={disabled}
              >
                <Icon size={13} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="stats-mini-grid">
          <div className="stat-mini">
            <span className="stat-mini-label">Distance</span>
            <span className="stat-mini-val">
              {formatDistance(activity.totalDistanceKm, settings.units)}
            </span>
          </div>
          <div className="stat-mini">
            <span className="stat-mini-label">Elev Gain</span>
            <span className="stat-mini-val">
              +{formatElevation(activity.totalElevGainM, settings.units)}
            </span>
          </div>
          <div className="stat-mini">
            <span className="stat-mini-label">
              {activity.type === 'ride' ? 'Avg Speed' : 'Avg Pace'}
            </span>
            <span className="stat-mini-val">
              {avgMetric.value} {avgMetric.unit.toLowerCase()}
            </span>
          </div>
          <div className="stat-mini">
            <span className="stat-mini-label">Duration</span>
            <span className="stat-mini-val">
              {formatDuration(activity.movingDurationSec)}
            </span>
          </div>
        </div>

        <div className="mobile-samples-block">
          <span className="stat-mini-label" style={{ display: 'block', marginBottom: 6 }}>
            Sample Routes
          </span>
          <div className="mobile-sample-chips">
            {SAMPLE_ROUTES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                className={`sample-chip ${activeSampleId === sample.id ? 'active' : ''}`}
                disabled={disabled}
                onClick={() => onSelectSample(sample.id)}
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="secondary-btn"
          onClick={onFitRoute}
          disabled={disabled}
          style={{ marginTop: 10, width: '100%' }}
        >
          <Maximize2 size={14} />
          Overview Entire Route
        </button>

        <div className="gpx-helper-box">
          <div className="gpx-helper-text">
            <strong>Don&apos;t have a GPX file?</strong>
            <span>
              Paste your Strava link on DownloadGPX, save the <code>.gpx</code>, and upload or drop it here.
            </span>
          </div>
          <div className="gpx-helper-actions">
            <a
              href="https://downloadgpx.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="gpx-helper-link"
            >
              Open DownloadGPX
              <ExternalLink size={12} />
            </a>
            <button
              type="button"
              className="gpx-helper-upload"
              onClick={onUploadClick}
              disabled={disabled}
            >
              <Upload size={12} />
              Upload GPX
            </button>
          </div>
        </div>
      </div>

      {/* 3D Map & Terrain */}
      <div className="panel-card">
        <div className="panel-header-row">
          <span className="section-label">
            <Mountain size={13} /> 3D TERRAIN & MAP
          </span>
        </div>

        <div className="style-grid">
          {MAP_STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`style-card ${settings.mapStyle === opt.id ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ mapStyle: opt.id })}
              disabled={disabled}
            >
              <span
                className="style-swatch"
                style={{ background: opt.previewGradient }}
              />
              <span className="style-info">
                <strong>{opt.label}</strong>
                <small>{opt.description}</small>
              </span>
            </button>
          ))}
        </div>

        <div className="control-row" style={{ marginTop: 12 }}>
          <div className="control-label-row">
            <span>Trail Accent</span>
          </div>
          <div className="color-swatches">
            {ROUTE_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`color-dot ${settings.routeColor === c.id ? 'active' : ''}`}
                style={{ backgroundColor: c.id }}
                title={c.label}
                onClick={() => onUpdateSettings({ routeColor: c.id })}
                disabled={disabled}
              />
            ))}
          </div>
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <span>3D Mountain Exaggeration</span>
            <span className="control-val">{settings.terrainExaggeration.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={1.0}
            max={2.4}
            step={0.05}
            value={settings.terrainExaggeration}
            onChange={(e) =>
              onUpdateSettings({ terrainExaggeration: parseFloat(e.target.value) })
            }
            disabled={disabled}
          />
        </div>
      </div>

      {/* Camera & Framing */}
      <div className="panel-card">
        <div className="panel-header-row">
          <span className="section-label">
            <Compass size={13} /> CAMERA & FRAMING
          </span>
        </div>

        <div className="pill-group">
          {(
            [
              { id: 'chase', label: 'Drone Chase' },
              { id: 'orbit', label: '360° Orbit' },
              { id: 'overview', label: 'Eagle Eye' },
            ] as Array<{ id: CameraMode; label: string }>
          ).map((cam) => (
            <button
              key={cam.id}
              type="button"
              className={`seg-btn ${settings.cameraMode === cam.id ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ cameraMode: cam.id })}
              disabled={disabled}
            >
              {cam.label}
            </button>
          ))}
        </div>

        <div className="control-row" style={{ marginTop: 12 }}>
          <div className="control-label-row">
            <span>
              <Film size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
              Aspect Ratio
            </span>
          </div>
          <div className="pill-group">
            {(
              [
                { id: '16:9', label: '16:9 Wide' },
                { id: '9:16', label: '9:16 Reels' },
                { id: '1:1', label: '1:1 Square' },
              ] as Array<{ id: AspectRatioId; label: string }>
            ).map((ar) => (
              <button
                key={ar.id}
                type="button"
                className={`seg-btn ${settings.aspectRatio === ar.id ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ aspectRatio: ar.id })}
                disabled={disabled}
              >
                {ar.label}
              </button>
            ))}
          </div>
        </div>

        <div className="control-row" style={{ marginTop: 10 }}>
          <div className="control-label-row">
            <span>Export Resolution</span>
          </div>
          <div className="pill-group" style={{ gridTemplateColumns: '1fr 1fr' }}>
            {(
              [
                { id: '1080p', label: '1080p Full HD' },
                { id: '720p', label: '720p HD (Fast)' },
              ] as Array<{ id: ExportQuality; label: string }>
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                className={`seg-btn ${settings.exportQuality === q.id ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ exportQuality: q.id })}
                disabled={disabled}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <span>Video Duration</span>
            <span className="control-val">{settings.durationSec}s</span>
          </div>
          <input
            type="range"
            min={10}
            max={75}
            step={5}
            value={settings.durationSec}
            onChange={(e) =>
              onUpdateSettings({ durationSec: parseInt(e.target.value, 10) })
            }
            disabled={disabled}
          />
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <span>Camera Tilt (Pitch)</span>
            <span className="control-val">{settings.pitchDeg}°</span>
          </div>
          <input
            type="range"
            min={30}
            max={78}
            step={1}
            value={settings.pitchDeg}
            onChange={(e) =>
              onUpdateSettings({ pitchDeg: parseInt(e.target.value, 10) })
            }
            disabled={disabled}
          />
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <span>Camera Zoom</span>
            <span className="control-val">
              {settings.zoomOffset >= 0 ? `+${settings.zoomOffset.toFixed(1)}` : settings.zoomOffset.toFixed(1)}
            </span>
          </div>
          <input
            type="range"
            min={-1.6}
            max={1.6}
            step={0.1}
            value={settings.zoomOffset}
            onChange={(e) =>
              onUpdateSettings({ zoomOffset: parseFloat(e.target.value) })
            }
            disabled={disabled}
          />
        </div>
      </div>

      {/* HUD Overlays */}
      <div className="panel-card">
        <div className="panel-header-row">
          <span className="section-label">
            <Eye size={13} /> VIDEO OVERLAYS
          </span>
        </div>

        <label className="toggle-row">
          <span>
            <Activity size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Live Stats HUD
          </span>
          <input
            type="checkbox"
            checked={settings.showHud}
            onChange={(e) => onUpdateSettings({ showHud: e.target.checked })}
            disabled={disabled}
          />
        </label>

        <label className="toggle-row">
          <span>Elevation Profile Graph</span>
          <input
            type="checkbox"
            checked={settings.showElevationChart}
            onChange={(e) =>
              onUpdateSettings({ showElevationChart: e.target.checked })
            }
            disabled={disabled || !settings.showHud}
          />
        </label>

        <label className="toggle-row">
          <span>Intro & Finish Summary Cards</span>
          <input
            type="checkbox"
            checked={settings.showIntroOutro}
            onChange={(e) => onUpdateSettings({ showIntroOutro: e.target.checked })}
            disabled={disabled}
          />
        </label>
      </div>

      {/* Creator Credit */}
      <footer className="creator-card">
        <div className="creator-title">Created by Shashwat Sahu</div>
        <div className="creator-links">
          <div className="creator-row">
            <span className="creator-label">Instagram</span>
            <div className="creator-link-group">
              <a
                href="https://www.instagram.com/xtra_xprose/"
                target="_blank"
                rel="noopener noreferrer"
                className="creator-pill"
              >
                @xtra_xprose
                <ExternalLink size={11} />
              </a>
              <a
                href="https://www.instagram.com/nonstop_xprose/"
                target="_blank"
                rel="noopener noreferrer"
                className="creator-pill"
              >
                @nonstop_xprose
                <ExternalLink size={11} />
              </a>
            </div>
          </div>
          <div className="creator-row">
            <span className="creator-label">Strava</span>
            <a
              href="https://www.strava.com/athletes/155001443"
              target="_blank"
              rel="noopener noreferrer"
              className="creator-pill creator-strava"
            >
              strava.com/athletes/155001443
              <ExternalLink size={11} />
            </a>
          </div>
        </div>
      </footer>
    </aside>
  );
};
