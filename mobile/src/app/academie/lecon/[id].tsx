import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { LessonVideo } from '@/components/lesson-video';
import { PositionBoard } from '@/components/position-board';
import { AppText, Button, ErrorState, LoadingState, Screen } from '@/components/ui';
import type { LessonContent } from '@/lib/academy';
import { api, ApiError, errorMessage } from '@/lib/api';

/**
 * Leçon : vidéo, objectifs, positions à rejouer, commentaires et PDF.
 * Les liens vidéo et PDF sont signés et temporaires : pas de rechargement automatique
 * (il couperait la vidéo) ; tirer pour rafraîchir redemande des liens neufs.
 */
export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lesson = useQuery({
    queryKey: ['lesson', id],
    queryFn: () => api<LessonContent>(`academy/lessons/${Number(id)}`),
    refetchOnWindowFocus: false,
  });

  if (lesson.isPending) {
    return (
      <Screen>
        <LoadingState label="Chargement de la leçon" />
      </Screen>
    );
  }
  if (lesson.error) {
    const locked = lesson.error instanceof ApiError && [401, 403].includes(lesson.error.status);
    return (
      <Screen>
        {locked ? (
          <>
            <AppText>{lesson.error.message}</AppText>
            <Button label="Voir le cours" onPress={() => router.back()} />
          </>
        ) : (
          <ErrorState
            message={errorMessage(lesson.error)}
            error={lesson.error}
            onRetry={() => lesson.refetch()}
          />
        )}
      </Screen>
    );
  }
  const l = lesson.data;

  return (
    <Screen onRefresh={() => void lesson.refetch()} refreshing={lesson.isRefetching}>
      <Stack.Screen options={{ title: l.title }} />
      <AppText variant="title">{l.title}</AppText>
      {l.video_url ? <LessonVideo url={l.video_url} title={l.title} /> : null}
      {l.objectives ? (
        <>
          <AppText variant="heading">Objectifs</AppText>
          <AppText>{l.objectives}</AppText>
        </>
      ) : null}
      {l.fen_positions.length ? (
        <>
          <AppText variant="heading">Positions à rejouer</AppText>
          <PositionBoard positions={l.fen_positions} />
        </>
      ) : null}
      {l.comments ? (
        <>
          <AppText variant="heading">Commentaires</AppText>
          <AppText>{l.comments}</AppText>
        </>
      ) : null}
      {l.pdf_url ? (
        <Button
          label="Ouvrir le support PDF"
          variant="outline"
          onPress={() => WebBrowser.openBrowserAsync(l.pdf_url!)}
        />
      ) : null}
    </Screen>
  );
}
