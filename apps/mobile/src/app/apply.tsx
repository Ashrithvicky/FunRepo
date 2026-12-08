import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { onboardingApi } from '../lib/api';
import { ErrorBanner } from '../components/common';
import { Button, Card, Field, Screen, Txt } from '../components/ui';
import { EMAIL_RULE, STRONG_PASSWORD_HINT, STRONG_PASSWORD_RULE as PASSWORD_RULE } from '@staydesk/shared/schemas';
import { useAction } from '../hooks/useAction';
import { spacing } from '../theme';

export default function Apply() {
  const router = useRouter();
  const [form, setForm] = useState({ code: '', name: '', phone: '', email: '', password: '', idType: 'Aadhaar', idDetail: '' });
  const [touched, setTouched] = useState(false);
  const [applied, setApplied] = useState<{ email: string; message: string } | null>(null);
  const [verified, setVerified] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');

  const apply = useAction(onboardingApi.apply, { onSuccess: (result) => setApplied({ email: form.email.trim(), message: result.message }) });
  const verify = useAction(onboardingApi.verifyEmail, { onSuccess: () => setVerified(true) });
  const resend = useAction(onboardingApi.resendVerification, { success: (result) => result.message });

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const errors = {
    code: form.code.trim().length < 20 ? 'Enter the invitation code from your property' : null,
    name: !form.name.trim() ? 'Enter your name' : null,
    phone: form.phone.trim().length < 5 ? 'Enter your phone number' : null,
    email: !EMAIL_RULE.test(form.email.trim()) ? 'Enter a valid email' : null,
    password: !PASSWORD_RULE.test(form.password) ? STRONG_PASSWORD_HINT : null,
    idDetail: !form.idDetail.trim() ? 'Enter your ID number' : null,
  };

  const submit = () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    apply.run({
      code: form.code.trim(), name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim(),
      password: form.password, idType: form.idType.trim() || 'ID', idDetail: form.idDetail.trim(),
    });
  };

  if (verified) {
    return (
      <Screen>
        <Card style={{ gap: spacing.md }}>
          <Txt variant="heading">Email verified</Txt>
          <Txt variant="muted">The property will check your identity in person and assign your bed. You can sign in once your application is approved.</Txt>
          <Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />
        </Card>
      </Screen>
    );
  }

  if (applied) {
    return (
      <Screen>
        <View style={{ gap: spacing.lg }}>
          <Txt variant="muted">{applied.message}</Txt>
          <ErrorBanner message={verify.error ?? resend.error} />
          <Field label="Verification code" value={verifyCode} onChangeText={setVerifyCode} autoCapitalize="none" autoCorrect={false} />
          <Button title="Verify email" disabled={verifyCode.trim().length < 5} loading={verify.loading} onPress={() => verify.run(verifyCode.trim())} />
          <Button title="Send a new code" variant="secondary" loading={resend.loading} onPress={() => resend.run(applied.email)} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Txt variant="muted">Ask your property admin for an invitation code. Your application is reviewed before a bed is assigned.</Txt>
      <View style={{ gap: spacing.lg }}>
        <ErrorBanner message={apply.error} />
        <Field label="Invitation code" value={form.code} onChangeText={set('code')} error={touched ? errors.code : null} autoCapitalize="none" autoCorrect={false} />
        <Field label="Full name" value={form.name} onChangeText={set('name')} error={touched ? errors.name : null} autoComplete="name" />
        <Field label="Phone" value={form.phone} onChangeText={set('phone')} error={touched ? errors.phone : null} keyboardType="phone-pad" autoComplete="tel" />
        <Field label="Email" value={form.email} onChangeText={set('email')} error={touched ? errors.email : null} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Field label="Password" value={form.password} onChangeText={set('password')} error={touched ? errors.password : null} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
        <Field label="ID type" value={form.idType} onChangeText={set('idType')} hint="For example Aadhaar, passport or college ID." />
        <Field label="ID number" value={form.idDetail} onChangeText={set('idDetail')} error={touched ? errors.idDetail : null} autoCapitalize="characters" />
        <Button title="Submit application" onPress={submit} loading={apply.loading} />
      </View>
    </Screen>
  );
}
