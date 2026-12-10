import { identityReviewService, type IdentityReviewItem } from '@domik/core';
import { BIDDER_TYPE_LABEL, DOCUMENT_KIND_LABEL, formatDateTime } from '@domik/shared';
import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { IdentityDecision } from '@/components/trustee/identity-decision';
import { PageHeader } from '@/components/trustee/page-header';
import { Pill } from '@/components/ui/pill';
import { cn } from '@/lib/utils';
import { serviceContext } from '@/server/services';
import { trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Preverjanje identitete' };

const TABS = [
  { key: 'cakajo', label: 'Čakajo', status: 'PENDING' },
  { key: 'potrjeni', label: 'Potrjeni', status: 'VERIFIED' },
  { key: 'zavrnjeni', label: 'Zavrnjeni', status: 'REJECTED' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

const displayName = (i: IdentityReviewItem): string =>
  i.profile.type === 'COMPANY' && i.profile.companyName
    ? i.profile.companyName
    : i.profile.fullName;

const formatIban = (iban: string): string => iban.replace(/(.{4})(?=.)/g, '$1 ');

/** "Osebni dokument" + "Izpis AJPES" …: what the bidder uploaded. */
function documentsLabel(i: IdentityReviewItem): string {
  const kinds = [...new Set(i.documents.map((d) => DOCUMENT_KIND_LABEL[d.kind] ?? d.kind))];
  return kinds.length > 0 ? kinds.join(' + ') : 'Brez dokumentov';
}

function sideLabel(filename: string, index: number, count: number): string {
  if (filename.includes('-spredaj')) return 'Osebni dokument – spredaj';
  if (filename.includes('-zadaj')) return 'Osebni dokument – zadaj';
  return count > 1 ? `Osebni dokument (${String(index + 1)})` : 'Osebni dokument';
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-4 border-b border-divider py-[11px] text-[15px]">
      <span className="shrink-0 text-subtle">{label}</span>
      <span className="min-w-0 text-right font-medium break-words">{value ?? '—'}</span>
    </div>
  );
}

export default async function IdentityQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ stanje?: string; id?: string }>;
}) {
  const actor = await trusteeActor();
  const [{ stanje, id }, queue] = await Promise.all([
    searchParams,
    identityReviewService.listIdentityQueue(serviceContext(), actor),
  ]);
  const current = TABS.find((t) => t.key === stanje) ?? TABS[0];
  const tab: TabKey = current.key;
  const status = current.status;
  const shown = queue.filter((i) => i.profile.status === status);
  const pendingCount = queue.filter((i) => i.profile.status === 'PENDING').length;
  const selected = shown.find((i) => i.profile.id === id) ?? (id ? undefined : shown[0]);
  const href = (key: TabKey, profileId?: string) =>
    `/upravitelj/identitete?stanje=${key}${profileId ? `&id=${profileId}` : ''}`;
  const next = shown.find((i) => i !== selected);

  return (
    <>
      <PageHeader title="Preverjanje identitete" />
      <div className="flex flex-col items-start gap-5 lg:flex-row">
        <div className={cn('grid w-full gap-1.5 lg:w-[320px] lg:shrink-0', id && 'hidden lg:grid')}>
          <div className="mb-2 flex gap-1 rounded-xl bg-divider p-1">
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={href(t.key)}
                aria-current={tab === t.key ? 'true' : undefined}
                className={cn(
                  'flex-1 rounded-[9px] p-2 text-center text-sm font-medium text-ink-2',
                  tab === t.key && 'bg-card font-semibold text-ink shadow-segment',
                )}
              >
                {t.label}
                {t.key === 'cakajo' && pendingCount > 0 && ` ${String(pendingCount)}`}
              </Link>
            ))}
          </div>
          {shown.length === 0 && (
            <p className="px-1 py-4 text-[15px] text-subtle">
              {tab === 'cakajo' ? 'Nihče ne čaka na preverjanje.' : 'Ni dražiteljev s tem stanjem.'}
            </p>
          )}
          {shown.map((i) => (
            <Link
              key={i.profile.id}
              href={href(tab, i.profile.id)}
              aria-current={selected === i ? 'true' : undefined}
              className={cn(
                'block rounded-[14px] border border-transparent px-4 py-3.5',
                selected === i ? 'border-border bg-card' : 'hover:bg-hover',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[15px] font-semibold">{displayName(i)}</span>
                {i.profile.status === 'PENDING' && (
                  <Pill tone={i.missing.length > 0 ? 'neutral' : 'warning'}>
                    {i.missing.length > 0 ? 'Nepopolno' : 'Novo'}
                  </Pill>
                )}
              </div>
              <div className="mt-1 text-[13px] text-subtle">
                {formatDateTime(i.profile.updatedAt)} · {documentsLabel(i)}
              </div>
            </Link>
          ))}
        </div>

        {selected ? (
          <section className="grid w-full max-w-[640px] min-w-0 gap-[18px] rounded-3xl border border-border bg-card p-5 sm:p-6">
            {id && (
              <Link href={href(tab)} className="text-sm text-subtle lg:hidden">
                ← Seznam
              </Link>
            )}
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[22px] font-bold tracking-[-0.4px]">{displayName(selected)}</h2>
              <span className="text-[13px] text-subtle">
                {BIDDER_TYPE_LABEL[selected.profile.type]}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {selected.documents.map((d, n) => {
                const label =
                  d.kind === 'ID_DOCUMENT'
                    ? sideLabel(
                        d.filename,
                        n,
                        selected.documents.filter((x) => x.kind === 'ID_DOCUMENT').length,
                      )
                    : (DOCUMENT_KIND_LABEL[d.kind] ?? d.kind);
                return (
                  <a
                    key={d.id}
                    href={`/api/documents/${d.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="group relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-[14px] bg-[#E9ECF2] text-[13px] text-subtle"
                  >
                    {d.mime.startsWith('image/') ? (
                      // eslint-disable-next-line @next/next/no-img-element -- authenticated API image
                      <img
                        src={`/api/documents/${d.id}`}
                        alt={label}
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="flex flex-col items-center gap-1.5">
                        <FileText className="size-6" aria-hidden />
                        PDF
                      </span>
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-ink/60 px-2.5 py-1.5 text-xs text-white">
                      {label}
                    </span>
                  </a>
                );
              })}
            </div>
            <div>
              {selected.profile.type === 'COMPANY' && (
                <>
                  <Row label="Podjetje" value={selected.profile.companyName} />
                  <Row label="Matična številka" value={selected.profile.companyRegNo} />
                  <Row label="Zakoniti zastopnik" value={selected.profile.representativeName} />
                </>
              )}
              <Row label="Ime in priimek" value={selected.profile.fullName} />
              <Row
                label={selected.profile.type === 'COMPANY' ? 'Sedež' : 'Naslov'}
                value={selected.profile.address}
              />
              <Row label="Davčna številka" value={selected.profile.taxId} />
              <Row label="E-pošta" value={selected.email} />
              <Row label="Telefon" value={selected.phone} />
              <Row
                label="Račun za vračilo"
                value={
                  selected.profile.refundIban
                    ? `${formatIban(selected.profile.refundIban)} · na ime ${displayName(selected)}`
                    : null
                }
              />
            </div>
            {selected.profile.status === 'PENDING' ? (
              selected.missing.length > 0 ? (
                <p className="text-sm text-subtle">
                  Dražitelj še ni oddal vsega: {selected.missing.join(' ')}
                </p>
              ) : (
                <IdentityDecision
                  profileId={selected.profile.id}
                  nextHref={href(tab, next?.profile.id)}
                />
              )
            ) : (
              <p className="text-sm text-subtle">
                {selected.profile.status === 'VERIFIED'
                  ? `Identiteta potrjena ${selected.profile.verifiedAt ? formatDateTime(selected.profile.verifiedAt) : ''}.`
                  : `Zavrnjeno: ${selected.profile.rejectionReason ?? ''}`}
              </p>
            )}
          </section>
        ) : (
          id && <p className="text-subtle">Dražitelja ni na tem seznamu.</p>
        )}
      </div>
    </>
  );
}
