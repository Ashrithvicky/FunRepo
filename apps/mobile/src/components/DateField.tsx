import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Field, Txt } from './ui';
import { formatDate, isIsoDate, toIsoDate } from '../lib/format';
import { colors, radius, spacing } from '../theme';

export { toIsoDate };
export const fromIsoDate = (value: string) => (isIsoDate(value) ? new Date(`${value}T12:00:00`) : new Date());

/** Native date picker on Android and iOS; plain text entry on web previews. */
export function DateField({ label, value, onChange, error, optional }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  optional?: boolean;
}) {
  if (Platform.OS === 'web') {
    return <Field label={label} value={value} onChangeText={onChange} placeholder="YYYY-MM-DD" autoCapitalize="none" error={error} />;
  }

  const current = fromIsoDate(value);
  const openAndroid = () =>
    DateTimePickerAndroid.open({
      value: current,
      mode: 'date',
      onValueChange: (_event, date) => onChange(toIsoDate(date)),
    });

  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label">{label}{optional ? ' (optional)' : ''}</Txt>
      {Platform.OS === 'android' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value ? formatDate(value) : 'not set'}. Change`}
          onPress={openAndroid}
          style={[styles.input, error ? { borderColor: colors.danger } : null]}
        >
          <Text style={styles.value}>{value ? formatDate(value) : 'Select a date'}</Text>
        </Pressable>
      ) : (
        <DateTimePicker
          accessibilityLabel={label}
          value={current}
          mode="date"
          display="compact"
          style={{ alignSelf: 'flex-start' }}
          onValueChange={(_event, date) => onChange(toIsoDate(date))}
        />
      )}
      {optional && value ? (
        <Pressable accessibilityRole="button" onPress={() => onChange('')}>
          <Txt variant="caption" style={{ color: colors.brand600 }}>Clear date</Txt>
        </Pressable>
      ) : null}
      {error ? <Txt variant="caption" style={{ color: colors.danger }}>{error}</Txt> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  value: { color: colors.text, fontSize: 15 },
});
