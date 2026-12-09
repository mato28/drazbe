import type { Metadata } from 'next';
import { CaseForm } from '@/components/trustee/case-form';
import { trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Nov stečajni dolžnik' };

export default async function NewCasePage() {
  await trusteeActor();
  return (
    <div className="mx-auto max-w-[616px] rounded-[24px] bg-card p-5 shadow-panel sm:mt-[clamp(0px,8vh,96px)] sm:p-7">
      <h1 className="mb-5 text-[22px] font-bold tracking-[-0.4px]">Nov stečajni dolžnik</h1>
      <CaseForm cancelHref="/upravitelj" />
    </div>
  );
}
