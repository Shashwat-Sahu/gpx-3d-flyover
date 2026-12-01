import type { UnitSystem } from '../types/gpx';

const KM_TO_MI = 0.621371;
const M_TO_FT = 3.28084;

export function formatDistance(distKm: number, units: UnitSystem, decimals = 2): string {
  if (units === 'imperial') {
    return `${(distKm * KM_TO_MI).toFixed(decimals)} mi`;
  }
  return `${distKm.toFixed(decimals)} km`;
}

export function formatDistanceValue(distKm: number, units: UnitSystem, decimals = 2): { value: string; unit: string } {
  if (units === 'imperial') {
    return { value: (distKm * KM_TO_MI).toFixed(decimals), unit: 'MI' };
  }
  return { value: distKm.toFixed(decimals), unit: 'KM' };
}

export function formatElevation(eleM: number, units: UnitSystem): string {
  if (units === 'imperial') {
    return `${Math.round(eleM * M_TO_FT)} ft`;
  }
  return `${Math.round(eleM)} m`;
}

export function formatElevationValue(eleM: number, units: UnitSystem): { value: string; unit: string } {
  if (units === 'imperial') {
    return { value: `${Math.round(eleM * M_TO_FT)}`, unit: 'FT' };
  }
  return { value: `${Math.round(eleM)}`, unit: 'M' };
}

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPace(secPerKm: number, units: UnitSystem): { value: string; unit: string } {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3600) {
    return { value: '--:--', unit: units === 'imperial' ? '/MI' : '/KM' };
  }
  const adjustedSec = units === 'imperial' ? secPerKm / KM_TO_MI : secPerKm;
  const mins = Math.floor(adjustedSec / 60);
  const secs = Math.round(adjustedSec % 60);
  const finalMins = secs === 60 ? mins + 1 : mins;
  const finalSecs = secs === 60 ? 0 : secs;
  return {
    value: `${finalMins}:${String(finalSecs).padStart(2, '0')}`,
    unit: units === 'imperial' ? '/MI' : '/KM',
  };
}

export function formatSpeed(speedKmh: number, units: UnitSystem): { value: string; unit: string } {
  if (!Number.isFinite(speedKmh) || speedKmh < 0) {
    return { value: '0.0', unit: units === 'imperial' ? 'MPH' : 'KM/H' };
  }
  if (units === 'imperial') {
    return { value: (speedKmh * KM_TO_MI).toFixed(1), unit: 'MPH' };
  }
  return { value: speedKmh.toFixed(1), unit: 'KM/H' };
}

export function formatDateShort(iso: string | null): string {
  if (!iso) return 'GPX Activity';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'GPX Activity';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
