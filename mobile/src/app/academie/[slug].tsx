import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type CourseDetail, LEVEL_LABELS, lessonIsOpen } from '@/lib/academy';
import { api, errorMessage } from '@/lib/api';
import { useAuth, useMe } from '@/lib/auth';
import { openCheckout } from '@/lib/checkout';
import { SITE_URL } from '@/lib/config';
import { priceLabel } from '@/lib/format';

/** Après le paiement, l'accès est redemandé quelques instants (confirmation par webhook). */
const WAIT_MS = 120_000;

/** Case à cocher accessible (rôle « checkbox », zone tactile ≥ 44 px). */
function Checkbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={styles.checkRow}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: checked ? t.accent : t.border,
            backgroundColor: checked ? t.accent : 'transparent',
          },
        ]}
      >
        {checked ? <Text style={[styles.tick, { color: t.onAccent }]}>✓</Text> : null}
      </View>
      <View style={styles.checkText}>{children}</View>
    </Pressable>
  );
}

/** Fiche d'un cours : programme, accès, achat (Stripe) ou inscription gratuite. */
export default function CourseScreen() {
  const t = useTheme();
  const client = useQueryClient();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { status } = useAuth();
  const { data: me } = useMe();
  const [paidAt, setPaidAt] = useState<number | null>(null);
  // Contenu numérique : accès immédiat et renonciation au droit de rétractation (obligatoire)
  const [waiver, setWaiver] = useState(false);

  const course = useQuery({
    queryKey: ['course', slug, me?.id ?? null],
    queryFn: () => api<CourseDetail>(`academy/courses/${slug}`, { auth: status === 'signedIn' }),
    refetchInterval: (q) =>
      paidAt !== null && Date.now() - paidAt < WAIT_MS && q.state.data && !q.state.data.has_access
        ? 2_500
        : false,
  });

  const buy = useMutation({
    mutationFn: async (free: boolean) => {
      if (free) {
        await api(`academy/courses/${slug}/enroll`, { method: 'POST' });
        return;
      }
      await openCheckout(`academy/courses/${slug}/checkout`, { waive_withdrawal: waiver });
    },
    onSuccess: (_, free) => {
      if (free) Alert.alert('Bienvenue dans ce cours !');
      else setPaidAt(Date.now());
      client.invalidateQueries({ queryKey: ['course', slug] });
    },
    onError: (e) => Alert.alert('Action impossible', errorMessage(e)),
  });

  if (course.isPending) {
    return (
      <Screen>
        <LoadingState label="Chargement du cours" />
      </Screen>
    );
  }
  if (course.error) {
    return (
      <Screen>
        <ErrorState
          message={errorMessage(course.error)}
          error={course.error}
          onRetry={() => course.refetch()}
        />
      </Screen>
    );
  }
  const c = course.data;
  const waiting = paidAt !== null && !c.has_access;

  return (
    <Screen onRefresh={() => void course.refetch()} refreshing={course.isRefetching}>
      <Stack.Screen options={{ title: c.title }} />
      <AppText variant="label" style={{ color: t.accent }}>
        {LEVEL_LABELS[c.level]}
      </AppText>
      <AppText variant="title">{c.title}</AppText>
      <AppText variant="muted">Par {c.coach_name}</AppText>
      {c.description || c.summary ? <AppText>{c.description || c.summary}</AppText> : null}

      <Card>
        <AppText variant="heading">{priceLabel(c.price_cents)}</AppText>
        {c.has_access ? (
          <AppText variant="label" style={{ color: t.success }}>
            ✓ Tu as accès à ce cours.
          </AppText>
        ) : waiting ? (
          <AppText variant="label" accessibilityLiveRegion="polite">
            Paiement reçu ? Ton accès s&apos;ouvre dans quelques secondes…
          </AppText>
        ) : status !== 'signedIn' ? (
          <Button
            label="Me connecter pour accéder au cours"
            onPress={() => router.push('/connexion')}
          />
        ) : (
          <>
            {c.price_cents ? (
              <Checkbox checked={waiver} onChange={setWaiver}>
                <AppText>
                  Je demande l&apos;accès immédiat au cours et je renonce à mon droit de
                  rétractation de 14 jours (
                  <Text
                    style={{ color: t.link, textDecorationLine: 'underline' }}
                    accessibilityRole="link"
                    onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/cgu`)}
                  >
                    CGV, article 9
                  </Text>
                  ).
                </AppText>
              </Checkbox>
            ) : null}
            <Button
              label={c.price_cents ? 'Acheter le cours' : 'Suivre ce cours gratuitement'}
              loading={buy.isPending}
              disabled={c.price_cents > 0 && !waiver}
              onPress={() => buy.mutate(c.price_cents === 0)}
            />
            {c.price_cents ? (
              <AppText variant="muted">Paiement sécurisé par Stripe, dans le navigateur.</AppText>
            ) : null}
          </>
        )}
        <AppText variant="muted">
          Accès illimité aux vidéos, supports PDF et positions commentées.
          {c.venue ? ` Cours proposé avec ${c.venue.name} (${c.venue.city}).` : ''}
        </AppText>
      </Card>

      <AppText variant="heading">Programme</AppText>
      {c.sections.map((section) => (
        <Card key={section.id} style={styles.table}>
          <AppText variant="label" style={styles.sectionTitle}>
            {section.title}
          </AppText>
          {section.lessons.map((lesson) => {
            const open = lessonIsOpen(c, lesson);
            const extras = [
              lesson.has_video ? 'vidéo' : null,
              lesson.has_pdf ? 'PDF' : null,
              lesson.positions_count ? `${lesson.positions_count} positions` : null,
            ].filter(Boolean);
            return (
              <Pressable
                key={lesson.id}
                accessibilityRole={open ? 'link' : 'text'}
                accessibilityLabel={`${lesson.title}${open ? '' : ', verrouillée'}${lesson.is_preview && !c.has_access ? ', aperçu gratuit' : ''}`}
                disabled={!open}
                onPress={() =>
                  router.push({
                    pathname: '/academie/lecon/[id]',
                    params: { id: String(lesson.id) },
                  })
                }
                style={({ pressed }) => [
                  styles.lesson,
                  { borderColor: t.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.icon, { color: open ? t.accent : t.textMuted }]}>
                  {open ? '▶' : '🔒'}
                </Text>
                <View style={styles.grow}>
                  <AppText style={{ color: open ? t.text : t.textMuted }}>{lesson.title}</AppText>
                  {extras.length || (lesson.is_preview && !c.has_access) ? (
                    <AppText variant="muted">
                      {[lesson.is_preview && !c.has_access ? 'Aperçu' : null, ...extras]
                        .filter(Boolean)
                        .join(' · ')}
                    </AppText>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  checkRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start', minHeight: 44 },
  box: {
    width: 26,
    height: 26,
    marginTop: 2,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: { fontFamily: Fonts.bold, fontSize: 16 },
  checkText: { flex: 1 },
  table: { padding: 0, gap: 0, overflow: 'hidden' },
  sectionTitle: { padding: Spacing.md },
  lesson: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 22, textAlign: 'center', fontSize: 14, borderRadius: Radius.md },
  grow: { flex: 1 },
});
