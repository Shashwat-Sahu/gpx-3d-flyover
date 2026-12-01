import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Upload,
  Video,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import type {
  ActivityType,
  ExportStatus,
  FlyoverSettings,
  ParsedActivity,
  TelemetrySample,
} from './types/gpx';
import { parseGpxString, sampleActivityAtProgress } from './utils/gpxParser';
import { SAMPLE_ROUTES } from './utils/sampleGpx';
import {
  formatDistance,
  formatDuration,
  formatElevation,
  formatPace,
  formatSpeed,
} from './utils/formatters';
import { FlyoverStage, type FlyoverStageHandle } from './components/FlyoverStage';
import { ControlSidebar } from './components/ControlSidebar';
import { ExportModal } from './components/ExportModal';

const DEFAULT_SETTINGS: FlyoverSettings = {
  mapStyle: 'satellite',
  cameraMode: 'chase',
  aspectRatio: '16:9',
  exportQuality: '1080p',
  units: 'metric',
  durationSec: 25,
  terrainExaggeration: 1.5,
  pitchDeg: 62,
  zoomOffset: 0,
  routeColor: '#FC4C02',
  showHud: true,
  showElevationChart: true,
  showIntroOutro: true,
};

export function App() {
  const initialActivity = useMemo(
    () => parseGpxString(SAMPLE_ROUTES[0].generateGpx(), 'chamonix.gpx'),
    []
  );

  const [activity, setActivity] = useState<ParsedActivity>(initialActivity);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(SAMPLE_ROUTES[0].id);
  const [settings, setSettings] = useState<FlyoverSettings>(DEFAULT_SETTINGS);
  const [progress, setProgress] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySample>(() =>
    sampleActivityAtProgress(initialActivity, 0)
  );
  const [exportStatus, setExportStatus] = useState<ExportStatus>({
    state: 'idle',
    progress: 0,
    formatLabel: '',
    downloadUrl: null,
    fileName: null,
  });

  const stageRef = useRef<FlyoverStageHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isExporting =
    exportStatus.state === 'recording' || exportStatus.state === 'finalizing';

  const updateSettings = useCallback((patch: Partial<FlyoverSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const loadGpxContent = useCallback((xmlText: string, fileName?: string, sampleId: string | null = null) => {
    try {
      const parsed = parseGpxString(xmlText, fileName);
      setErrorMsg(null);
      setIsPlaying(false);
      setProgress(0);
      setActivity(parsed);
      setActiveSampleId(sampleId);
      setSettings((prev) => ({ ...prev, activityTitleOverride: undefined }));
      setTelemetry(sampleActivityAtProgress(parsed, 0));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to parse GPX file.'
      );
    }
  }, []);

  const handleFileSelected = useCallback(
    (file: File | undefined | null) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          loadGpxContent(reader.result, file.name, null);
        }
      };
      reader.onerror = () => {
        setErrorMsg('Could not read the selected file.');
      };
      reader.readAsText(file);
    },
    [loadGpxContent]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(false);
      if (isExporting) return;
      const file = e.dataTransfer.files?.[0];
      handleFileSelected(file);
    },
    [handleFileSelected, isExporting]
  );

  const handleUpdateActivityType = useCallback((type: ActivityType) => {
    setActivity((prev) => ({ ...prev, type }));
  }, []);

  const liveMetric =
    activity.type === 'ride'
      ? formatSpeed(telemetry.speedKmh, settings.units)
      : formatPace(telemetry.paceSecPerKm, settings.units);

  return (
    <div
      className="app-shell"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isExporting) setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".gpx,application/gpx+xml,text/xml"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Studio Header */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-mark">
            <Sparkles size={16} />
          </div>
          <div>
            <h1>ApexFlyover 3D</h1>
            <span className="brand-sub">Strava-Style GPX 3D Video Studio</span>
          </div>
        </div>

        <div className="sample-switcher">
          <span className="sample-label">Samples:</span>
          {SAMPLE_ROUTES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className={`sample-chip ${activeSampleId === sample.id ? 'active' : ''}`}
              disabled={isExporting}
              onClick={() =>
                loadGpxContent(sample.generateGpx(), `${sample.id}.gpx`, sample.id)
              }
              title={sample.subtitle}
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div className="header-actions">
          <div className="unit-toggle" role="group" aria-label="Unit System">
            <button
              type="button"
              className={settings.units === 'metric' ? 'active' : ''}
              onClick={() => updateSettings({ units: 'metric' })}
              disabled={isExporting}
            >
              KM
            </button>
            <button
              type="button"
              className={settings.units === 'imperial' ? 'active' : ''}
              onClick={() => updateSettings({ units: 'imperial' })}
              disabled={isExporting}
            >
              MI
            </button>
          </div>

          <button
            type="button"
            className="secondary-btn header-upload-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isExporting}
          >
            <Upload size={15} />
            <span className="btn-label-full">Upload GPX</span>
            <span className="btn-label-short">GPX</span>
          </button>

          <button
            type="button"
            className="primary-btn header-export-btn"
            onClick={() => stageRef.current?.startExport()}
            disabled={isExporting}
          >
            <Video size={16} />
            <span className="btn-label-full">Export 3D Video</span>
            <span className="btn-label-short">Export</span>
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="error-toast">
          <AlertCircle size={15} />
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Main Studio Workspace */}
      <div className="workspace-grid">
        <ControlSidebar
          activity={activity}
          activeSampleId={activeSampleId}
          settings={settings}
          onUpdateSettings={updateSettings}
          onUpdateActivityType={handleUpdateActivityType}
          onSelectSample={(id) => {
            const found = SAMPLE_ROUTES.find((s) => s.id === id);
            if (found) loadGpxContent(found.generateGpx(), `${found.id}.gpx`, found.id);
          }}
          onUploadClick={() => fileInputRef.current?.click()}
          onFitRoute={() => stageRef.current?.fitWholeRoute()}
          disabled={isExporting}
        />

        <main className="stage-column">
          <FlyoverStage
            ref={stageRef}
            activity={activity}
            settings={settings}
            progress={progress}
            isPlaying={isPlaying}
            onProgressChange={setProgress}
            onPlayingChange={setIsPlaying}
            onExportStatusChange={setExportStatus}
            onTelemetryChange={setTelemetry}
          />

          {/* Bottom Playback Scrubber Bar */}
          <div className="playback-bar">
            <div className="transport-btns">
              <button
                type="button"
                className="play-circle-btn"
                onClick={() => {
                  if (progress >= 0.999) setProgress(0);
                  setIsPlaying((p) => !p);
                }}
                disabled={isExporting}
                title={isPlaying ? 'Pause Flyover' : 'Play 3D Flyover'}
              >
                {isPlaying ? <Pause size={17} /> : <Play size={17} style={{ marginLeft: 2 }} />}
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setIsPlaying(false);
                  setProgress(0);
                }}
                disabled={isExporting}
                title="Restart from 0%"
              >
                <RotateCcw size={15} />
              </button>
            </div>

            <div className="scrubber-wrap">
              <div className="scrubber-meta">
                <span>{formatDuration(telemetry.elapsedSec)}</span>
                <span className="scrubber-pct">{Math.round(progress * 100)}%</span>
                <span>{formatDuration(activity.totalDurationSec)}</span>
              </div>
              <input
                type="range"
                className="timeline-slider"
                min={0}
                max={1}
                step={0.001}
                value={progress}
                disabled={isExporting}
                onChange={(e) => {
                  setIsPlaying(false);
                  setProgress(parseFloat(e.target.value));
                }}
              />
            </div>

            <div className="live-pills">
              <div className="live-pill">
                <small>DIST</small>
                <strong>{formatDistance(telemetry.distKm, settings.units)}</strong>
              </div>
              <div className="live-pill">
                <small>{activity.type === 'ride' ? 'SPEED' : 'PACE'}</small>
                <strong>
                  {liveMetric.value} {liveMetric.unit.toLowerCase()}
                </strong>
              </div>
              <div className="live-pill">
                <small>ELEV</small>
                <strong>{formatElevation(telemetry.ele, settings.units)}</strong>
              </div>
              <div className="live-pill">
                <small>GRADE</small>
                <strong>
                  {telemetry.gradePct >= 0 ? '+' : ''}
                  {telemetry.gradePct.toFixed(1)}%
                </strong>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Drag & Drop Fullscreen Overlay */}
      {isDraggingFile && (
        <div className="drop-overlay">
          <div className="drop-card">
            <Upload size={40} className="accent-icon" />
            <h2>Drop your GPX file here</h2>
            <p>Instant 3D mountain terrain flyover & video export</p>
          </div>
        </div>
      )}

      {/* Video Render / Download Modal */}
      <ExportModal
        status={exportStatus}
        onCancel={() => stageRef.current?.cancelExport()}
        onClose={() =>
          setExportStatus({
            state: 'idle',
            progress: 0,
            formatLabel: '',
            downloadUrl: null,
            fileName: null,
          })
        }
      />
    </div>
  );
}

export default App;
