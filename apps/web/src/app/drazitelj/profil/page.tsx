import { bidderService } from '@domik/core';
import { BIDDER_DOCUMENT_KINDS, DOCUMENT_KIND_LABEL, IDENTITY_STATUS_LABEL } from '@domik/shared';
import { ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountFrame } from '@/components/bidder/account-frame';
import { NotificationSettings } from '@/components/bidder/notification-settings';
import { ProfileForm } from '@/components/bidder/profile-form';
import { RefundAccountForm } from '@/components/bidder/refund-account-form';
import { DocumentManager } from '@/components/documents/document-manager';
import { Alert } from '@/components/ui/alert';
import { parseSignupBidderType, SIGNUP_BIDDER_TYPE_COOKIE } from '@/lib/signup-intent';
import { cn } from '@/lib/utils';
import { toBidderProfileDto, toDocumentDto } from '@/server/dto';
import { serviceContext } from '@/server/services';
import { requireArea } from '@/server/session';

export const metadata: Metadata = { title: 'Profil' };

function Section({
  id,
  title,
  action,
  children,
}: {
  id?: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-3xl border border-border bg-card px-[22px] pt-2 pb-3.5"
    >
      <div className="flex items-center justify-between pt-3.5 pb-1.5">
        <h2 className="text-lg font-bold tracking-[-0.3px]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-4 border-b border-divider py-[13px] text-[15px]">
      <span className="text-subtle">{label}</span>
      <span className="text-right font-medium">{value ?? '—'}</span>
    </div>
  );
}

/** "SI56 0201 0001 2345 678": groups of four, as on a bank card. */
const formatIban = (iban: string): string => iban.replace(/(.{4})(?=.)/g, '$1 ');

/** "+386 •• ••• 123": only the last three digits are shown. */
function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\s/g, '');
  const prefix = digits.startsWith('+386') ? '+386 ' : '';
  return `${prefix}•• ••• ${digits.slice(-3)}`;
}

const STATUS = {
  VERIFIED: {
    icon: ShieldCheck,
    box: 'bg-success-bg',
    text: 'text-[#14532D]',
    ico: 'text-success',
  },
  PENDING: { icon: ShieldAlert, box: 'bg-warning-bg', text: 'text-ink', ico: 'text-warning' },
  REJECTED: { icon: ShieldX, box: 'bg-danger-bg', text: 'text-ink', ico: 'text-danger' },
} as const;

export default async function BidderProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ uredi?: string; racun?: string }>;
}) {
  const user = await requireArea('bidder', '/drazitelj/profil');
  const actor = { userId: user.id, role: user.role };
  const [{ uredi, racun }, o, prefs] = await Promise.all([
    searchParams,
    bidderService.getOnboarding(serviceContext(), actor),
    bidderService.getNotificationPreferences(serviceContext(), actor),
  ]);
  const p = o.profile;
  const locked = p?.status === 'VERIFIED';
  const editing = !p || (uredi !== undefined && !locked);
  const company = p?.type === 'COMPANY';
  const status = p && STATUS[p.status];

  return (
    <AccountFrame>
      {p && status && (
        <div className={cn('flex items-center gap-3.5 rounded-2xl px-[18px] py-4', status.box)}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-card">
            <status.icon className={cn('size-[18px]', status.ico)} aria-hidden />
          </span>
          <span className={cn('text-[15px]', status.text)}>
            <span className="font-semibold">
              {p.status === 'VERIFIED'
                ? 'Identiteta potrjena'
                : `Identiteta: ${IDENTITY_STATUS_LABEL[p.status].toLowerCase()}`}
            </span>
            {p.status === 'PENDING' && (
              <span className="block text-ink-2">
                Preveri jo upravitelj ob obravnavi vaše prve prijave na dražbo.
              </span>
            )}
            {p.status === 'REJECTED' && (
              <span className="block text-ink-2">
                {p.rejectionReason} Popravite podatke ali dokumente in jih znova shranite.
              </span>
            )}
          </span>
        </div>
      )}

      <Section
        title="Osebni podatki"
        action={
          !editing &&
          !locked && (
            <Link href="/drazitelj/profil?uredi" className="text-sm font-semibold text-link">
              Uredi
            </Link>
          )
        }
      >
        {editing ? (
          <div className="pt-3 pb-2">
            <ProfileForm
              initial={p ? toBidderProfileDto(p, o.phone) : null}
              defaultName={user.name}
              defaultPhone={o.phone ?? ''}
              defaultType={parseSignupBidderType(
                (await cookies()).get(SIGNUP_BIDDER_TYPE_COOKIE)?.value,
              )}
              locked={locked}
            />
          </div>
        ) : (
          <>
            {company && (
              <>
                <Row label="Podjetje" value={p.companyName} />
                <Row label="Matična številka" value={p.companyRegNo} />
                <Row label="Zakoniti zastopnik" value={p.representativeName} />
              </>
            )}
            <Row label="Ime in priimek" value={p.fullName} />
            <Row label="E-pošta" value={user.email} />
            <Row label="Telefon" value={maskPhone(o.phone)} />
            <Row label={company ? 'Sedež' : 'Naslov'} value={p.address} />
            <Row label="Davčna številka" value={p.taxId} />
          </>
        )}
      </Section>

      {p && (
        <Section
          id="vracilo"
          title="Vračilo varščin"
          action={
            p.refundIban &&
            racun === undefined && (
              <Link
                href="/drazitelj/profil?racun#vracilo"
                className="text-sm font-semibold text-link"
              >
                Uredi
              </Link>
            )
          }
        >
          {!p.refundIban || racun !== undefined ? (
            <RefundAccountForm
              current={p.refundIban}
              cancelHref={p.refundIban ? '/drazitelj/profil#vracilo' : null}
            />
          ) : (
            <>
              <Row label="IBAN" value={formatIban(p.refundIban)} />
              <Row label="Imetnik" value={company ? p.companyName : p.fullName} />
            </>
          )}
        </Section>
      )}

      <Section title="Dokumenti">
        <div className="grid gap-4 pt-2 pb-2">
          {p ? (
            <>
              {o.missing.length > 0 && (
                <Alert variant="warning">
                  <ul className="list-disc pl-5">
                    {o.missing.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              <DocumentManager
                uploadUrl="/api/bidder/documents"
                kinds={BIDDER_DOCUMENT_KINDS.map((k) => ({
                  value: k,
                  label: DOCUMENT_KIND_LABEL[k] ?? k,
                }))}
                documents={o.documents.map(toDocumentDto)}
                locked={locked}
                note="Dokumente vidite samo vi in stečajni upravitelji dražb, na katere se prijavite. Naložite obe strani osebnega dokumenta."
              />
            </>
          ) : (
            <p className="text-sm text-subtle">
              Najprej shranite podatke dražitelja, nato boste lahko naložili osebni dokument.
            </p>
          )}
        </div>
      </Section>

      <Section id="obvestila" title="Obvestila">
        <NotificationSettings initial={prefs} disabled={!p} />
      </Section>
    </AccountFrame>
  );
}
