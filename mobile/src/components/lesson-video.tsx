import * as WebBrowser from 'expo-web-browser';
import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui';
import { Radius } from '@/constants/theme';
import { hlsFromIframe } from '@/lib/academy';

function NativePlayer({ source, title }: { source: string; title: string }) {
  // Pas de lecture automatique : l'élève lance la vidéo quand il est prêt
  const player = useVideoPlayer(source);
  return (
    <View style={styles.frame} accessibilityLabel={`Vidéo : ${title}`}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{ enable: true }}
        allowsPictureInPicture
      />
    </View>
  );
}

/**
 * Vidéo de la leçon : lecteur natif (flux HLS signé de Cloudflare Stream) ; à défaut,
 * le lecteur du site s'ouvre dans le navigateur. Le lien signé est temporaire.
 */
export function LessonVideo({ url, title }: { url: string; title: string }) {
  const hls = hlsFromIframe(url);
  if (hls) return <NativePlayer key={hls} source={hls} title={title} />;
  return (
    <Button
      label="Regarder la vidéo"
      variant="outline"
      onPress={() => WebBrowser.openBrowserAsync(url)}
    />
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
});
