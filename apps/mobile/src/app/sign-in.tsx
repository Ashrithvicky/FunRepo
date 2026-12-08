import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/common';
import { Button, Field, Txt } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useT } from '../i18n';
import { colors, spacing } from '../theme';

export default function SignIn() {
  const { signIn } = useAuth();
  const t = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);
  const { run, loading, error } = useAction(signIn);

  const emailError = touched && !email.trim() ? 'Enter your email' : null;
  const passwordError = touched && !password ? 'Enter your password' : null;

  const submit = () => {
    setTouched(true);
    if (!email.trim() || !password) return;
    run(email, password);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} accessibilityLabel="StayDesk logo" />
            <Txt variant="title">StayDesk</Txt>
            <Txt variant="muted">{t('signin.tagline')}</Txt>
          </View>

          <View style={{ gap: spacing.lg }}>
            <ErrorBanner message={error} />
            <Field
              label={t('signin.email')}
              value={email}
              onChangeText={setEmail}
              error={emailError}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="username"
              returnKeyType="next"
              placeholder="you@example.com"
            />
            <Field
              label={t('signin.password')}
              value={password}
              onChangeText={setPassword}
              error={passwordError}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
              placeholder="Your password"
            />
            <Button title={showPassword ? 'Hide password' : 'Show password'} variant="ghost" small onPress={() => setShowPassword((v) => !v)} />
            <Button title={t('signin.submit')} onPress={submit} loading={loading} />
          </View>

          <View style={{ gap: spacing.sm, alignItems: 'center' }}>
            <Link href="/forgot-password" style={{ color: colors.brand600, fontWeight: '700', fontSize: 14 }}>
              {t('signin.forgot')}
            </Link>
            <Link href="/apply" style={{ color: colors.brand600, fontWeight: '700', fontSize: 14 }}>
              {t('signin.apply')}
            </Link>
            <Link href="/admin-signup" style={{ color: colors.brand600, fontWeight: '700', fontSize: 14 }}>
              {t('signin.admin')}
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.xl, gap: spacing.xxl, flexGrow: 1, justifyContent: 'center' },
  brand: { alignItems: 'center', gap: spacing.sm },
  logo: { width: 84, height: 84, borderRadius: 20 },
});
