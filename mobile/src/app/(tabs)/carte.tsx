import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type MapView from 'react-native-maps';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VenuePanel } from '@/components/venue-panel';
import { VenuesMap } from '@/components/venues-map';
import { AppText, Button, EmptyState, ErrorState, Field, LoadingState } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/api';
import type { Region } from '@/lib/clusters';
import { plural } from '@/lib/format';
import {
  type Coordinates,
  fetchAllVenues,
  formatDistance,
  MAP_PERIODS,
  type MapPeriod,
  regionAround,
  sortByDistance,
  toPoints,
} from '@/lib/venues';

type Mode = 'carte' | 'liste';

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[
              styles.chip,
              {
                borderColor: selected ? t.accent : t.border,
                backgroundColor: selected ? t.accent : t.surface,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: selected ? t.onAccent : t.text }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const MODES = [
  { value: 'carte', label: 'Carte' },
  { value: 'liste', label: 'Liste' },
] as const;

/** Carte des bars : filtres, carte ou liste (même contenu), « Autour de moi », fiche du bar. */
export default function MapScreen() {
  const t = useTheme();
  const reducedMotion = useReducedMotion();
  const map = useRef<MapView>(null);
  const [city, setCity] = useState('');
  const [period, setPeriod] = useState<MapPeriod>('');
  const [mode, setMode] = useState<Mode>('carte');
  const [selected, setSelected] = useState<string | null>(null);
  const [position, setPosition] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string>();

  const deferredCity = useDeferredValue(city);
  const query = useQuery({
    queryKey: ['venues-all', deferredCity.trim().toLowerCase(), period],
    queryFn: () => fetchAllVenues(deferredCity, period),
    placeholderData: (previous) => previous,
  });
  const venues = useMemo(() => query.data ?? [], [query.data]);
  const points = useMemo(() => toPoints(venues), [venues]);
  const rows = useMemo(() => sortByDistance(venues, position), [venues, position]);
  const current = rows.find((r) => r.venue.slug === selected) ?? null;

  function moveTo(region: Region) {
    map.current?.animateToRegion(region, reducedMotion ? 0 : 400);
  }

  function select(slug: string) {
    setSelected(slug);
    const point = points.find((p) => p.slug === slug);
    if (point && mode === 'carte') moveTo(regionAround(point, 0.2));
  }

  async function aroundMe() {
    setLocating(true);
    setLocationNote(undefined);
    try {
      // Permission facultative : sans elle, la recherche par ville reste possible
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationNote('Localisation non autorisée : cherche plutôt par ville.');
        return;
      }
      const here =
        (await Location.getLastKnownPositionAsync()) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const coords = { latitude: here.coords.latitude, longitude: here.coords.longitude };
      setPosition(coords);
      setLocationNote('Bars triés du plus proche au plus loin.');
      moveTo(regionAround(coords, 1.5));
    } catch {
      setLocationNote('Position introuvable pour le moment. Réessaie dans un instant.');
    } finally {
      setLocating(false);
    }
  }

  let content: React.ReactNode;
  if (query.isPending) {
    content = <LoadingState label="Chargement des bars" />;
  } else if (query.error) {
    content = (
      <ErrorState
        message={errorMessage(query.error, 'Impossible de charger les bars.')}
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  } else if (!venues.length) {
    content = (
      <EmptyState
        title="Aucun bar trouvé"
        description="Essaie une autre ville ou une période plus large."
      />
    );
  } else if (mode === 'carte') {
    content = (
      <View style={[styles.mapBox, { borderColor: t.border }]}>
        <VenuesMap
          ref={map}
          points={points}
          selected={selected}
          showsUserLocation={position !== null}
          onSelect={select}
          onZoomTo={moveTo}
        />
      </View>
    );
  } else {
    content = (
      <FlatList
        data={rows}
        keyExtractor={(r) => r.venue.slug}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item: { venue, distance } }) => {
          const upcoming = venue.upcoming_tournaments ?? 0;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Ouvre la fiche du bar et ses prochains tournois"
              onPress={() => select(venue.slug)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: t.surface, borderColor: pressed ? t.accent : t.border },
              ]}
            >
              <AppText variant="label">{venue.name}</AppText>
              <AppText variant="muted">
                {venue.city} ·{' '}
                {upcoming
                  ? plural(upcoming, 'tournoi à venir', 'tournois à venir')
                  : 'aucun tournoi prévu'}
                {distance !== null ? ` · ${formatDistance(distance)}` : ''}
              </AppText>
            </Pressable>
          );
        }}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.background }]}>
      <View style={styles.header}>
        <AppText variant="title">Carte des bars</AppText>
        <Field
          label="Ville"
          placeholder="Paris, Lyon, Bruxelles…"
          value={city}
          onChangeText={setCity}
          autoCorrect={false}
          returnKeyType="search"
        />
        <Choice label="Tournois prévus" options={MAP_PERIODS} value={period} onChange={setPeriod} />
        <View style={styles.toolbar}>
          <Choice label="Affichage" options={MODES} value={mode} onChange={setMode} />
          <View style={styles.aroundMe}>
            <Button label="Autour de moi" variant="outline" loading={locating} onPress={aroundMe} />
          </View>
        </View>
        {locationNote ? (
          <AppText variant="muted" accessibilityLiveRegion="polite">
            {locationNote}
          </AppText>
        ) : null}
        {query.data ? (
          <AppText variant="muted">
            {plural(venues.length, 'bar partenaire', 'bars partenaires')}
          </AppText>
        ) : null}
      </View>
      <View style={styles.body}>{content}</View>
      {current ? (
        <VenuePanel
          key={current.venue.slug}
          venue={current.venue}
          distance={current.distance}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderRadius: 999,
    justifyContent: 'center',
  },
  chipText: { fontFamily: Fonts.medium, fontSize: 15 },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  aroundMe: { minWidth: 150 },
  body: { flex: 1, padding: Spacing.md },
  mapBox: { flex: 1, borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
  list: { paddingBottom: Spacing.xl },
  separator: { height: Spacing.sm },
  row: { padding: Spacing.md, borderWidth: 1, borderRadius: Radius.lg, gap: 2 },
});
