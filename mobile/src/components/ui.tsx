/** Composants de base de l'app : texte, bouton, champ, carte, écran, états. */

import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
  type ViewProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';

// --- Texte ------------------------------------------------------------------------------------
type Variant = 'title' | 'heading' | 'body' | 'muted' | 'label' | 'error' | 'link';

export function AppText({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  const t = useTheme();
  const variants = {
    title: { fontFamily: Fonts.heading, fontSize: 30, lineHeight: 38, color: t.text },
    heading: { fontFamily: Fonts.heading, fontSize: 22, lineHeight: 28, color: t.text },
    body: { fontFamily: Fonts.body, fontSize: 16, lineHeight: 23, color: t.text },
    muted: { fontFamily: Fonts.body, fontSize: 14, lineHeight: 20, color: t.textMuted },
    label: { fontFamily: Fonts.medium, fontSize: 14, lineHeight: 20, color: t.text },
    error: { fontFamily: Fonts.medium, fontSize: 14, lineHeight: 20, color: t.danger },
    link: { fontFamily: Fonts.medium, fontSize: 16, lineHeight: 23, color: t.link },
  } as const;
  return (
    <Text
      accessibilityRole={variant === 'title' || variant === 'heading' ? 'header' : undefined}
      style={[variants[variant], style]}
      {...props}
    />
  );
}

// --- Bouton -----------------------------------------------------------------------------------
export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  /** danger : action définitive (suppression), en rubis. */
  variant?: 'primary' | 'outline' | 'danger';
  loading?: boolean;
  disabled?: boolean;
}) {
  const t = useTheme();
  const primary = variant === 'primary';
  const danger = variant === 'danger';
  const fill = primary ? t.accent : danger ? Palette.ruby : 'transparent';
  const color = primary ? t.onAccent : danger ? Palette.ivory : t.text;
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: fill,
          borderColor: variant === 'outline' ? t.border : fill,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
      )}
    </Pressable>
  );
}

// --- Pastilles de choix (un seul choix possible) ------------------------------------------------
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Nom du groupe, lu par VoiceOver. */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[
              styles.chip,
              {
                borderColor: selected ? t.accent : t.border,
                backgroundColor: selected ? t.accent : 'transparent',
              },
            ]}
          >
            <Text style={[styles.chipText, { color: selected ? t.onAccent : t.text }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// --- Champ de formulaire ---------------------------------------------------------------------
export function Field({
  label,
  error,
  style,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const t = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.textMuted}
        style={[
          styles.input,
          {
            color: t.text,
            backgroundColor: t.surface,
            borderColor: error ? t.danger : t.border,
          },
          style,
        ]}
        {...props}
      />
      {error ? <AppText variant="error">{error}</AppText> : null}
    </View>
  );
}

/**
 * Champ email : jamais de majuscule automatique ni de correction (le clavier iPhone mettait
 * « Simo@… » à l'inscription, et le compte devenait introuvable sur le site).
 */
export function EmailField(props: TextInputProps & { label?: string; error?: string }) {
  return (
    <Field
      label="Email"
      {...props}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="email-address"
      autoComplete="email"
      textContentType="emailAddress"
      inputMode="email"
    />
  );
}

/** Champ mot de passe : masqué, sans majuscule ni correction automatiques. */
export function PasswordField({
  isNew = false,
  ...props
}: TextInputProps & { label?: string; error?: string; isNew?: boolean }) {
  return (
    <Field
      label="Mot de passe"
      {...props}
      autoCapitalize="none"
      autoCorrect={false}
      secureTextEntry
      autoComplete={isNew ? 'new-password' : 'current-password'}
      textContentType={isNew ? 'newPassword' : 'password'}
    />
  );
}

// --- Mise en page -----------------------------------------------------------------------------
export function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  /** Tirer pour rafraîchir (écrans qui défilent). */
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const t = useTheme();
  const content = <View style={styles.content}>{children}</View>;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.background }}>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} />
            ) : undefined
          }
        >
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

export function Card({ style, ...props }: ViewProps) {
  const t = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }, style]}
      {...props}
    />
  );
}

// --- États : chargement, erreur, vide -------------------------------------------------------
export function LoadingState({ label = 'Chargement…' }: { label?: string }) {
  const t = useTheme();
  return (
    <View accessibilityLabel={label} accessibilityRole="progressbar" style={styles.state}>
      <ActivityIndicator color={t.accent} size="large" />
    </View>
  );
}

/** En développement seulement : adresse de l'API appelée, pour diagnostiquer d'un coup d'œil. */
export function DevApiHint({ error }: { error: unknown }) {
  if (!__DEV__ || !(error instanceof ApiError) || !error.url) return null;
  return (
    <AppText variant="muted" style={[styles.center, styles.hint]} selectable>
      {`API : ${error.url}${error.status ? ` (HTTP ${error.status})` : ''}`}
    </AppText>
  );
}

export function ErrorState({
  message,
  onRetry,
  error,
}: {
  message: string;
  onRetry?: () => void;
  error?: unknown;
}) {
  return (
    <Card style={styles.state} accessibilityRole="alert">
      <AppText variant="error" style={styles.center}>
        {message}
      </AppText>
      <DevApiHint error={error} />
      {onRetry ? <Button label="Réessayer" variant="outline" onPress={onRetry} /> : null}
    </Card>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <Card style={styles.state}>
      <AppText variant="heading" style={styles.center}>
        {title}
      </AppText>
      {description ? (
        <AppText variant="muted" style={styles.center}>
          {description}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { fontFamily: Fonts.bold, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderRadius: 999,
    justifyContent: 'center',
  },
  chipText: { fontFamily: Fonts.medium, fontSize: 15 },
  field: { gap: Spacing.xs },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: Fonts.body,
    fontSize: 16,
  },
  scroll: { flexGrow: 1 },
  content: { flex: 1, padding: Spacing.md, gap: Spacing.md },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  state: { alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  center: { textAlign: 'center' },
  hint: { fontSize: 12 },
});
