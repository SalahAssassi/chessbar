import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type CourseSummary, groupByLevel } from '@/lib/academy';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { plural, priceLabel } from '@/lib/format';
import { appear } from '@/lib/motion';

function CourseRow({ course }: { course: CourseSummary }) {
  const t = useTheme();
  const price = priceLabel(course.price_cents);
  return (
    <Animated.View entering={appear}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${course.title}, ${price}, ${plural(course.lessons_count, 'leçon')}, par ${course.coach_name}`}
        onPress={() => router.push({ pathname: '/academie/[slug]', params: { slug: course.slug } })}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: t.surface, borderColor: pressed ? t.accent : t.border },
        ]}
      >
        <View style={styles.titleRow}>
          <AppText style={styles.title}>{course.title}</AppText>
          <AppText variant="label" style={{ color: t.accent }}>
            {price}
          </AppText>
        </View>
        {course.summary ? <AppText variant="muted">{course.summary}</AppText> : null}
        <AppText variant="muted">
          {plural(course.lessons_count, 'leçon')} · par {course.coach_name}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

/** Catalogue de l'académie, par sections d'apprentissage (débutant → avancé). */
export default function AcademyScreen() {
  const t = useTheme();
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api<Paginated<CourseSummary>>('academy/courses?page_size=100', { auth: false }),
  });
  const sections = useMemo(() => groupByLevel(courses.data?.results ?? []), [courses.data]);

  return (
    <Screen scroll={false}>
      <SectionList
        sections={sections}
        keyExtractor={(c) => c.slug}
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText variant="title">Académie</AppText>
            <AppText variant="muted">
              Des cours vidéo, des supports PDF et des positions à rejouer, par nos formateurs.
            </AppText>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.section, { backgroundColor: t.background }]}>
            <AppText variant="heading">{section.title}</AppText>
            <AppText variant="muted">{section.intro}</AppText>
          </View>
        )}
        renderItem={({ item }) => <CourseRow course={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          courses.isPending ? (
            <LoadingState label="Chargement des cours" />
          ) : courses.error ? (
            <ErrorState
              message={errorMessage(courses.error, 'Impossible de charger les cours.')}
              error={courses.error}
              onRetry={() => courses.refetch()}
            />
          ) : (
            <EmptyState
              title="Aucun cours pour le moment"
              description="Les formateurs préparent les premiers cours : reviens bientôt !"
            />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={courses.isRefetching}
            onRefresh={() => void courses.refetch()}
            tintColor={t.accent}
          />
        }
        stickySectionHeadersEnabled
        contentContainerStyle={styles.list}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  section: { gap: 2, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  card: { padding: Spacing.md, borderWidth: 1, borderRadius: Radius.lg, gap: Spacing.xs },
  titleRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  title: { flex: 1, fontFamily: Fonts.heading, fontSize: 19, lineHeight: 25 },
  separator: { height: Spacing.sm },
  list: { paddingBottom: Spacing.xl },
});
