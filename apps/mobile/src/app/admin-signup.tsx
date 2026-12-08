import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { authApi } from '../lib/api';
import { ErrorBanner } from '../components/common';
import { Button, Card, Field, Screen, Txt } from '../components/ui';
import { EMAIL_RULE, STRONG_PASSWORD_HINT, STRONG_PASSWORD_RULE as PASSWORD_RULE } from '@staydesk/shared/schemas';
import { useAction } from '../hooks/useAction';
import { spacing } from '../theme';

export default function AdminSignup() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', requestedPropertyId: '' });
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const { run, loading, error } = useAction(authApi.adminSignup, { onSuccess: (r) => setSubmitted(r.message) });

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const errors = {
    name: !form.name.trim() ? 'Enter your name' : null,
    email: !EMAIL_RULE.test(form.email.trim()) ? 'Enter a valid email' : null,
    phone: !form.phone.trim() ? 'Enter your phone number' : null,
    password: !PASSWORD_RULE.test(form.password) ? STRONG_PASSWORD_HINT : null,
  };
  const valid = !Object.values(errors).some(Boolean);

  const submit = () => {
    setTouched(true);
    if (!valid) return;
    run({
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      password: form.password,
      requestedPropertyId: form.requestedPropertyId.trim() || undefined,
    });
  };

  if (submitted) {
    return (
      <Screen>
        <Card style={{ gap: spacing.md }}>
          <Txt variant="heading">Request sent</Txt>
          <Txt variant="muted">{submitted}. You can sign in once the Super Admin approves your request.</Txt>
          <Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Txt variant="muted">The Super Admin reviews every request and assigns your property.</Txt>
      <View style={{ gap: spacing.lg }}>
        <ErrorBanner message={error} />
        <Field label="Full name" value={form.name} onChangeText={set('name')} error={touched ? errors.name : null} autoComplete="name" />
        <Field label="Email" value={form.email} onChangeText={set('email')} error={touched ? errors.email : null} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Field label="Phone" value={form.phone} onChangeText={set('phone')} error={touched ? errors.phone : null} keyboardType="phone-pad" autoComplete="tel" />
        <Field label="Password" value={form.password} onChangeText={set('password')} error={touched ? errors.password : null} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
        <Field label="Property name (optional)" value={form.requestedPropertyId} onChangeText={set('requestedPropertyId')} hint="Helps the Super Admin assign the right property." />
        <Button title="Submit request" onPress={submit} loading={loading} />
      </View>
    </Screen>
  );
}
