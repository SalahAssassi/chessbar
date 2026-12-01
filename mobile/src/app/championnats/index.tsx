import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';

import { AppText, Button, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { formatDateTime, plural } from '@/lib/format';
import { finalTitle, groupBySeason } from '@/lib/rankings';
import type { SeasonFinal } from '@/lib/types';

function FinalCard({ final }: { final: SeasonFinal }) {
  const t = useTheme();
  const title = finalTitle(final);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}, ${formatDateTime(final.tournament.starts_at)}, ${final.tournament.venue_name}`}
      onPress={() =>
        router.push({ pathname: '/championnats/[id]', params: { id: String(final.id) } })
      }
      style={({ pressed }) => [
        styles.card,
        { borderColor: t.border, backgroundColor: t.surface, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <AppText variant="label" style={{ color: t.accent }}>
        {final.kind_label}
      </AppText>
      <AppText variant="heading">{title}</AppText>
      <AppText variant="muted">{formatDateTime(final.tournament.starts_at)}</AppText>
      <AppText variant="muted">
        {final.tournament.venue_name}, {final.tournament.venue_city}
      </AppText>
      <AppText variant="muted">{plural(final.qualifiers_count, 'qualifié')}</AppText>
      {final.winner ? <AppText variant="label">Vainqueur : {final.winner.name}</AppText> : null}
    </Pressable>
  );
}

/** Phases finales : championnats de ville (top 12) et Tournoi des Légendes, par saison. */
export default function FinalsScreen() {
  const t = useTheme();
  const finals = useQuery({
    queryKey: ['finals'],
    queryFn: () => api<Paginated<SeasonFinal>>('championships/finals', { auth: false }),
  });

  const intro = (
    <AppText variant="muted" style={styles.intro}>
      À la fin de chaque saison, les 12 meilleurs Elo de chaque ville disputent leur championnat.
      Les champions de bar s&apos;affrontent dans le Tournoi des Légendes : le vainqueur devient
      Joueur légendaire et joue gratuitement les Légendes suivantes.
    </AppText>
  );

  return (
    <Screen scroll={false}>
      <SectionList
        sections={groupBySeason(finals.data?.results ?? [])}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={intro}
        renderSectionHeader={({ section }) => (
          <AppText variant="heading" style={[styles.season, { backgroundColor: t.background }]}>
            {section.title}
          </AppText>
        )}
        renderItem={({ item }) => <FinalCard final={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          finals.isPending ? (
            <LoadingState label="Chargement des phases finales" />
          ) : finals.error ? (
            <ErrorState
              message={errorMessage(finals.error, 'Impossible de charger les phases finales.')}
              error={finals.error}
              onRetry={() => finals.refetch()}
            />
          ) : (
            <View style={styles.empty}>
              <EmptyState
                title="Aucune phase finale pour l'instant"
                description="Les championnats sont annoncés à la fin de chaque saison. Joue des tournois pour grimper au classement de ta ville !"
              />
              <Button
                label="Voir les classements"
                variant="outline"
                onPress={() => router.push('/classements')}
              />
            </View>
          )
        }
        onRefresh={() => void finals.refetch()}
        refreshing={finals.isRefetching}
        contentContainerStyle={styles.list}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { paddingBottom: Spacing.sm },
  season: { paddingTop: Spacing.md, paddingBottom: Spacing.sm, borderRadius: Radius.md },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  separator: { height: Spacing.sm },
  empty: { gap: Spacing.md },
  list: { paddingBottom: Spacing.xl },
});
