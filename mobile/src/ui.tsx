import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import NetInfo from '@react-native-community/netinfo';
import dayjs from 'dayjs';
import { ComponentProps, ReactElement, ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TextInputProps, View,
} from 'react-native';
import { errorMessage } from './api';
import { date, label as words } from './format';
import { colors, radius, Tone, tone } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = Ionicons;

export function Screen({ children, refreshing, onRefresh }:
  { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <OfflineBanner />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary}
            colors={[colors.primary]} />
        ) : undefined}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => NetInfo.addEventListener((state) => setOffline(state.isConnected === false)), []);
  if (!offline) return null;
  return (
    <View style={s.offline} accessibilityRole="alert">
      <Icon name="cloud-offline-outline" size={16} color="#fff" />
      <Text style={s.offlineText}>You are offline. What you see may be out of date.</Text>
    </View>
  );
}

export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (!onPress) return <View style={s.card}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.card, pressed && s.pressed]}>
      {children}
    </Pressable>
  );
}

export const Title = ({ children }: { children: ReactNode }) => <Text style={s.title}>{children}</Text>;
export const Heading = ({ children }: { children: ReactNode }) => <Text style={s.heading}>{children}</Text>;
export const Body = ({ children, strong }: { children: ReactNode; strong?: boolean }) =>
  <Text style={[s.body, strong && s.strong]}>{children}</Text>;
export const Muted = ({ children }: { children: ReactNode }) => <Text style={s.muted}>{children}</Text>;

export function Note({ kind = 'info', children }: { kind?: Tone; children: ReactNode }) {
  return (
    <View style={[s.note, { backgroundColor: tone[kind].bg }]} accessibilityRole="alert">
      <Text style={{ color: tone[kind].fg }}>{children}</Text>
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled }: {
  title: string; onPress: () => void; variant?: 'primary' | 'outline' | 'danger' | 'link';
  icon?: IconName; loading?: boolean; disabled?: boolean;
}) {
  const off = disabled || loading;
  const fg = variant === 'primary' || variant === 'danger' ? '#fff' : colors.primaryDeep;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={onPress} disabled={off}
      style={({ pressed }) => [s.button, s[variant], off && s.disabled, pressed && s.pressed]}>
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon && <Icon name={icon} size={18} color={fg} />}
          <Text style={[s.buttonText, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, error, help, secureTextEntry, ...input }:
  TextInputProps & { label: string; error?: string | null; help?: string }) {
  // Password fields get an eye button to show what was typed.
  const [reveal, setReveal] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View>
        <TextInput accessibilityLabel={label} placeholderTextColor="#A0A8B8" {...input}
          secureTextEntry={secureTextEntry && !reveal}
          style={[s.input, input.multiline && s.multiline, secureTextEntry && s.inputWithEye,
            !!error && s.inputError]} />
        {secureTextEntry && (
          <Pressable accessibilityRole="button" accessibilityLabel={reveal ? 'Hide password' : 'Show password'}
            onPress={() => setReveal(!reveal)} style={s.eye}>
            <Icon name={reveal ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
          </Pressable>
        )}
      </View>
      {!!error && <Text style={s.error}>{error}</Text>}
      {!!help && <Text style={s.muted}>{help}</Text>}
    </View>
  );
}

/** A small set of choices shown as tappable chips. */
export function Choice<T extends string | number>({ label, options, value, onChange }: {
  label?: string; options: readonly { value: T; label: string }[]; value: T | '' | null; onChange: (v: T) => void;
}) {
  return (
    <View style={s.field}>
      {!!label && <Text style={s.label}>{label}</Text>}
      <View style={s.chips}>
        {options.map((o) => (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: value === o.value }}
            onPress={() => onChange(o.value)} style={[s.chip, value === o.value && s.chipOn]}>
            <Text style={value === o.value ? s.chipTextOn : s.chipText}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function DateField({ label, value, onChange, minimum, error }: {
  label: string; value: string; onChange: (v: string) => void; minimum?: string; error?: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}
        style={[s.input, s.dateInput, !!error && s.inputError]}>
        <Text style={value ? s.body : s.muted}>{value ? date(value) : 'Choose a date'}</Text>
        <Icon name="calendar-outline" size={18} color={colors.muted} />
      </Pressable>
      {!!error && <Text style={s.error}>{error}</Text>}
      {open && (
        <DateTimePicker mode="date" value={dayjs(value || minimum || undefined).toDate()}
          minimumDate={minimum ? dayjs(minimum).toDate() : undefined}
          onChange={(event: any, picked?: Date) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (picked && event.type !== 'dismissed') onChange(dayjs(picked).format('YYYY-MM-DD'));
          }} />
      )}
      {open && Platform.OS === 'ios' && <Button variant="link" title="Done" onPress={() => setOpen(false)} />}
    </View>
  );
}

type StatusMap = Record<string, { label: string; cls: string } | undefined>;

export function Badge({ value, map }: { value?: string | null; map?: StatusMap }) {
  if (!value) return null;
  const meta = map?.[value];
  const kind = (meta && meta.cls in tone ? meta.cls
    : /APPROVED|ACTIVE|SUBMITTED|CONVERTED/.test(value) ? 'success'
      : /PENDING|REQUESTED|NOTICE/.test(value) ? 'warning'
        : /REJECTED/.test(value) ? 'danger' : 'secondary') as Tone;
  return (
    <View style={[s.badge, { backgroundColor: tone[kind].bg }]}>
      <Text style={[s.badgeText, { color: tone[kind].fg }]}>{meta?.label || words(value)}</Text>
    </View>
  );
}

export function Detail({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <View style={s.detail}>
      <Text style={s.muted}>{label}</Text>
      <Text style={s.detailValue}>{value || '—'}</Text>
    </View>
  );
}

export function Item({ icon, title, subtitle, right, onPress }: {
  icon?: IconName; title: string; subtitle?: ReactNode; right?: ReactNode; onPress?: () => void;
}) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} onPress={onPress} disabled={!onPress}
      style={({ pressed }) => [s.item, pressed && s.pressed]}>
      {icon && <View style={s.itemIcon}><Icon name={icon} size={20} color={colors.primaryDeep} /></View>}
      <View style={s.itemMain}>
        <Text style={[s.body, s.strong]}>{title}</Text>
        {typeof subtitle === 'string' ? <Text style={s.muted}>{subtitle}</Text> : subtitle}
      </View>
      {right}
      {onPress && !right && <Icon name="chevron-forward" size={18} color={colors.muted} />}
    </Pressable>
  );
}

