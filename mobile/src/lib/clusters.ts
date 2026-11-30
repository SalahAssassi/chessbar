/** Regroupement des bars proches en un seul marqueur (supercluster, pur JavaScript). */

import Supercluster, { type ClusterProperties } from 'supercluster';

import type { MapPoint } from './venues';

export type Region = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

export type ClusterMarker =
  | { kind: 'bar'; id: string; latitude: number; longitude: number; point: MapPoint }
  | {
      kind: 'cluster';
      id: string;
      latitude: number;
      longitude: number;
      count: number;
      /** Zoom auquel le groupe se sépare : utilisé pour zoomer au toucher. */
      expansionZoom: number;
    };

type Props = { point: MapPoint };

export function buildIndex(points: MapPoint[]): Supercluster<Props> {
  const index = new Supercluster<Props>({ radius: 50, maxZoom: 16 });
  index.load(
    points.map((point) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [point.longitude, point.latitude] },
      properties: { point },
    })),
  );
  return index;
}

/** Niveau de zoom (style tuiles web) correspondant à l'étendue visible de la carte. */
export function regionToZoom(region: Region): number {
  const zoom = Math.log2(360 / Math.max(region.longitudeDelta, 1e-6));
  return Math.max(0, Math.min(20, Math.round(zoom)));
}

/** Delta de longitude affiché à un zoom donné (inverse de regionToZoom). */
export function zoomToDelta(zoom: number): number {
  return 360 / 2 ** zoom;
}

export function clustersFor(index: Supercluster<Props>, region: Region): ClusterMarker[] {
  const west = region.longitude - region.longitudeDelta / 2;
  const east = region.longitude + region.longitudeDelta / 2;
  const south = Math.max(-85, region.latitude - region.latitudeDelta / 2);
  const north = Math.min(85, region.latitude + region.latitudeDelta / 2);
  return index.getClusters([west, south, east, north], regionToZoom(region)).map((feature) => {
    const [longitude, latitude] = feature.geometry.coordinates;
    const props = feature.properties as Partial<ClusterProperties> & Partial<Props>;
    if (props.cluster && props.cluster_id !== undefined) {
      return {
        kind: 'cluster',
        id: `groupe-${props.cluster_id}`,
        latitude,
        longitude,
        count: props.point_count ?? 0,
        expansionZoom: index.getClusterExpansionZoom(props.cluster_id),
      };
    }
    const point = props.point as MapPoint;
    return { kind: 'bar', id: point.slug, latitude, longitude, point };
  });
}
