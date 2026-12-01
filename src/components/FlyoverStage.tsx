import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

maplibregl.setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-gl-worker.mjs`);
import type {
  ExportStatus,
  FlyoverSettings,
  ParsedActivity,
  TelemetrySample,
} from '../types/gpx';
import { interpolateAngle, sampleActivityAtProgress } from '../utils/gpxParser';
import { buildMapStyle } from '../utils/mapStyles';
import {
  drawHudOnCanvas,
  getExportDimensions,
  getSupportedRecorderFormat,
} from '../utils/videoCompositor';

export interface FlyoverStageHandle {
  startExport: () => void;
  cancelExport: () => void;
  fitWholeRoute: () => void;
}

interface FlyoverStageProps {
  activity: ParsedActivity;
  settings: FlyoverSettings;
  progress: number;
  isPlaying: boolean;
  onProgressChange: (p: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onExportStatusChange: (status: ExportStatus) => void;
  onTelemetryChange?: (sample: TelemetrySample) => void;
}

function getBaseZoomForActivity(activity: ParsedActivity): number {
  const d = activity.totalDistanceKm;
  if (d < 3) return 15.2;
  if (d < 8) return 14.3;
  if (d < 18) return 13.5;
  if (d < 45) return 12.6;
  if (d < 100) return 11.7;
  return 10.9;
}

function offsetLatLon(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceMeters: number
): [number, number] {
  const R = 6371000;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const dR = distanceMeters / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(dR) +
      Math.cos(lat1) * Math.sin(dR) * Math.cos(brng)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(dR) * Math.cos(lat1),
      Math.cos(dR) - Math.sin(lat1) * Math.sin(lat2)
    );
  return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
}

export const FlyoverStage = React.forwardRef<FlyoverStageHandle, FlyoverStageProps>(
  (
    {
      activity,
      settings,
      progress,
      isPlaying,
      onProgressChange,
      onPlayingChange,
      onExportStatusChange,
      onTelemetryChange,
    },
    ref
  ) => {
    const stageContainerRef = useRef<HTMLDivElement | null>(null);
    const mapWrapperRef = useRef<HTMLDivElement | null>(null);
    const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const styleReadyRef = useRef(false);
    const currentStyleIdRef = useRef(settings.mapStyle);
    const smoothCamBearingRef = useRef<number>(activity.points[0]?.bearing || 0);
    const userInteractingRef = useRef(false);
    const [isFreeCamera, setIsFreeCamera] = useState(false);

    // Export refs
    const exportActiveRef = useRef(false);
    const exportCancelledRef = useRef(false);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const exportRafRef = useRef<number | null>(null);
    const exportUrlRef = useRef<string | null>(null);

    const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({
      w: 960,
      h: 540,
    });
    const [tilesLoading, setTilesLoading] = useState(true);

    // Keep latest props in refs for rAF loops
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const activityRef = useRef(activity);
    activityRef.current = activity;
    const progressRef = useRef(progress);
    progressRef.current = progress;
    const isPlayingRef = useRef(isPlaying);
    isPlayingRef.current = isPlaying;

    // Resize stage frame cleanly to match chosen aspect ratio inside available space
    useEffect(() => {
      const el = stageContainerRef.current;
      if (!el) return;

      const computeSize = () => {
        const rect = el.getBoundingClientRect();
        const pad = rect.width < 520 ? 12 : 24;
        const availW = Math.max(220, rect.width - pad);
        const availH = Math.max(180, rect.height - pad);

        const targetRatio =
          settings.aspectRatio === '9:16'
            ? 9 / 16
            : settings.aspectRatio === '1:1'
              ? 1
              : 16 / 9;

        let w = availW;
        let h = w / targetRatio;
        if (h > availH) {
          h = availH;
          w = h * targetRatio;
        }
        setFrameSize({ w: Math.round(w), h: Math.round(h) });
      };

      computeSize();
      const ro = new ResizeObserver(computeSize);
      ro.observe(el);
      return () => ro.disconnect();
    }, [settings.aspectRatio]);

    // Resize map & HUD canvas whenever frameSize or aspectRatio changes
    useEffect(() => {
      const map = mapRef.current;
      if (map) {
        map.resize();
      }
      const hud = hudCanvasRef.current;
      if (hud) {
        const { width, height } = getExportDimensions(
          settings.aspectRatio,
          settings.exportQuality
        );
        hud.width = width;
        hud.height = height;
        const ctx = hud.getContext('2d');
        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
      }
    }, [frameSize, settings.aspectRatio, settings.exportQuality]);

    // Attach / update GeoJSON sources and layers for the current activity
    const attachRouteLayers = (map: maplibregl.Map, act: ParsedActivity, st: FlyoverSettings) => {
      const stride = Math.max(1, Math.floor(act.points.length / 1200));
      const fullCoords: [number, number][] = [];
      for (let i = 0; i < act.points.length; i += stride) {
        fullCoords.push([act.points[i].lon, act.points[i].lat]);
      }
      const lastPt = act.points[act.points.length - 1];
      if (
        fullCoords.length === 0 ||
        fullCoords[fullCoords.length - 1][0] !== lastPt.lon ||
        fullCoords[fullCoords.length - 1][1] !== lastPt.lat
      ) {
        fullCoords.push([lastPt.lon, lastPt.lat]);
      }

      const startPt = act.points[0];

      if (!map.getSource('route-full')) {
        map.addSource('route-full', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: fullCoords },
          },
        });
      } else {
        (map.getSource('route-full') as maplibregl.GeoJSONSource).setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: fullCoords },
        });
      }

      if (!map.getSource('route-progress')) {
        map.addSource('route-progress', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [startPt.lon, startPt.lat],
                [startPt.lon, startPt.lat],
              ],
            },
          },
        });
      }

      if (!map.getSource('route-endpoints')) {
        map.addSource('route-endpoints', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: { kind: 'start' },
                geometry: { type: 'Point', coordinates: [startPt.lon, startPt.lat] },
              },
              {
                type: 'Feature',
                properties: { kind: 'end' },
                geometry: { type: 'Point', coordinates: [lastPt.lon, lastPt.lat] },
              },
            ],
          },
        });
      } else {
        (map.getSource('route-endpoints') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { kind: 'start' },
              geometry: { type: 'Point', coordinates: [startPt.lon, startPt.lat] },
            },
            {
              type: 'Feature',
              properties: { kind: 'end' },
              geometry: { type: 'Point', coordinates: [lastPt.lon, lastPt.lat] },
            },
          ],
        });
      }

      if (!map.getSource('athlete-beacon')) {
        map.addSource('athlete-beacon', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [startPt.lon, startPt.lat] },
          },
        });
      }

      if (!map.getLayer('route-full-line')) {
        map.addLayer({
          id: 'route-full-line',
          type: 'line',
          source: 'route-full',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': st.mapStyle === 'voyager' || st.mapStyle === 'topo' ? '#0f172a' : '#ffffff',
            'line-width': 3.5,
            'line-opacity': 0.28,
            'line-dasharray': [1.5, 1.5],
          },
        });
      }

      if (!map.getLayer('route-progress-glow')) {
        map.addLayer({
          id: 'route-progress-glow',
          type: 'line',
          source: 'route-progress',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': st.routeColor,
            'line-width': 13,
            'line-blur': 6,
            'line-opacity': 0.5,
          },
        });
      }

      if (!map.getLayer('route-progress-core')) {
        map.addLayer({
          id: 'route-progress-core',
          type: 'line',
          source: 'route-progress',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': st.routeColor,
            'line-width': 5,
            'line-opacity': 0.98,
          },
        });
      }

      if (!map.getLayer('route-endpoints-circle')) {
        map.addLayer({
          id: 'route-endpoints-circle',
          type: 'circle',
          source: 'route-endpoints',
          paint: {
            'circle-radius': 6,
            'circle-color': [
              'match',
              ['get', 'kind'],
              'start',
              '#10b981',
              '#ffffff',
            ],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#0f172a',
          },
        });
      }

      if (!map.getLayer('athlete-beacon-halo')) {
        map.addLayer({
          id: 'athlete-beacon-halo',
          type: 'circle',
          source: 'athlete-beacon',
          paint: {
            'circle-radius': 18,
            'circle-color': st.routeColor,
            'circle-opacity': 0.32,
          },
        });
      }

      if (!map.getLayer('athlete-beacon-core')) {
        map.addLayer({
          id: 'athlete-beacon-core',
          type: 'circle',
          source: 'athlete-beacon',
          paint: {
            'circle-radius': 7.5,
            'circle-color': '#ffffff',
            'circle-stroke-width': 3.5,
            'circle-stroke-color': st.routeColor,
          },
        });
      }
    };

    // Update trail GeoJSON, beacon, 3D camera, and HUD for a given progress value
    const syncFrameAtProgress = (p: number, moveCamera = true) => {
      const act = activityRef.current;
      const st = settingsRef.current;
      const sample = sampleActivityAtProgress(act, p);
      onTelemetryChange?.(sample);

      // Render HUD canvas overlay at export resolution for pixel-accurate preview
      const hud = hudCanvasRef.current;
      if (hud) {
        const ctx = hud.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, hud.width, hud.height);
          drawHudOnCanvas(ctx, hud.width, hud.height, act, sample, st);
        }
      }

      const map = mapRef.current;
      if (!map || !styleReadyRef.current) return;

      // Update completed path up to sample.pointIndex + interpolated tip
      const stride = Math.max(1, Math.floor(act.points.length / 900));
      const progCoords: [number, number][] = [];
      for (let i = 0; i <= sample.pointIndex; i += stride) {
        progCoords.push([act.points[i].lon, act.points[i].lat]);
      }
      progCoords.push([sample.lon, sample.lat]);
      if (progCoords.length === 1) {
        progCoords.push([sample.lon, sample.lat]);
      }

      const progSource = map.getSource('route-progress') as maplibregl.GeoJSONSource | undefined;
      progSource?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: progCoords },
      });

      const beaconSource = map.getSource('athlete-beacon') as maplibregl.GeoJSONSource | undefined;
      beaconSource?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [sample.lon, sample.lat] },
      });

      if (moveCamera && !userInteractingRef.current) {
        const baseZoom = getBaseZoomForActivity(act) + st.zoomOffset;
        let targetBearing = smoothCamBearingRef.current;
        let pitch = st.pitchDeg;
        let zoom = baseZoom;
        let center: [number, number] = [sample.lon, sample.lat];

        if (st.cameraMode === 'chase') {
          smoothCamBearingRef.current = interpolateAngle(
            smoothCamBearingRef.current,
            sample.smoothBearing,
            0.09
          );
          targetBearing = smoothCamBearingRef.current;
          // Look slightly ahead of the athlete so mountains open up in the upper frame
          center = offsetLatLon(sample.lat, sample.lon, targetBearing, 95);
        } else if (st.cameraMode === 'orbit') {
          const initial = act.points[0]?.bearing || 0;
          targetBearing = (initial + p * 360) % 360;
          smoothCamBearingRef.current = targetBearing;
          zoom = baseZoom - 0.35;
        } else {
          // overview
          smoothCamBearingRef.current = interpolateAngle(
            smoothCamBearingRef.current,
            sample.smoothBearing,
            0.04
          );
          targetBearing = smoothCamBearingRef.current;
          pitch = Math.max(30, st.pitchDeg - 16);
          zoom = baseZoom - 1.1;
        }

        map.jumpTo({
          center,
          zoom,
          bearing: targetBearing,
          pitch,
        });
      }
    };

    // Initialize MapLibre once
    useEffect(() => {
      if (!mapWrapperRef.current) return;

      const startPt = activityRef.current.points[0];
      smoothCamBearingRef.current = startPt.bearing;

      const map = new maplibregl.Map({
        container: mapWrapperRef.current,
        style: buildMapStyle(settingsRef.current.mapStyle, settingsRef.current.terrainExaggeration),
        center: [startPt.lon, startPt.lat],
        zoom: getBaseZoomForActivity(activityRef.current) + settingsRef.current.zoomOffset,
        pitch: settingsRef.current.pitchDeg,
        bearing: startPt.bearing,
        maxPitch: 85,
        attributionControl: false,
        canvasContextAttributes: {
          antialias: true,
          preserveDrawingBuffer: true,
        },
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');

      map.on('mousedown', () => {
        if (!exportActiveRef.current) {
          userInteractingRef.current = true;
          setIsFreeCamera(true);
        }
      });
      map.on('touchstart', () => {
        if (!exportActiveRef.current) {
          userInteractingRef.current = true;
          setIsFreeCamera(true);
        }
      });
      map.on('wheel', () => {
        if (!exportActiveRef.current && !isPlayingRef.current) {
          userInteractingRef.current = true;
          setIsFreeCamera(true);
        }
      });

      map.on('style.load', () => {
        styleReadyRef.current = true;
        attachRouteLayers(map, activityRef.current, settingsRef.current);
        syncFrameAtProgress(progressRef.current, true);
      });

      map.on('idle', () => {
        setTilesLoading(false);
      });

      map.on('dataloading', () => {
        setTilesLoading(true);
      });

      mapRef.current = map;

      return () => {
        styleReadyRef.current = false;
        map.remove();
        mapRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Handle activity change
    useEffect(() => {
      const map = mapRef.current;
      smoothCamBearingRef.current = activity.points[0]?.bearing || 0;
      userInteractingRef.current = false;

      if (map && styleReadyRef.current) {
        attachRouteLayers(map, activity, settingsRef.current);
        syncFrameAtProgress(0, true);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activity]);

    // Handle mapStyle change
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      if (currentStyleIdRef.current !== settings.mapStyle) {
        currentStyleIdRef.current = settings.mapStyle;
        styleReadyRef.current = false;
        map.setStyle(buildMapStyle(settings.mapStyle, settings.terrainExaggeration));
      }
    }, [settings.mapStyle, settings.terrainExaggeration]);

    // Handle terrain exaggeration & routeColor updates
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !styleReadyRef.current) return;

      map.setTerrain({
        source: 'terrain-dem',
        exaggeration: settings.terrainExaggeration,
      });

      if (map.getLayer('route-progress-glow')) {
        map.setPaintProperty('route-progress-glow', 'line-color', settings.routeColor);
      }
      if (map.getLayer('route-progress-core')) {
        map.setPaintProperty('route-progress-core', 'line-color', settings.routeColor);
      }
      if (map.getLayer('athlete-beacon-halo')) {
        map.setPaintProperty('athlete-beacon-halo', 'circle-color', settings.routeColor);
      }
      if (map.getLayer('athlete-beacon-core')) {
        map.setPaintProperty('athlete-beacon-core', 'circle-stroke-color', settings.routeColor);
      }

      syncFrameAtProgress(progressRef.current, !userInteractingRef.current);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      settings.terrainExaggeration,
      settings.routeColor,
      settings.cameraMode,
      settings.pitchDeg,
      settings.zoomOffset,
      settings.units,
      settings.showHud,
      settings.showElevationChart,
      settings.showIntroOutro,
      settings.activityTitleOverride,
    ]);

    // Sync whenever external progress changes (scrubbing slider, play/pause)
    useEffect(() => {
      if (!exportActiveRef.current) {
        syncFrameAtProgress(progress, !userInteractingRef.current);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [progress]);

    // Live Playback Animation Loop
    useEffect(() => {
      if (!isPlaying || exportActiveRef.current) return;
      userInteractingRef.current = false;
      setIsFreeCamera(false);

      let lastTs = performance.now();
      let rafId = 0;

      const tick = (now: number) => {
        const dtSec = Math.min(0.1, (now - lastTs) / 1000);
        lastTs = now;

        const duration = Math.max(5, settingsRef.current.durationSec);
        let nextP = progressRef.current + dtSec / duration;

        if (nextP >= 1) {
          nextP = 1;
          progressRef.current = 1;
          onProgressChange(1);
          onPlayingChange(false);
          return;
        }

        progressRef.current = nextP;
        onProgressChange(nextP);
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [isPlaying, onProgressChange, onPlayingChange]);

    // Cleanup export blob URLs
    useEffect(() => {
      return () => {
        if (exportUrlRef.current) {
          URL.revokeObjectURL(exportUrlRef.current);
        }
      };
    }, []);

    const restoreMapPixelRatio = () => {
      const map = mapRef.current;
      if (map) {
        map.setPixelRatio(window.devicePixelRatio || 1);
      }
    };

    const cancelExport = () => {
      exportCancelledRef.current = true;
      exportActiveRef.current = false;
      restoreMapPixelRatio();
      if (exportRafRef.current) {
        cancelAnimationFrame(exportRafRef.current);
        exportRafRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaRecorderRef.current = null;
      onExportStatusChange({
        state: 'idle',
        progress: 0,
        formatLabel: '',
        downloadUrl: null,
        fileName: null,
      });
    };

    const waitForInitialTiles = (map: maplibregl.Map, maxWaitMs = 1500) =>
      new Promise<void>((resolve) => {
        if (map.areTilesLoaded()) {
          resolve();
          return;
        }
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          map.off('idle', finish);
          resolve();
        };
        const timer = window.setTimeout(finish, maxWaitMs);
        map.once('idle', finish);
      });

    const waitNextPaint = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const prewarmRouteTiles = async (map: maplibregl.Map) => {
      const checkpoints = [0.25, 0.55, 0.85];
      for (const cp of checkpoints) {
        if (!exportActiveRef.current || exportCancelledRef.current) return;
        syncFrameAtProgress(cp, true);
        await new Promise((r) => setTimeout(r, 90));
      }
      smoothCamBearingRef.current = activityRef.current.points[0]?.bearing || 0;
      syncFrameAtProgress(0, true);
      await waitForInitialTiles(map, 1400);
    };

    const settleFrameOnMap = async (
      map: maplibregl.Map,
      p: number,
      allowTileWait: boolean
    ) => {
      let rendered = false;
      const onRender = () => {
        rendered = true;
      };
      map.once('render', onRender);
      syncFrameAtProgress(p, true);

      if (!rendered) {
        await waitNextPaint();
      }
      map.off('render', onRender);

      if (allowTileWait && !map.areTilesLoaded()) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            clearTimeout(cap);
            map.off('idle', check);
            resolve();
          };
          const check = () => {
            if (map.areTilesLoaded()) done();
          };
          const cap = window.setTimeout(done, 180);
          map.on('idle', check);
        });
      }
    };

    const pickSupportedWebCodecsConfig = async (
      width: number,
      height: number,
      bitrate: number,
      fps: number
    ): Promise<VideoEncoderConfig | null> => {
      if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
        return null;
      }
      const codecs = [
        'avc1.64002A', // High Profile L4.2
        'avc1.4D002A', // Main Profile L4.2
        'avc1.42E028', // Baseline L4.0
        'avc1.42001E', // Baseline L3.0
      ];
      for (const codec of codecs) {
        const cfg: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          latencyMode: 'realtime',
          hardwareAcceleration: 'prefer-hardware',
        };
        try {
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res.supported) return cfg;
        } catch {
          // try next codec
        }
      }
      return null;
    };

    const startExport = async () => {
      const map = mapRef.current;
      if (!map || !styleReadyRef.current || exportActiveRef.current) return;

      onPlayingChange(false);
      userInteractingRef.current = false;
      setIsFreeCamera(false);
      exportCancelledRef.current = false;
      exportActiveRef.current = true;

      const FPS = 24;
      const { width, height, bitrateBps } = getExportDimensions(
        settingsRef.current.aspectRatio,
        settingsRef.current.exportQuality
      );

      // Boost MapLibre WebGL pixelRatio to match full export resolution (1080p/720p) with zero upscaling blur
      const cssW = Math.max(220, mapWrapperRef.current?.clientWidth || frameSize.w);
      const exportPixelRatio = Math.min(2.5, Math.max(window.devicePixelRatio || 1, width / cssW));
      map.setPixelRatio(exportPixelRatio);

      const compositor = document.createElement('canvas');
      compositor.width = width;
      compositor.height = height;
      const compCtx = compositor.getContext('2d');
      if (!compCtx) {
        restoreMapPixelRatio();
        exportActiveRef.current = false;
        onExportStatusChange({
          state: 'error',
          progress: 0,
          formatLabel: '',
          downloadUrl: null,
          fileName: null,
          errorMessage: 'Could not initialize 2D video compositor canvas.',
        });
        return;
      }
      compCtx.imageSmoothingEnabled = true;
      compCtx.imageSmoothingQuality = 'high';

      if (exportUrlRef.current) {
        URL.revokeObjectURL(exportUrlRef.current);
        exportUrlRef.current = null;
      }

      const webCodecsCfg = await pickSupportedWebCodecsConfig(
        width,
        height,
        bitrateBps,
        FPS
      );

      if (webCodecsCfg) {
        // Deterministic frame-by-frame WebCodecs + mp4-muxer export (zero stutters / zero skipped frames)
        const resLabel = `${width}×${height} · MP4 (H.264 ${FPS}fps)`;
        onExportStatusChange({
          state: 'recording',
          progress: 0,
          formatLabel: resLabel,
          downloadUrl: null,
          fileName: null,
        });

        smoothCamBearingRef.current = activityRef.current.points[0]?.bearing || 0;
        progressRef.current = 0;
        onProgressChange(0);
        await prewarmRouteTiles(map);
        if (!exportActiveRef.current || exportCancelledRef.current) {
          restoreMapPixelRatio();
          return;
        }

        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: {
            codec: 'avc',
            width,
            height,
            frameRate: FPS,
          },
          fastStart: 'in-memory',
        });

        let encoderError: Error | null = null;
        const encoder = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: (err) => {
            encoderError = err instanceof Error ? err : new Error(String(err));
          },
        });

        try {
          encoder.configure(webCodecsCfg);

          const flyFrames = Math.max(24, Math.round(settingsRef.current.durationSec * FPS));
          const outroHoldFrames = settingsRef.current.showIntroOutro ? 14 : 6;
          const totalFrames = flyFrames + outroHoldFrames;
          const frameDurationUs = Math.round(1_000_000 / FPS);
          const encodeStartMs = performance.now();

          for (let i = 0; i < totalFrames; i++) {
            if (!exportActiveRef.current || exportCancelledRef.current || encoderError) {
              break;
            }

            if (i < flyFrames) {
              const p = Math.min(1, i / Math.max(1, flyFrames - 1));
              progressRef.current = p;
              onProgressChange(p);

              await settleFrameOnMap(map, p, i === 0 || i % 16 === 0);
              if (!exportActiveRef.current || exportCancelledRef.current) break;

              const webglCanvas = map.getCanvas();
              const act = activityRef.current;
              const st = settingsRef.current;
              const sample = sampleActivityAtProgress(act, p);

              compCtx.clearRect(0, 0, width, height);
              compCtx.drawImage(
                webglCanvas,
                0,
                0,
                webglCanvas.width,
                webglCanvas.height,
                0,
                0,
                width,
                height
              );
              drawHudOnCanvas(compCtx, width, height, act, sample, st);
            }

            const frame = new VideoFrame(compositor, {
              timestamp: i * frameDurationUs,
              duration: frameDurationUs,
            });
            encoder.encode(frame, { keyFrame: i % 48 === 0 });
            frame.close();

            if (encoder.encodeQueueSize >= 12) {
              await new Promise<void>((resolve) => {
                const prev = encoder.ondequeue;
                encoder.ondequeue = () => {
                  encoder.ondequeue = prev;
                  resolve();
                };
                window.setTimeout(resolve, 30);
              });
            }

            if (i % 4 === 0 || i === totalFrames - 1) {
              const elapsedSec = (performance.now() - encodeStartMs) / 1000;
              const doneFrac = (i + 1) / totalFrames;
              const etaSec =
                doneFrac > 0.05
                  ? Math.max(0, Math.round((elapsedSec / doneFrac) * (1 - doneFrac)))
                  : null;
              onExportStatusChange({
                state: i >= flyFrames ? 'finalizing' : 'recording',
                progress: Math.min(0.98, doneFrac),
                formatLabel: resLabel,
                downloadUrl: null,
                fileName: null,
                etaSec,
              });
            }
          }

          if (exportCancelledRef.current || !exportActiveRef.current) {
            try {
              encoder.close();
            } catch {
              // ignore
            }
            restoreMapPixelRatio();
            return;
          }

          if (encoderError) {
            throw encoderError;
          }

          onExportStatusChange({
            state: 'finalizing',
            progress: 0.99,
            formatLabel: resLabel,
            downloadUrl: null,
            fileName: null,
          });

          await encoder.flush();
          encoder.close();
          muxer.finalize();

          const blob = new Blob([target.buffer], { type: 'video/mp4' });
          const url = URL.createObjectURL(blob);
          exportUrlRef.current = url;
          const safeName = (
            settingsRef.current.activityTitleOverride?.trim() ||
            activityRef.current.name
          )
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

          restoreMapPixelRatio();
          exportActiveRef.current = false;

          onExportStatusChange({
            state: 'done',
            progress: 1,
            formatLabel: resLabel,
            downloadUrl: url,
            fileName: `${safeName || 'gpx-3d-flyover'}.mp4`,
          });
          return;
        } catch (err) {
          try {
            encoder.close();
          } catch {
            // ignore
          }
          restoreMapPixelRatio();
          exportActiveRef.current = false;
          onExportStatusChange({
            state: 'error',
            progress: 0,
            formatLabel: resLabel,
            downloadUrl: null,
            fileName: null,
            errorMessage:
              err instanceof Error
                ? `Video encoding error: ${err.message}`
                : 'Failed to encode 1080p MP4 video.',
          });
          return;
        }
      }

      // Fallback to MediaRecorder if WebCodecs VideoEncoder is unavailable
      const format = getSupportedRecorderFormat();
      const resLabel = `${width}×${height} · ${format.label}`;
      onExportStatusChange({
        state: 'recording',
        progress: 0,
        formatLabel: resLabel,
        downloadUrl: null,
        fileName: null,
      });

      smoothCamBearingRef.current = activityRef.current.points[0]?.bearing || 0;
      progressRef.current = 0;
      onProgressChange(0);
      syncFrameAtProgress(0, true);

      await waitForInitialTiles(map, 2000);
      if (!exportActiveRef.current) {
        restoreMapPixelRatio();
        return;
      }

      let stream: MediaStream;
      let recorder: MediaRecorder;
      try {
        stream = compositor.captureStream(30);
        recorder = new MediaRecorder(stream, {
          mimeType: format.mimeType,
          videoBitsPerSecond: bitrateBps,
        });
      } catch (err) {
        restoreMapPixelRatio();
        exportActiveRef.current = false;
        onExportStatusChange({
          state: 'error',
          progress: 0,
          formatLabel: resLabel,
          downloadUrl: null,
          fileName: null,
          errorMessage:
            err instanceof Error
              ? err.message
              : 'MediaRecorder is not supported in this browser.',
        });
        return;
      }

      mediaRecorderRef.current = recorder;
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        restoreMapPixelRatio();
        const wasCancelled = exportCancelledRef.current;
        exportActiveRef.current = false;
        if (wasCancelled || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: format.mimeType });
        const url = URL.createObjectURL(blob);
        exportUrlRef.current = url;
        const safeName = (
          settingsRef.current.activityTitleOverride?.trim() ||
          activityRef.current.name
        )
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');

        onExportStatusChange({
          state: 'done',
          progress: 1,
          formatLabel: resLabel,
          downloadUrl: url,
          fileName: `${safeName || 'gpx-3d-flyover'}.${format.extension}`,
        });
      };

      recorder.start(250);

      const totalDurationMs = Math.max(5, settingsRef.current.durationSec) * 1000;
      const outroHoldMs = settingsRef.current.showIntroOutro ? 1100 : 350;
      const startTime = performance.now();

      const renderExportFrame = (now: number) => {
        if (!exportActiveRef.current) return;
        const elapsedMs = now - startTime;
        const p = Math.min(1, elapsedMs / totalDurationMs);

        progressRef.current = p;
        onProgressChange(p);
        syncFrameAtProgress(p, true);

        const webglCanvas = map.getCanvas();
        const act = activityRef.current;
        const st = settingsRef.current;
        const sample = sampleActivityAtProgress(act, p);

        try {
          compCtx.clearRect(0, 0, width, height);
          compCtx.drawImage(
            webglCanvas,
            0,
            0,
            webglCanvas.width,
            webglCanvas.height,
            0,
            0,
            width,
            height
          );
          drawHudOnCanvas(compCtx, width, height, act, sample, st);
        } catch (err) {
          restoreMapPixelRatio();
          exportActiveRef.current = false;
          try {
            recorder.stop();
          } catch {
            // ignore
          }
          onExportStatusChange({
            state: 'error',
            progress: 0,
            formatLabel: resLabel,
            downloadUrl: null,
            fileName: null,
            errorMessage:
              err instanceof Error
                ? `Canvas export blocked: ${err.message}`
                : 'Failed to composite video frames.',
          });
          return;
        }

        const totalWithHold = totalDurationMs + outroHoldMs;
        onExportStatusChange({
          state: elapsedMs >= totalDurationMs ? 'finalizing' : 'recording',
          progress: Math.min(0.99, elapsedMs / totalWithHold),
          formatLabel: resLabel,
          downloadUrl: null,
          fileName: null,
        });

        if (elapsedMs < totalWithHold) {
          exportRafRef.current = requestAnimationFrame(renderExportFrame);
        } else {
          exportRafRef.current = null;
          recorder.stop();
        }
      };

      exportRafRef.current = requestAnimationFrame(renderExportFrame);
    };

    const fitWholeRoute = () => {
      const map = mapRef.current;
      if (!map) return;
      userInteractingRef.current = true;
      setIsFreeCamera(true);
      onPlayingChange(false);
      map.fitBounds(activityRef.current.bounds, {
        padding: 64,
        pitch: 48,
        duration: 900,
      });
    };

    useImperativeHandle(ref, () => ({
      startExport,
      cancelExport,
      fitWholeRoute,
    }));

    return (
      <div ref={stageContainerRef} className="stage-area">
        <div
          className="stage-frame"
          style={{
            width: `${frameSize.w}px`,
            height: `${frameSize.h}px`,
          }}
        >
          <div ref={mapWrapperRef} className="map-canvas-host" />
          <canvas ref={hudCanvasRef} className="hud-overlay-canvas" />

          {tilesLoading && (
            <div className="tiles-badge">
              <span className="pulse-dot" />
              Streaming 3D terrain…
            </div>
          )}

          {isFreeCamera && !isPlaying && (
            <button
              type="button"
              className="recenter-pill"
              onClick={() => {
                userInteractingRef.current = false;
                setIsFreeCamera(false);
                syncFrameAtProgress(progressRef.current, true);
              }}
            >
              Re-lock 3D Camera
            </button>
          )}
        </div>
      </div>
    );
  }
);

FlyoverStage.displayName = 'FlyoverStage';
