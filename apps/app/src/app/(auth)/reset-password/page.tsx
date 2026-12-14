import { PasswordResetForm } from '@/components/password-reset-form';

export const metadata = { title: 'Reset password', referrer: 'no-referrer' };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; error?: string | string[] }>;
}) {
  const { token, error } = await searchParams;
  return (
    <PasswordResetForm
      mode="reset"
      token={!error && typeof token === 'string' ? token : undefined}
    />
  );
}
