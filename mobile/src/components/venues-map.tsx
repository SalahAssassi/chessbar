import { useMemo, useState, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Fonts, Palette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { buildIndex, clustersFor, type Region, zoomToDelta } from '@/lib/clusters';
import { EUROPE_REGION, type MapPoint } from '@/lib/venues';

/**
 * Carte des bars (Apple Plans sur iPhone, Google Maps sur Android, via react-native-maps) :
 * marqueurs regroupés ; toucher un groupe zoome dessus, toucher un bar ouvre sa fiche.
 */
export function VenuesMap({
  ref,
  points,
  selected,
  showsUserLocation,
  onSelect,
  onZoomTo,
}: {
  ref?: Ref<MapView>;
  points: MapPoint[];
  selected: string | null;
  showsUserLocation: boolean;
  onSelect: (slug: string) => void;
  onZoomTo: (region: Region) => void;
}) {
  const t = useTheme();
  const [region, setRegion] = useState<Region>(EUROPE_REGION);
  const index = useMemo(() => buildIndex(points), [points]);
  const markers = useMemo(() => clustersFor(index, region), [index, region]);

  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={EUROPE_REGION}
      onRegionChangeComplete={setRegion}
      userInterfaceStyle={t.scheme}
      showsUserLocation={showsUserLocation}
      showsPointsOfInterests={false}
      rotateEnabled={false}
      pitchEnabled={false}
      accessibilityLabel="Carte des bars partenaires. La vue Liste propose les mêmes bars."
    >
      {markers.map((m) =>
        m.kind === 'cluster' ? (
          <Marker
            key={m.id}
            coordinate={{ latitude: m.latitude, longitude: m.longitude }}
            tracksViewChanges={false}
            accessibilityLabel={`${m.count} bars, toucher pour zoomer`}
            onPress={() => {
              // Zoom juste assez pour que le groupe se sépare
              const delta = zoomToDelta(m.expansionZoom);
              onZoomTo({
                latitude: m.latitude,
                longitude: m.longitude,
                latitudeDelta: delta * (region.latitudeDelta / region.longitudeDelta),
                longitudeDelta: delta,
              });
            }}
          >
            <View style={[styles.cluster, { borderColor: Palette.brass }]}>
              <Text style={styles.clusterText}>{m.count}</Text>
            </View>
          </Marker>
        ) : (
          <Marker
            key={`${m.id}-${m.id === selected}`}
            coordinate={{ latitude: m.latitude, longitude: m.longitude }}
            tracksViewChanges={false}
            accessibilityLabel={`${m.point.name}, ${m.point.city}${m.point.upcoming ? `, ${m.point.upcoming} tournois à venir` : ''}`}
            onPress={() => onSelect(m.point.slug)}
          >
            <View
              style={[
                styles.bar,
                {
                  backgroundColor: m.point.upcoming > 0 ? Palette.brass : '#8A8172',
                  transform: [{ scale: m.id === selected ? 1.4 : 1 }],
                },
              ]}
            />
          </Marker>
        ),
      )}
    </MapView>
  );
}

const styles = StyleSheet.create({
  cluster: {
    minWidth: 36,
    height: 36,
    paddingHorizontal: 6,
    borderRadius: 18,
    borderWidth: 2,
    backgroundColor: Palette.walnut,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterText: { color: Palette.ivory, fontFamily: Fonts.bold, fontSize: 14 },
  bar: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: Palette.ink },
});
