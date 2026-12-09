import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';

export const metadata: Metadata = { title: 'Pozabljeno geslo' };

export default function ForgotPasswordPage() {
  return <ResetPasswordForm />;
}
