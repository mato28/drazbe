import type { Metadata } from 'next';
import { PageHeader } from '@/components/trustee/page-header';

export const metadata: Metadata = { title: 'Administracija' };

export default function Page() {
  return (
    <PageHeader
      title="Administracija"
      subtitle="Upravljanje uporabnikov, upraviteljev in platforme."
    />
  );
}
