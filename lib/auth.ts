import { supabase } from './supabase';

// Sign-in calls, with errors turned into sentences people can act on.

const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match.",
  user_already_exists: 'You already have an account. Sign in instead.',
  email_exists: 'You already have an account. Sign in instead.',
  weak_password: 'Use a longer or less common password.',
  same_password: 'Pick a password you haven’t used here before.',
  otp_expired: 'That code is wrong or has expired.',
  email_address_invalid: 'Check that email address.',
  validation_failed: 'Check that email address.',
  over_email_send_rate_limit: 'Too many emails sent. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes and try again.',
  user_banned: 'This account has been suspended.',
  signup_disabled: 'New accounts are closed right now.',
};

export type AuthResult = { ok: true; needsCode?: boolean } | { ok: false; message: string };

const failed = (error: { code?: string; name?: string }): AuthResult => ({
  ok: false,
  message:
    (error.code && MESSAGES[error.code]) ||
    (error.name === 'AuthRetryableFetchError'
      ? "Couldn't reach The Loo. Check your connection."
      : 'That didn’t work. Try again.'),
});

const auth = () => {
  if (!supabase) throw new Error('No server configured');
  return supabase.auth;
};

export async function signUp(email: string, password: string): Promise<AuthResult> {
  const { data, error } = await auth().signUp({ email, password });
  if (error) return failed(error);
  // With email confirmation on, a taken address comes back as a user with no identities.
  if (data.user && data.user.identities?.length === 0) return failed({ code: 'email_exists' });
  return { ok: true, needsCode: !data.session };
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  const { error } = await auth().signInWithPassword({ email, password });
  if (error?.code === 'email_not_confirmed') {
    await auth().resend({ type: 'signup', email });
    return { ok: true, needsCode: true };
  }
  return error ? failed(error) : { ok: true };
}

export async function confirmEmail(email: string, token: string): Promise<AuthResult> {
  const { error } = await auth().verifyOtp({ email, token, type: 'signup' });
  return error ? failed(error) : { ok: true };
}

export async function sendCode(email: string, purpose: 'signup' | 'recovery'): Promise<AuthResult> {
  const { error } =
    purpose === 'signup' ? await auth().resend({ type: 'signup', email }) : await auth().resetPasswordForEmail(email);
  return error ? failed(error) : { ok: true };
}

export async function resetPassword(email: string, token: string, password: string): Promise<AuthResult> {
  const code = await auth().verifyOtp({ email, token, type: 'recovery' });
  if (code.error) return failed(code.error);
  const { error } = await auth().updateUser({ password });
  return error ? failed(error) : { ok: true };
}
