import { z } from 'zod';
import { phoneSchema } from './bidders';
import { optionalText, requiredText } from './common';

/**
 * A trustee account, created by the platform operator (CLI `create-trustee`), never by
 * self-registration. No password: the trustee sets one via "Pozabljeno geslo".
 */
export const trusteeAccountInputSchema = z.object({
  email: z
    .email({ error: 'Vnesite veljaven e-poštni naslov.' })
    .trim()
    .transform((v) => v.toLowerCase()),
  /** Full name as on the licence; also the name expected on signed contracts. */
  name: requiredText(200),
  /** Licence number of the Ministry of Justice (licenca stečajnega upravitelja). */
  licenseNumber: requiredText(50),
  licenseIssuedOn: z.iso
    .date({ error: 'Datum v obliki LLLL-MM-DD.' })
    .nullish()
    .transform((v) => v ?? null),
  firmName: optionalText(200),
  /** Matična številka of the firm. */
  firmRegistrationNumber: optionalText(20),
  /** Davčna številka (of the firm, or the trustee). */
  taxId: optionalText(20),
  address: optionalText(300),
});
export type TrusteeAccountInput = z.infer<typeof trusteeAccountInputSchema>;

/** "Dostop za upravitelje": a trustee asks the operator for an account (public form). */
export const trusteeAccessRequestSchema = z.object({
  name: requiredText(200),
  email: z
    .email({ error: 'Vnesite veljaven e-poštni naslov.' })
    .trim()
    .transform((v) => v.toLowerCase()),
  phone: phoneSchema,
  licenseNumber: optionalText(50),
  firmName: optionalText(200),
  message: optionalText(2000),
  /** Honeypot: hidden from people, filled in by bots. A filled value drops the request. */
  website: z.string().max(500).optional(),
});
export type TrusteeAccessRequest = z.infer<typeof trusteeAccessRequestSchema>;
