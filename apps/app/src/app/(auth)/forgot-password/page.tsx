import { PasswordResetForm } from '@/components/password-reset-form';

export const metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return <PasswordResetForm mode="request" />;
}
