import React, { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from './Sheet';
import { Badge, ListRow, Txt } from './ui';
import { colors, radius, spacing, type Tone } from '../theme';
import { formatPeriod, humanize, shiftPeriod, currentPeriod } from '../lib/format';

export function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void, destructive = false) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

export function ErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Ionicons name="alert-circle" size={18} color={colors.danger} />
      <Txt variant="body" style={{ color: colors.danger, flex: 1 }}>
        {message}
      </Txt>
    </View>
  );
}

export function PeriodPicker({ value, onChange }: { value: string; onChange: (period: string) => void }) {
  const isCurrent = value >= currentPeriod();
  return (
    <View style={styles.period}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={10} onPress={() => onChange(shiftPeriod(value, -1))}>
        <Ionicons name="chevron-back" size={22} color={colors.brand600} />
      </Pressable>
      <Txt variant="heading">{formatPeriod(value)}</Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next month"
        hitSlop={10}
        disabled={isCurrent}
        onPress={() => onChange(shiftPeriod(value, 1))}
        style={isCurrent && { opacity: 0.3 }}
      >
        <Ionicons name="chevron-forward" size={22} color={colors.brand600} />
      </Pressable>
    </View>
  );
}

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select',
}: {
  label: string;
  value: T | null | undefined;
  options: { value: T; label: string; subtitle?: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label">{label}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={styles.select}>
        <Txt variant="body" style={{ flex: 1, color: selected ? colors.text : colors.textFaint }}>
          {selected?.label ?? placeholder}
        </Txt>
        <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.length === 0 ? <Txt variant="muted">No options available.</Txt> : null}
        {options.map((option) => (
          <View key={String(option.value)} style={option.disabled && { opacity: 0.4 }}>
            <ListRow
              title={option.label}
              subtitle={option.subtitle}
              right={option.value === value ? <Ionicons name="checkmark-circle" size={22} color={colors.brand600} /> : undefined}
              onPress={
                option.disabled
                  ? undefined
                  : () => {
                      onChange(option.value);
                      setOpen(false);
                    }
              }
            />
          </View>
        ))}
      </Sheet>
    </View>
  );
}

export function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ flex: 1 }}>
        <Txt variant="body" style={{ fontWeight: '600' }}>
          {label}
        </Txt>
        {hint ? <Txt variant="caption">{hint}</Txt> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.brand500, false: colors.border }}
      />
    </View>
  );
}

export function CopyBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.copyBox}>
      <View style={{ flex: 1 }}>
        <Txt variant="caption">{label}</Txt>
        <Txt variant="heading" selectable style={{ fontSize: 18, letterSpacing: 0.5 }}>
          {value}
        </Txt>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Copy ${label}`}
        onPress={async () => {
          await Clipboard.setStringAsync(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        hitSlop={8}
      >
        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={22} color={colors.brand600} />
      </Pressable>
    </View>
  );
}

const paymentTones: Record<string, Tone> = { paid: 'success', pending: 'warning', rejected: 'danger' };
export const PaymentStatusBadge = ({ status }: { status: string | null }) => (
  <Badge label={status ?? 'paid'} tone={paymentTones[status ?? 'paid'] ?? 'neutral'} />
);

const workTones: Record<string, Tone> = {
  pending: 'warning',
  in_progress: 'info',
  resolved: 'success',
  approved: 'success',
  completed: 'success',
  rejected: 'danger',
};
export const WorkStatusBadge = ({ status }: { status: string }) => <Badge label={humanize(status)} tone={workTones[status] ?? 'neutral'} />;

const priorityTones: Record<string, Tone> = { low: 'neutral', normal: 'neutral', medium: 'info', high: 'warning', urgent: 'danger' };
export const PriorityBadge = ({ priority }: { priority: string }) => <Badge label={priority} tone={priorityTones[priority] ?? 'neutral'} />;

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    backgroundColor: colors.dangerBg,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  period: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sm },
  copyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.brand50,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  select: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
});
