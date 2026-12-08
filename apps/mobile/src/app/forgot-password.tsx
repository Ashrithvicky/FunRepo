import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { authApi } from '../lib/api';
import { ErrorBanner } from '../components/common';
import { Button, Card, Field, Screen, Txt } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { EMAIL_RULE } from '@staydesk/shared/schemas';
import { spacing } from '../theme';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [done, setDone] = useState(false);

  const send = useAction(() => authApi.forgotPassword(email.trim()), { onSuccess: () => setCodeSent(true), success: (r) => r.message });
  const reset = useAction(() => authApi.resetPassword(email.trim(), code.trim(), password), { onSuccess: () => setDone(true) });

  const emailError = touched && !EMAIL_RULE.test(email.trim()) ? 'Enter a valid email' : null;
  const codeError = touched && !/^\d{8}$/.test(code.trim()) ? 'Enter the 8-digit code from your email' : null;
  const passwordError = touched && !PASSWORD_RULE.test(password) ? 'Use 8+ characters with at least one letter and one number' : null;

  if (done) {
    return (
      <Screen>
        <Card style={{ gap: spacing.md }}>
          <Txt variant="heading">Password updated</Txt>
          <Txt variant="muted">Sign in with your new password.</Txt>
          <Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Txt variant="muted">We will email an 8-digit code that is valid for 30 minutes.</Txt>
      <View style={{ gap: spacing.lg }}>
        <ErrorBanner message={send.error ?? reset.error} />
        <Field label="Email" value={email} onChangeText={setEmail} error={emailError} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        {!codeSent ? (
          <Button
            title="Send reset code"
            loading={send.loading}
            onPress={() => {
              setTouched(true);
              if (EMAIL_RULE.test(email.trim())) send.run();
            }}
          />
        ) : (
          <>
            <Field label="Reset code" value={code} onChangeText={setCode} error={codeError} keyboardType="number-pad" maxLength={8} />
            <Field label="New password" value={password} onChangeText={setPassword} error={passwordError} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
            <Button
              title="Reset password"
              loading={reset.loading}
              onPress={() => {
                setTouched(true);
                if (EMAIL_RULE.test(email.trim()) && /^\d{8}$/.test(code.trim()) && PASSWORD_RULE.test(password)) reset.run();
              }}
            />
            <Button title="Send a new code" variant="ghost" loading={send.loading} onPress={() => send.run()} />
          </>
        )}
      </View>
    </Screen>
  );
}
