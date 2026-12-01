import type {
  AspectRatioId,
  ExportQuality,
  FlyoverSettings,
  ParsedActivity,
  TelemetrySample,
} from '../types/gpx';
import {
  formatDateShort,
  formatDistanceValue,
  formatDuration,
  formatElevationValue,
  formatPace,
  formatSpeed,
} from './formatters';

export function getExportDimensions(
  aspectRatio: AspectRatioId,
  quality: ExportQuality = '1080p'
): {
  width: number;
  height: number;
  bitrateBps: number;
} {
  const isFhd = quality === '1080p';
  const bitrateBps = isFhd ? 18_000_000 : 10_000_000;

  switch (aspectRatio) {
    case '9:16':
      return isFhd
        ? { width: 1080, height: 1920, bitrateBps }
        : { width: 720, height: 1280, bitrateBps };
    case '1:1':
      return { width: 1080, height: 1080, bitrateBps };
    case '16:9':
    default:
      return isFhd
        ? { width: 1920, height: 1080, bitrateBps }
        : { width: 1280, height: 720, bitrateBps };
  }
}

export function getSupportedRecorderFormat(): {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
} {
  const candidates: Array<{
    mimeType: string;
    extension: 'mp4' | 'webm';
    label: string;
  }> = [
    { mimeType: 'video/mp4;codecs=avc1.64002A', extension: 'mp4', label: 'MP4 (H.264 High)' },
    { mimeType: 'video/mp4;codecs=avc1.4D002A', extension: 'mp4', label: 'MP4 (H.264 Main)' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM (VP9)' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm', label: 'WebM (VP8)' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
  ];

  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm', label: 'WebM' };
  }

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm', label: 'WebM' };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawHudOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activity: ParsedActivity,
  sample: TelemetrySample,
  settings: FlyoverSettings
) {
  const scale = Math.min(width, height) / 720;
  const pad = Math.round(28 * scale);
  const title = (settings.activityTitleOverride?.trim() || activity.name).slice(0, 48);

  // Subtle top & bottom cinematic gradient vignettes so white text always pops
  const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.24);
  topGrad.addColorStop(0, 'rgba(6, 10, 18, 0.72)');
  topGrad.addColorStop(1, 'rgba(6, 10, 18, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, height * 0.24);

  const botGrad = ctx.createLinearGradient(0, height * 0.65, 0, height);
  botGrad.addColorStop(0, 'rgba(6, 10, 18, 0)');
  botGrad.addColorStop(1, 'rgba(6, 10, 18, 0.84)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, height * 0.65, width, height * 0.35);

  // Top-left activity header badge
  ctx.save();
  const badgeH = Math.round(26 * scale);
  const typeLabel = activity.type.toUpperCase();
  ctx.font = `800 ${Math.round(12 * scale)}px Inter, system-ui, sans-serif`;
  const badgeW = Math.round(ctx.measureText(typeLabel).width + 20 * scale);

  drawRoundedRect(ctx, pad, pad, badgeW, badgeH, 6 * scale);
  ctx.fillStyle = settings.routeColor || '#FC4C02';
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(typeLabel, pad + 10 * scale, pad + badgeH / 2 + 0.5);

  const dateStr = formatDateShort(activity.startDateIso);
  ctx.font = `600 ${Math.round(13 * scale)}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fillText(dateStr, pad + badgeW + 10 * scale, pad + badgeH / 2 + 0.5);

  // Activity Title
  ctx.font = `800 ${Math.round(24 * scale)}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 10 * scale;
  ctx.fillText(title, pad, pad + badgeH + 10 * scale);
  ctx.restore();

  // Top-right 3D Flyover watermark badge
  ctx.save();
  const wmText = '3D FLYOVER';
  ctx.font = `700 ${Math.round(11 * scale)}px Inter, system-ui, sans-serif`;
  const wmW = ctx.measureText(wmText).width + 24 * scale;
  const wmH = 26 * scale;
  drawRoundedRect(ctx, width - pad - wmW, pad, wmW, wmH, 13 * scale);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.textBaseline = 'middle';
  ctx.fillText(wmText, width - pad - wmW + 12 * scale, pad + wmH / 2);
  ctx.restore();

  if (settings.showHud) {
    // Bottom telemetry strip
    const isPortrait = width < height;
    const chartHeight = settings.showElevationChart ? Math.round((isPortrait ? 78 : 88) * scale) : 0;
    const cardsY = height - pad - chartHeight - (chartHeight > 0 ? 14 * scale : 0) - Math.round(76 * scale);

    const dist = formatDistanceValue(sample.distKm, settings.units);
    const paceOrSpeed =
      activity.type === 'ride'
        ? formatSpeed(sample.speedKmh, settings.units)
        : formatPace(sample.paceSecPerKm, settings.units);
    const ele = formatElevationValue(sample.ele, settings.units);
    const gain = formatElevationValue(sample.cumGainM, settings.units);

    const metrics: Array<{ label: string; value: string; unit: string }> = [
      { label: 'DISTANCE', value: dist.value, unit: dist.unit },
      {
        label: activity.type === 'ride' ? 'SPEED' : 'PACE',
        value: paceOrSpeed.value,
        unit: paceOrSpeed.unit,
      },
      { label: 'ELEVATION', value: ele.value, unit: `${ele.unit} (+${gain.value})` },
      { label: 'TIME', value: formatDuration(sample.elapsedSec), unit: '' },
    ];

    if (sample.hr && !isPortrait) {
      metrics.push({ label: 'HEART RATE', value: `${sample.hr}`, unit: 'BPM' });
    }

    const gap = Math.round(10 * scale);
    const totalCardsW = width - pad * 2;
    const cardW = (totalCardsW - gap * (metrics.length - 1)) / metrics.length;
    const cardH = Math.round(74 * scale);

    metrics.forEach((m, idx) => {
      const cx = pad + idx * (cardW + gap);
      ctx.save();
      drawRoundedRect(ctx, cx, cardsY, cardW, cardH, 12 * scale);
      ctx.fillStyle = 'rgba(10, 15, 28, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `700 ${Math.round(10 * scale)}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.textBaseline = 'top';
      ctx.fillText(m.label, cx + 14 * scale, cardsY + 12 * scale);

      ctx.font = `800 ${Math.round(24 * scale)}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(m.value, cx + 14 * scale, cardsY + 30 * scale);

      if (m.unit) {
        const valW = ctx.measureText(m.value).width;
        ctx.font = `700 ${Math.round(11 * scale)}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = settings.routeColor || '#FC4C02';
        ctx.fillText(m.unit, cx + 14 * scale + valW + 6 * scale, cardsY + 41 * scale);
      }
      ctx.restore();
    });

    // Elevation profile chart
    if (settings.showElevationChart && activity.points.length >= 2) {
      const chartX = pad;
      const chartY = height - pad - chartHeight;
      const chartW = width - pad * 2;

      ctx.save();
      drawRoundedRect(ctx, chartX, chartY, chartW, chartHeight, 12 * scale);
      ctx.fillStyle = 'rgba(10, 15, 28, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const innerPadX = 14 * scale;
      const innerPadY = 14 * scale;
      const plotW = chartW - innerPadX * 2;
      const plotH = chartHeight - innerPadY * 2;
      const minE = activity.minEleM;
      const spanE = Math.max(15, activity.maxEleM - minE);
      const pts = activity.points;
      const totalD = Math.max(0.001, activity.totalDistanceKm);

      const getXY = (idx: number) => {
        const p = pts[idx];
        const px = chartX + innerPadX + (p.distKm / totalD) * plotW;
        const py = chartY + innerPadY + plotH - ((p.ele - minE) / spanE) * plotH;
        return { x: px, y: py };
      };

      // Full route subtle silhouette
      ctx.beginPath();
      const first = getXY(0);
      ctx.moveTo(first.x, chartY + innerPadY + plotH);
      ctx.lineTo(first.x, first.y);
      const stride = Math.max(1, Math.floor(pts.length / 180));
      for (let i = stride; i < pts.length; i += stride) {
        const { x, y } = getXY(i);
        ctx.lineTo(x, y);
      }
      const last = getXY(pts.length - 1);
      ctx.lineTo(last.x, last.y);
      ctx.lineTo(last.x, chartY + innerPadY + plotH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();

      // Completed portion gradient fill
      const curX = chartX + innerPadX + sample.progress * plotW;
      const curY = chartY + innerPadY + plotH - ((sample.ele - minE) / spanE) * plotH;

      ctx.save();
      ctx.beginPath();
      ctx.rect(chartX, chartY, curX - chartX, chartHeight);
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(first.x, chartY + innerPadY + plotH);
      ctx.lineTo(first.x, first.y);
      for (let i = stride; i < pts.length; i += stride) {
        const { x, y } = getXY(i);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(last.x, last.y);
      ctx.lineTo(last.x, chartY + innerPadY + plotH);
      ctx.closePath();

      const fillGrad = ctx.createLinearGradient(0, chartY + innerPadY, 0, chartY + innerPadY + plotH);
      fillGrad.addColorStop(0, 'rgba(252, 76, 2, 0.55)');
      fillGrad.addColorStop(1, 'rgba(252, 76, 2, 0.05)');
      ctx.fillStyle = fillGrad;
      ctx.fill();

      // Active stroke
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (let i = stride; i < pts.length; i += stride) {
        const { x, y } = getXY(i);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(last.x, last.y);
      ctx.strokeStyle = settings.routeColor || '#FC4C02';
      ctx.lineWidth = 2.5 * scale;
      ctx.stroke();
      ctx.restore();

      // Current marker dot on elevation graph
      ctx.beginPath();
      ctx.arc(curX, curY, 5.5 * scale, 0, Math.PI * 2);
      ctx.fillStyle = settings.routeColor || '#FC4C02';
      ctx.fill();
      ctx.lineWidth = 2.5 * scale;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.restore();
    }
  }

  // Optional Intro / Outro Summary Card overlay
  if (settings.showIntroOutro) {
    if (sample.progress < 0.08) {
      const alpha = 1 - sample.progress / 0.08;
      drawCenterSummaryCard(ctx, width, height, scale, activity, settings, 'FLYOVER START', alpha);
    } else if (sample.progress > 0.91) {
      const alpha = Math.min(1, (sample.progress - 0.91) / 0.06);
      drawCenterSummaryCard(ctx, width, height, scale, activity, settings, 'ACTIVITY SUMMARY', alpha);
    }
  }
}

function drawCenterSummaryCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  activity: ParsedActivity,
  settings: FlyoverSettings,
  eyebrow: string,
  alpha: number
) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const cardW = Math.min(width - 64 * scale, 480 * scale);
  const cardH = 152 * scale;
  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2 - 20 * scale;

  drawRoundedRect(ctx, x, y, cardW, cardH, 18 * scale);
  ctx.fillStyle = 'rgba(10, 15, 28, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(252, 76, 2, 0.65)';
  ctx.lineWidth = 2 * scale;
  ctx.stroke();

  ctx.font = `800 ${Math.round(11 * scale)}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = settings.routeColor || '#FC4C02';
  ctx.textAlign = 'center';
  ctx.fillText(eyebrow, width / 2, y + 26 * scale);

  const title = (settings.activityTitleOverride?.trim() || activity.name).slice(0, 36);
  ctx.font = `800 ${Math.round(22 * scale)}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(title, width / 2, y + 54 * scale);

  const dist = formatDistanceValue(activity.totalDistanceKm, settings.units);
  const gain = formatElevationValue(activity.totalElevGainM, settings.units);
  const pace =
    activity.type === 'ride'
      ? formatSpeed(activity.avgSpeedKmh, settings.units)
      : formatPace(activity.avgPaceSecPerKm, settings.units);

  const cols = [
    { l: 'DISTANCE', v: `${dist.value} ${dist.unit.toLowerCase()}` },
    { l: 'TIME', v: formatDuration(activity.movingDurationSec) },
    { l: 'ELEV GAIN', v: `+${gain.value} ${gain.unit.toLowerCase()}` },
    { l: activity.type === 'ride' ? 'AVG SPEED' : 'AVG PACE', v: `${pace.value} ${pace.unit.toLowerCase()}` },
  ];

  cols.forEach((col, i) => {
    const colX = x + ((i + 0.5) * cardW) / cols.length;
    ctx.font = `700 ${Math.round(10 * scale)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(col.l, colX, y + 96 * scale);

    ctx.font = `800 ${Math.round(16 * scale)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(col.v, colX, y + 120 * scale);
  });

  ctx.restore();
}
