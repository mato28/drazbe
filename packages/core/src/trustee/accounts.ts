import type { TrusteeRow, UserRow } from '@domik/db';
import { type TrusteeAccountInput } from '@domik/shared';
import { type ServiceContext } from '../context';
import { DomainError, validationError } from '../errors';
import { isValidSlovenianTaxId, normalizeTaxId } from '../validation/tax-id';

export interface TrusteeAccountResult {
  user: UserRow;
  trustee: TrusteeRow;
  /** true: a new user account (no password yet); false: an existing bidder account promoted. */
  newUser: boolean;
}

/**
 * Operator action (CLI): creates a trustee account with a verified trustee profile.
 * - No account with the email: a new user without a password. The trustee sets one through
 *   "Pozabljeno geslo" (the email OTP also verifies the address).
 * - An existing BIDDER account (the trustee registered first): promoted to TRUSTEE.
 * - An existing TRUSTEE or ADMIN, or a licence number already in use: refused.
 * The trustee gets an email: set a password (new account) or log in (promoted account).
 */
export async function createTrusteeAccount(
  ctx: Pick<ServiceContext, 'uow' | 'clock' | 'appUrl'>,
  input: TrusteeAccountInput,
): Promise<TrusteeAccountResult> {
  const taxId = input.taxId ? normalizeTaxId(input.taxId) : null;
  if (taxId && !isValidSlovenianTaxId(taxId)) {
    throw validationError({ taxId: 'Davčna številka ni veljavna.' });
  }

  return ctx.uow.transaction(async (repos) => {
    const now = ctx.clock.now();
    const existing = await repos.users.findByEmail(input.email);
    if (existing && existing.role !== 'BIDDER') {
      throw new DomainError(
        'CONFLICT',
        `Račun ${input.email} že obstaja z vlogo ${existing.role}; ni ga mogoče spremeniti v upravitelja.`,
      );
    }
    if (await repos.trustees.findByLicenseNumber(input.licenseNumber)) {
      throw new DomainError('CONFLICT', `Licenca ${input.licenseNumber} je že vpisana.`);
    }

    let user: UserRow;
    if (existing) {
      const promoted = await repos.users.setRole(existing.id, 'TRUSTEE');
      if (!promoted) throw new Error('user not updated');
      user = promoted;
    } else {
      user = await repos.users.create({ email: input.email, name: input.name, role: 'TRUSTEE' });
    }

    const trustee = await repos.trustees.create({
      userId: user.id,
      name: input.name,
      licenseNumber: input.licenseNumber,
      licenseIssuedOn: input.licenseIssuedOn,
      firmName: input.firmName,
      firmRegistrationNumber: input.firmRegistrationNumber,
      taxId,
      address: input.address,
      verifiedAt: now,
    });
    await repos.auditLog.append({
      actorId: null,
      entity: 'trustee',
      entityId: trustee.id,
      action: existing ? 'trustee.created_from_bidder' : 'trustee.created',
      before: existing ? { userId: existing.id, role: existing.role } : undefined,
      after: { userId: user.id, email: user.email, licenseNumber: trustee.licenseNumber },
      at: now,
    });
    await repos.notificationsOutbox.enqueue({
      template: 'trustee.account_created',
      recipient: user.email,
      payload: {
        name: input.name,
        newUser: !existing,
        url: `${ctx.appUrl}${existing ? '/prijava?naprej=%2Fupravitelj' : '/pozabljeno-geslo'}`,
      },
      dedupeKey: `trustee-account-created:${trustee.id}`,
    });
    return { user, trustee, newUser: !existing };
  });
}