export const Loading = () => (
  <View style={s.state}><ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Loading" /></View>
);

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={s.state}>
      <Icon name="alert-circle-outline" size={36} color={colors.danger} />
      <Text style={[s.body, s.center]}>{errorMessage(error)}</Text>
      {onRetry && <Button variant="outline" title="Try again" icon="refresh" onPress={onRetry} />}
    </View>
  );
}

export function Empty({ icon = 'file-tray-outline', title, message }:
  { icon?: IconName; title: string; message?: string }) {
  return (
    <View style={s.state}>
      <Icon name={icon} size={36} color={colors.muted} />
      <Text style={[s.body, s.strong]}>{title}</Text>
      {!!message && <Text style={[s.muted, s.center]}>{message}</Text>}
    </View>
  );
}

/** Loading, error or content. Data already on screen stays there if a later reload fails. */
export function Async<T>({ state, children }: {
  state: { data: T | undefined; error: unknown; loading: boolean; reload: () => void };
  children: (data: T) => ReactNode;
}) {
  if (state.data !== undefined) {
    return (
      <>
        {!!state.error && <Note kind="warning">{errorMessage(state.error)}</Note>}
        {children(state.data)}
      </>
    );
  }
  if (state.loading) return <Loading />;
  return <ErrorState error={state.error} onRetry={state.reload} />;
}

export function PagedList<T extends { id: number }>({ list, render, empty, header }: {
  list: {
    items: T[]; error: unknown; loading: boolean; refreshing: boolean; loadingMore: boolean;
    reload: () => void; more: () => void;
  };
  render: (item: T) => ReactElement;
  empty: ReactElement;
  header?: ReactElement;
}) {
  return (
    <View style={s.screen}>
      <OfflineBanner />
      <FlatList data={list.items} keyExtractor={(item) => String(item.id)} renderItem={({ item }) => render(item)}
        contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" ListHeaderComponent={header}
        ListEmptyComponent={list.loading ? <Loading />
          : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : empty}
        ListFooterComponent={list.loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
        onEndReached={list.more} onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.reload}
          colors={[colors.primary]} tintColor={colors.primary} />} />
    </View>
  );
}

export function confirm(title: string, message: string, action: string, onYes: () => void, destructive = false) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onYes },
  ]);
}

export const notify = (title: string, message?: string) => Alert.alert(title, message);
export const failed = (error: unknown) => Alert.alert('That did not work', errorMessage(error));

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  offline: { flexDirection: 'row', gap: 8, backgroundColor: colors.text, padding: 8, justifyContent: 'center' },
  offlineText: { color: '#fff', fontSize: 13 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.border },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  heading: { fontSize: 16, fontWeight: '700', color: colors.text },
  inputWithEye: { paddingRight: 52 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  body: { fontSize: 15, color: colors.text },
  strong: { fontWeight: '600' },
  muted: { fontSize: 13, color: colors.muted },
  center: { textAlign: 'center' },
  note: { borderRadius: radius.md, padding: 12 },
  button: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, minHeight: 48, paddingHorizontal: 16 },
  primary: { backgroundColor: colors.primary },
  danger: { backgroundColor: colors.danger },
  outline: { borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.card },
  link: { minHeight: 36 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  field: { gap: 4 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, minHeight: 48, fontSize: 15, color: colors.text },
  dateInput: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  multiline: { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text },
  chipTextOn: { color: '#fff', fontWeight: '600' },
  badge: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  detail: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 4 },
  detailValue: { flex: 1, textAlign: 'right', color: colors.text, fontSize: 14, fontWeight: '500' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 12 },
  itemIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  itemMain: { flex: 1, gap: 2 },
  state: { alignItems: 'center', gap: 10, paddingVertical: 40, paddingHorizontal: 16 },
});
