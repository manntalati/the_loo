import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { confirmEmail, resetPassword, sendCode, signIn, signUp, type AuthResult } from '@/lib/auth';
import { goHome } from '@/lib/navigation';
import { useAppStore } from '@/store/AppStore';
import { Space } from '@/theme';

type Mode = 'in' | 'up' | 'confirm' | 'forgot' | 'reset';

const COPY: Record<Mode, { title: string; body?: string; submit: string }> = {
  in: { title: 'Welcome back', submit: 'Sign in' },
  up: { title: 'Create your account', submit: 'Create account' },
  confirm: { title: 'Check your email', body: 'We sent a 6-digit code to', submit: 'Confirm' },
  forgot: { title: 'Forgot your password?', body: "We'll email you a code to set a new one.", submit: 'Email me a code' },
  reset: { title: 'Set a new password', body: 'If you have an account, we sent a 6-digit code to', submit: 'Save and sign in' },
};
const MIN_PASSWORD = 8;

/** Sign in, sign up and password reset, which share most of their fields. */
export default function SignInScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { enter } = useAppStore();
  const [mode, setMode] = useState<Mode>(params.mode === 'up' ? 'up' : 'in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const asksEmail = mode === 'in' || mode === 'up' || mode === 'forgot';
  const asksCode = mode === 'confirm' || mode === 'reset';
  const asksPassword = mode === 'in' || mode === 'up' || mode === 'reset';
  const choosing = mode === 'up' || mode === 'reset';
  const address = email.trim().toLowerCase();
  const ready =
    /^\S+@\S+\.\S+$/.test(address) &&
    (!asksCode || code.length === 6) &&
    (!asksPassword || password.length >= (choosing ? MIN_PASSWORD : 1));

  const go = (next: Mode) => {
    setMode(next);
    setError(null);
    setSent(false);
    setCode('');
    if (next === 'reset') setPassword('');
  };

  const run = async (task: () => Promise<AuthResult>, then: (needsCode: boolean) => void | Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await task();
      if (result.ok) await then(!!result.needsCode);
      else setError(result.message);
    } catch {
      setError("Couldn't reach The Loo. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  const finish = async (needsCode: boolean) => {
    if (needsCode) return go('confirm');
    await enter();
    goHome(router);
  };

  const submit = () => {
    if (!ready || busy) return;
    if (mode === 'in') return run(() => signIn(address, password), finish);
    if (mode === 'up') return run(() => signUp(address, password), finish);
    if (mode === 'confirm') return run(() => confirmEmail(address, code), finish);
    if (mode === 'forgot') return run(() => sendCode(address, 'recovery'), () => go('reset'));
    return run(() => resetPassword(address, code, password), finish);
  };

  const { title, body, submit: submitLabel } = COPY[mode];

  return (
    <Screen
      footer={
        <>
          {error ? (
            <Txt variant="meta" tone="danger" accessibilityLiveRegion="polite">
              {error}
            </Txt>
          ) : null}
          <Button label={submitLabel} onPress={submit} disabled={!ready} busy={busy} />
          {mode === 'in' ? (
            <>
              <Button kind="outline" label="Forgot password" onPress={() => go('forgot')} />
              <Button kind="outline" label="Create an account" onPress={() => go('up')} />
            </>
          ) : null}
          {mode === 'up' ? <Button kind="outline" label="I have an account" onPress={() => go('in')} /> : null}
          {mode === 'forgot' ? <Button kind="outline" label="Back to sign in" onPress={() => go('in')} /> : null}
          {asksCode ? (
            <Button
              kind="outline"
              label={sent ? 'Sent. Check your email' : 'Send a new code'}
              disabled={sent || busy}
              onPress={() => run(() => sendCode(address, mode === 'reset' ? 'recovery' : 'signup'), () => setSent(true))}
            />
          ) : null}
        </>
      }
    >
      <View style={{ gap: Space.xs }}>
        <Txt variant="display">{title}</Txt>
        {body ? <Txt tone="soft">{asksCode ? `${body} ${address}.` : body}</Txt> : null}
      </View>
      <View style={{ gap: Space.lg }}>
        {asksEmail ? (
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            onSubmitEditing={mode === 'forgot' ? submit : undefined}
          />
        ) : null}
        {asksCode ? (
          <Field
            label="Code"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
          />
        ) : null}
        {asksPassword ? (
          <Field
            label={mode === 'reset' ? 'New password' : 'Password'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={choosing ? 'new-password' : 'current-password'}
            textContentType={choosing ? 'newPassword' : 'password'}
            hint={choosing ? `At least ${MIN_PASSWORD} characters` : undefined}
            onSubmitEditing={submit}
          />
        ) : null}
      </View>
    </Screen>
  );
}
