import type { StyleSpecification } from 'maplibre-gl';
import type { MapStyleId } from '../types/gpx';

export interface MapStyleOption {
  id: MapStyleId;
  label: string;
  description: string;
  previewGradient: string;
}

export const MAP_STYLE_OPTIONS: MapStyleOption[] = [
  {
    id: 'satellite',
    label: '3D Satellite',
    description: 'Esri World Imagery + 3D DEM',
    previewGradient: 'linear-gradient(135deg, #1b3b2b 0%, #3d5a3c 50%, #8b7b5b 100%)',
  },
  {
    id: 'dark',
    label: 'Strava Dark',
    description: 'Night matte + glowing trail',
    previewGradient: 'linear-gradient(135deg, #0b0f17 0%, #1d2638 60%, #fc4c02 100%)',
  },
  {
    id: 'topo',
    label: 'Alpine Topo',
    description: 'Contours, trails & hillshade',
    previewGradient: 'linear-gradient(135deg, #d7e5cb 0%, #c6b692 60%, #7d9672 100%)',
  },
  {
    id: 'voyager',
    label: 'Clean Light',
    description: 'Crisp streets & relief shading',
    previewGradient: 'linear-gradient(135deg, #eef2f6 0%, #cbd5e1 60%, #93c5fd 100%)',
  },
];

const TERRARIUM_TILES = [
  'https://s3.amazonaws.com/elevation-tiles-prd/terrarium/{z}/{x}/{y}.png',
];

export function buildMapStyle(
  styleId: MapStyleId,
  terrainExaggeration = 1.45
): StyleSpecification {
  const sources: StyleSpecification['sources'] = {
    'terrain-dem': {
      type: 'raster-dem',
      tiles: TERRARIUM_TILES,
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: 'Terrain © Mapzen / AWS',
    },
    'hillshade-dem': {
      type: 'raster-dem',
      tiles: TERRARIUM_TILES,
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
    },
  };

  const layers: StyleSpecification['layers'] = [];

  if (styleId === 'satellite') {
    sources['esri-satellite'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagery © Esri',
    };
    sources['esri-labels'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
    };

    layers.push(
      {
        id: 'base-satellite',
        type: 'raster',
        source: 'esri-satellite',
        paint: {
          'raster-contrast': 0.08,
          'raster-saturation': 0.12,
        },
      },
      {
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'hillshade-dem',
        paint: {
          'hillshade-exaggeration': 0.35,
          'hillshade-shadow-color': '#050811',
          'hillshade-highlight-color': '#ffffff',
        },
      },
      {
        id: 'place-labels',
        type: 'raster',
        source: 'esri-labels',
        paint: {
          'raster-opacity': 0.78,
        },
      }
    );
  } else if (styleId === 'dark') {
    sources['esri-dark'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 16,
      attribution: 'Map © Esri',
    };
    sources['esri-dark-ref'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 16,
    };

    layers.push(
      {
        id: 'base-dark',
        type: 'raster',
        source: 'esri-dark',
        paint: {
          'raster-brightness-max': 0.75,
          'raster-contrast': 0.25,
        },
      },
      {
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'hillshade-dem',
        paint: {
          'hillshade-exaggeration': 0.72,
          'hillshade-shadow-color': '#020617',
          'hillshade-highlight-color': '#38bdf8',
          'hillshade-accent-color': '#fc4c02',
        },
      },
      {
        id: 'dark-labels',
        type: 'raster',
        source: 'esri-dark-ref',
        paint: {
          'raster-opacity': 0.75,
        },
      }
    );
  } else if (styleId === 'topo') {
    sources['esri-topo'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Topo © Esri',
    };

    layers.push(
      {
        id: 'base-topo',
        type: 'raster',
        source: 'esri-topo',
      },
      {
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'hillshade-dem',
        paint: {
          'hillshade-exaggeration': 0.45,
          'hillshade-shadow-color': '#1e293b',
        },
      }
    );
  } else {
    sources['esri-light'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Streets © Esri',
    };

    layers.push(
      {
        id: 'base-light',
        type: 'raster',
        source: 'esri-light',
      },
      {
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'hillshade-dem',
        paint: {
          'hillshade-exaggeration': 0.4,
          'hillshade-shadow-color': '#334155',
        },
      }
    );
  }

  return {
    version: 8,
    sources,
    layers,
    terrain: {
      source: 'terrain-dem',
      exaggeration: terrainExaggeration,
    },
    sky: {
      'sky-color': styleId === 'dark' ? '#070b14' : '#7cb5ec',
      'sky-horizon-blend': 0.55,
      'horizon-color': styleId === 'dark' ? '#1a233a' : '#dbeafe',
      'horizon-fog-blend': 0.7,
      'fog-color': styleId === 'dark' ? '#0f172a' : '#e2e8f0',
      'fog-ground-blend': 0.5,
    },
  };
}
