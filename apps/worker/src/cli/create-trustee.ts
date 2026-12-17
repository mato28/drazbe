/**
 * Creates a trustee account (operator action; trustees cannot register themselves):
 *
 *   node dist/cli/create-trustee.js --email ana@primer.si --name "Ana Novak" --license SU-0123/2019 \
 *     [--license-date 2019-04-01] [--firm "Novak svetovanje d.o.o."] [--firm-reg 1234567000] \
 *     [--tax-id SI12345679] [--address "Dunajska 1, 1000 Ljubljana"]
 *
 * An existing bidder account with that email is promoted. A new account has no password: the
 * trustee sets one at /pozabljeno-geslo with the code sent by email.
 */
import { parseArgs } from 'node:util';
import { createTrusteeAccount, DomainError, systemClock } from '@domik/core';
import { createDb, createUnitOfWork } from '@domik/db';
import { trusteeAccountInputSchema } from '@domik/shared';
import { loadWorkerConfig } from '@domik/shared/config';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    license: { type: 'string' },
    'license-date': { type: 'string' },
    firm: { type: 'string' },
    'firm-reg': { type: 'string' },
    'tax-id': { type: 'string' },
    address: { type: 'string' },
  },
  strict: true,
});

/** Input field -> command-line flag, for error messages. */
const FLAG: Record<string, string> = {
  email: 'email',
  name: 'name',
  licenseNumber: 'license',
  licenseIssuedOn: 'license-date',
  firmName: 'firm',
  firmRegistrationNumber: 'firm-reg',
  taxId: 'tax-id',
  address: 'address',
};
const flag = (field: string) => `--${FLAG[field] ?? field}`;

const parsed = trusteeAccountInputSchema.safeParse({
  email: values.email,
  name: values.name,
  licenseNumber: values.license,
  licenseIssuedOn: values['license-date'],
  firmName: values.firm,
  firmRegistrationNumber: values['firm-reg'],
  taxId: values['tax-id'],
  address: values.address,
});
if (!parsed.success) {
  console.error('Invalid input:');
  for (const issue of parsed.error.issues) {
    console.error(`  ${flag(String(issue.path[0]))}: ${issue.message}`);
  }
  console.error('Required: --email, --name, --license. See the comment at the top of this file.');
  process.exit(1);
}

const config = loadWorkerConfig();
const handle = createDb(config.DATABASE_URL, { max: 1 });
try {
  const r = await createTrusteeAccount(
    { uow: createUnitOfWork(handle.db), clock: systemClock },
    parsed.data,
  );
  console.log(
    `${r.newUser ? 'Created' : 'Promoted existing account to'} trustee ${r.user.email} ` +
      `(licence ${r.trustee.licenseNumber}).`,
  );
  if (r.newUser) {
    console.log(
      `Next: the trustee opens ${config.APP_URL}/pozabljeno-geslo, enters this email and sets a ` +
        'password with the emailed code.',
    );
  } else {
    console.log('The trustee logs in with their existing password and lands in the trustee area.');
  }
} catch (e) {
  if (e instanceof DomainError) {
    console.error(`Refused: ${e.message}`);
    for (const [field, message] of Object.entries(e.fields ?? {})) {
      console.error(`  ${flag(field)}: ${message}`);
    }
    process.exitCode = 1;
  } else {
    throw e;
  }
} finally {
  await handle.close();
}
