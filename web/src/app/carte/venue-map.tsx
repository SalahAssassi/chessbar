"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { type GeoJSONSource, setWorkerUrl } from "maplibre-gl";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import Map, {
  Layer,
  type LayerProps,
  type MapLayerMouseEvent,
  type MapRef,
  NavigationControl,
  Source,
} from "react-map-gl/maplibre";

import type { MapPoint } from "./data";

// Worker copié dans public/ par scripts/copy-maplibre-worker.mjs
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

/** Carte cadrée sur tout le continent européen. */
const EUROPE_BOUNDS: [number, number, number, number] = [-25, 34, 45, 72]; // ouest, sud, est, nord
const STYLES = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  light: "https://tiles.openfreemap.org/styles/positron",
};
const SOURCE = "bars";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** Mouvement réduit demandé par le système : la caméra saute au lieu de voler. */
function useReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(REDUCED_MOTION);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
}

const clusters: LayerProps = {
  id: "clusters",
  type: "circle",
  source: SOURCE,
  filter: ["has", "point_count"],
  paint: {
    "circle-color": "#6b4f3a",
    "circle-stroke-color": "#c9a227",
    "circle-stroke-width": 2,
    "circle-radius": ["step", ["get", "point_count"], 16, 10, 22, 50, 30],
  },
};
const clusterCount: LayerProps = {
  id: "cluster-count",
  type: "symbol",
  source: SOURCE,
  filter: ["has", "point_count"],
  layout: { "text-field": "{point_count_abbreviated}", "text-size": 13 },
  paint: { "text-color": "#f4efe6" },
};
const barLayer: LayerProps = {
  id: "bars",
  type: "circle",
  source: SOURCE,
  filter: ["!", ["has", "point_count"]],
  paint: {
    // Laiton : au moins un tournoi à venir ; gris chaud : aucun
    "circle-color": ["case", [">", ["get", "upcoming"], 0], "#c9a227", "#8a8172"],
    "circle-radius": 8,
    "circle-stroke-color": "#0f1115",
    "circle-stroke-width": 2,
  },
};

export default function VenueMap({
  points,
  selected,
  onSelect,
  onReady,
}: {
  points: MapPoint[];
  selected: string | null;
  onSelect: (slug: string) => void;
  /** Appelé quand le fond de carte est chargé (fin de l'état de chargement). */
  onReady?: () => void;
}) {
  const map = useRef<MapRef>(null);
  const { resolvedTheme } = useTheme();
  const reducedMotion = useReducedMotion();

  const geojson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: "FeatureCollection",
      features: points.map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.longitude, p.latitude] },
        properties: { slug: p.slug, name: p.name, upcoming: p.upcoming },
      })),
    }),
    [points],
  );

  const highlight = useMemo<LayerProps>(
    () => ({
      id: "selected",
      type: "circle",
      source: SOURCE,
      filter: ["==", ["get", "slug"], selected ?? ""],
      paint: {
        "circle-color": "rgba(0,0,0,0)",
        "circle-radius": 14,
        "circle-stroke-color": "#c9a227",
        "circle-stroke-width": 3,
      },
    }),
    [selected],
  );

  // Le bar choisi dans la liste est centré sur la carte
  useEffect(() => {
    const point = points.find((p) => p.slug === selected);
    if (point && map.current) {
      map.current.flyTo({
        center: [point.longitude, point.latitude],
        zoom: Math.max(map.current.getZoom(), 12),
        duration: reducedMotion ? 0 : 900,
      });
    }
  }, [selected, points, reducedMotion]);

  async function onClick(event: MapLayerMouseEvent) {
    const feature = event.features?.[0];
    if (!feature || !map.current) return;
    if (feature.properties?.cluster_id !== undefined) {
      const source = map.current.getSource(SOURCE) as GeoJSONSource;
      const zoom = await source.getClusterExpansionZoom(feature.properties.cluster_id);
      const [lng, lat] = (feature.geometry as GeoJSON.Point).coordinates;
      map.current.easeTo({ center: [lng, lat], zoom, duration: reducedMotion ? 0 : 600 });
      return;
    }
    onSelect(String(feature.properties?.slug));
  }

  return (
    <Map
      ref={map}
      initialViewState={{ bounds: EUROPE_BOUNDS, fitBoundsOptions: { padding: 20 } }}
      maxBounds={EUROPE_BOUNDS}
      mapStyle={resolvedTheme === "light" ? STYLES.light : STYLES.dark}
      interactiveLayerIds={["clusters", "bars"]}
      onClick={onClick}
      onLoad={onReady}
      cursor="pointer"
      attributionControl={{ compact: false }}
      style={{ width: "100%", height: "100%" }}
    >
      <NavigationControl position="top-right" showCompass={false} />
      <Source
        id={SOURCE}
        type="geojson"
        data={geojson}
        cluster
        clusterMaxZoom={11}
        clusterRadius={45}
      >
        <Layer {...clusters} />
        <Layer {...clusterCount} />
        <Layer {...barLayer} />
        <Layer {...highlight} />
      </Source>
    </Map>
  );
}
