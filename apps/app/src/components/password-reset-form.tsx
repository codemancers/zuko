'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { authClient } from '@/lib/auth-client';

type State = { error: string | null; done: boolean; email: string };

export function PasswordResetForm({ mode, token }: { mode: 'request' | 'reset'; token?: string }) {
  const requesting = mode === 'request';
  const [state, action, pending] = useActionState(
    async (_previous: State, form: FormData): Promise<State> => {
      const email = String(form.get('email') ?? '');
      const password = String(form.get('password') ?? '');
      if (!requesting && password !== form.get('confirmPassword')) {
        return { error: 'Passwords do not match.', done: false, email };
      }
      try {
        const { error } = requesting
          ? await authClient.requestPasswordReset({
              email,
              redirectTo: new URL('/reset-password', window.location.origin).href,
            })
          : await authClient.resetPassword({ token, newPassword: password });
        return {
          error: error ? (error.message ?? 'Something went wrong. Please try again.') : null,
          done: !error,
          email,
        };
      } catch {
        return { error: 'Could not reach the server. Please try again.', done: false, email };
      }
    },
    { error: null, done: false, email: '' },
  );
  const invalidLink = !requesting && !token;

  return (
    <Card className="shadow-xl shadow-foreground/5">
      <CardHeader className="text-center">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          {requesting ? 'Forgot password?' : 'Reset your password'}
        </h1>
        <CardDescription>
          {requesting
            ? 'Enter your email to request a password reset link.'
            : 'Choose a new password for your Zuko account.'}
        </CardDescription>
      </CardHeader>
      <form action={action}>
        <CardContent>
          <FieldGroup>
            {state.done ? (
              <output>
                {requesting
                  ? 'If an account exists for this email, a reset link has been created. Contact your administrator to receive it. Links expire after one hour.'
                  : 'Your password has been reset. Log in with your new password.'}
              </output>
            ) : invalidLink ? (
              <Alert variant="destructive">
                <AlertDescription>
                  This reset link is invalid or has expired. Request a new link.
                </AlertDescription>
              </Alert>
            ) : (
              <>
                {state.error && (
                  <Alert variant="destructive">
                    <AlertDescription>{state.error}</AlertDescription>
                  </Alert>
                )}
                {requesting ? (
                  <Field>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      defaultValue={state.email}
                      required
                    />
                  </Field>
                ) : (
                  <>
                    <Field>
                      <FieldLabel htmlFor="password">New password</FieldLabel>
                      <Input
                        id="password"
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
                      <Input
                        id="confirmPassword"
                        name="confirmPassword"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                    </Field>
                  </>
                )}
                <Button type="submit" disabled={pending}>
                  {pending ? 'Please wait…' : requesting ? 'Request reset link' : 'Reset password'}
                </Button>
              </>
            )}
          </FieldGroup>
        </CardContent>
      </form>
      <CardFooter className="justify-center gap-4 text-sm">
        <Link href="/login" className="underline-offset-4 hover:underline">
          Back to log in
        </Link>
        {!requesting && !state.done && (
          <Link href="/forgot-password" className="underline-offset-4 hover:underline">
            Request a new link
          </Link>
        )}
      </CardFooter>
    </Card>
  );
}
