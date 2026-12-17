import type { Metadata } from 'next';
import { TrusteeAccessForm } from '@/components/auth/trustee-access-form';

export const metadata: Metadata = { title: 'Dostop za upravitelje' };

export default function TrusteeAccessPage() {
  return <TrusteeAccessForm />;
}
