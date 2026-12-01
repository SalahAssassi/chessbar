import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { NotOrganizer } from '@/components/organizer';
import {
  AppText,
  Button,
  Card,
  Chips,
  ErrorState,
  Field,
  LoadingState,
  Screen,
} from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/auth';
import {
  buildTournament,
  canOrganize,
  EMPTY_DRAFT,
  filterVenues,
  type DraftErrors,
  type TournamentDraft,
} from '@/lib/organizer';
import type { Tournament, VenuePin } from '@/lib/types';

const FORMATS = [
  { value: 'auto', label: 'Automatique' },
  { value: 'round_robin', label: 'Toutes rondes' },
  { value: 'swiss', label: 'Suisse' },
] as const;

function VenuePicker({
  value,
  onChange,
  error,
}: {
  value: number | null;
  onChange: (id: number) => void;
  error?: string;
}) {
  const t = useTheme();
  const [search, setSearch] = useState('');
  const venues = useQuery({
    queryKey: ['venue-map'],
    queryFn: () => api<VenuePin[]>('venues/map', { auth: false }),
  });
  const selected = venues.data?.find((v) => v.id === value);

  if (venues.isPending) return <LoadingState label="Chargement des bars" />;
  if (venues.error) {
    return (
      <ErrorState
        message={errorMessage(venues.error, 'Impossible de charger les bars.')}
        error={venues.error}
        onRetry={() => venues.refetch()}
      />
    );
  }
  return (
    <View style={styles.stack}>
      <AppText variant="label">Bar</AppText>
      {selected ? (
        <AppText style={{ color: t.accent }}>
          Choisi : {selected.name} — {selected.city}
        </AppText>
      ) : null}
      <Field
        label="Rechercher un bar"
        placeholder="Nom ou ville"
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        error={error}
      />
      <View accessibilityRole="radiogroup" accessibilityLabel="Bar" style={styles.stack}>
        {filterVenues(venues.data, search).map((v) => {
          const active = v.id === value;
          return (
            <Pressable
              key={v.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(v.id)}
              style={[
                styles.venue,
                {
                  borderColor: active ? t.accent : t.border,
                  backgroundColor: active ? `${t.accent}22` : t.surface,
                },
              ]}
            >
              <AppText variant="label">{v.name}</AppText>
              <AppText variant="muted">{v.city}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Création d'un tournoi (brouillon) ; publication après l'accord du bar. */
export default function NewTournamentScreen() {
  const client = useQueryClient();
  const me = useMe();
  const [draft, setDraft] = useState<TournamentDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const set =
    <K extends keyof TournamentDraft>(key: K) =>
    (value: TournamentDraft[K]) =>
      setDraft((d) => ({ ...d, [key]: value }));

  const create = useMutation({
    mutationFn: (json: Record<string, unknown>) =>
      api<Tournament>('tournaments', { method: 'POST', json }),
    onSuccess: (created) => {
      client.invalidateQueries({ queryKey: ['organized'] });
      router.replace({ pathname: '/organisation/[slug]', params: { slug: created.slug } });
    },
  });
  const err = create.error instanceof ApiError ? create.error : undefined;

  if (me.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (!canOrganize(me.data?.role)) return <NotOrganizer />;

  function submit() {
    const result = buildTournament(draft);
    setErrors(result.errors);
    if (result.json) create.mutate(result.json);
  }

  return (
    <Screen>
      <Card>
        <Field
          label="Titre"
          placeholder="Blitz du mardi"
          value={draft.title}
          onChangeText={set('title')}
          error={errors.title ?? err?.field('title')}
        />
        <VenuePicker
          value={draft.venueId}
          onChange={set('venueId')}
          error={errors.venueId ?? err?.field('venue_id')}
        />
      </Card>
      <Card>
        <AppText variant="label">Début (heure de Paris)</AppText>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Field
              label="Date"
              placeholder="JJ/MM/AAAA"
              value={draft.date}
              onChangeText={set('date')}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={styles.grow}>
            <Field
              label="Heure"
              placeholder="19:30"
              value={draft.time}
              onChangeText={set('time')}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>
        {(errors.date ?? err?.field('starts_at')) ? (
          <AppText variant="error">{errors.date ?? err?.field('starts_at')}</AppText>
        ) : null}
      </Card>
      <Card>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Field
              label="Places"
              value={draft.maxPlayers}
              onChangeText={set('maxPlayers')}
              keyboardType="number-pad"
              error={errors.maxPlayers ?? err?.field('max_players')}
            />
          </View>
          <View style={styles.grow}>
            <Field
              label="Prix du ticket (€)"
              value={draft.price}
              onChangeText={set('price')}
              keyboardType="decimal-pad"
              error={errors.price ?? err?.field('ticket_price_cents')}
            />
          </View>
        </View>
        <AppText variant="muted">0 € = tournoi gratuit.</AppText>
        <Field
          label="Cadence (minutes + incrément)"
          value={draft.timeControl}
          onChangeText={set('timeControl')}
          autoCapitalize="none"
          error={err?.field('time_control')}
        />
        <AppText variant="label">Format</AppText>
        <Chips label="Format" options={FORMATS} value={draft.format} onChange={set('format')} />
        {draft.format === 'swiss' ? (
          <Field
            label="Nombre de rondes"
            value={draft.swissRounds}
            onChangeText={set('swissRounds')}
            keyboardType="number-pad"
            error={errors.swissRounds ?? err?.field('swiss_rounds')}
          />
        ) : (
          <AppText variant="muted">
            {draft.format === 'auto'
              ? 'Toutes rondes jusqu’à 8 joueurs, système suisse au-delà.'
              : 'Chaque joueur rencontre tous les autres.'}
          </AppText>
        )}
        <Field
          label="Description (facultatif)"
          value={draft.description}
          onChangeText={set('description')}
          multiline
          style={styles.textarea}
        />
      </Card>
      {err && !Object.keys(err.errors).length ? (
        <AppText variant="error" accessibilityLiveRegion="polite">
          {err.message}
        </AppText>
      ) : err?.field('status') ? (
        <AppText variant="error">{err.field('status')}</AppText>
      ) : null}
      <AppText variant="muted">
        Le tournoi est créé en brouillon. Tu pourras le publier dès que le bar aura donné son
        accord.
      </AppText>
      <Button label="Créer le tournoi" loading={create.isPending} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  grow: { flex: 1 },
  venue: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, minHeight: 48 },
  textarea: { minHeight: 96, paddingTop: Spacing.sm, textAlignVertical: 'top' },
});
