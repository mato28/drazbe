import { z } from 'zod';
import { optionalCentsString, optionalText, requiredText } from './common';

export const PROPERTY_KINDS = [
  'APARTMENT',
  'HOUSE',
  'COMMERCIAL',
  'LAND',
  'GARAGE',
  'OTHER',
] as const;
export type PropertyKind = (typeof PROPERTY_KINDS)[number];

export const PROPERTY_KIND_LABEL: Record<PropertyKind, string> = {
  APARTMENT: 'Stanovanje',
  HOUSE: 'Hiša',
  COMMERCIAL: 'Poslovni prostor',
  LAND: 'Zemljišče',
  GARAGE: 'Garaža ali parkirno mesto',
  OTHER: 'Drugo',
};

/** Categories (kategorije) of what is sold. */
export const LOT_TYPES = ['REAL_ESTATE', 'VEHICLE', 'EQUIPMENT', 'INVENTORY', 'OTHER'] as const;
export type LotType = (typeof LOT_TYPES)[number];

/** One item: "Nepremičnina", "Vozilo" … (trustee form). */
export const LOT_TYPE_LABEL: Record<LotType, string> = {
  REAL_ESTATE: 'Nepremičnina',
  VEHICLE: 'Vozilo',
  EQUIPMENT: 'Stroji in oprema',
  INVENTORY: 'Zaloga',
  OTHER: 'Drugo',
};

/** The category as a group: "Nepremičnine", "Vozila" … (public list, home page). */
export const LOT_CATEGORY_LABEL: Record<LotType, string> = {
  REAL_ESTATE: 'Nepremičnine',
  VEHICLE: 'Vozila',
  EQUIPMENT: 'Stroji in oprema',
  INVENTORY: 'Zaloge',
  OTHER: 'Drugo',
};

/** Category in public URLs (`/drazbe?kategorija=vozila`). */
export const LOT_TYPE_SLUG: Record<LotType, string> = {
  REAL_ESTATE: 'nepremicnine',
  VEHICLE: 'vozila',
  EQUIPMENT: 'stroji-in-oprema',
  INVENTORY: 'zaloge',
  OTHER: 'drugo',
};
export const lotTypeFromSlug = (slug: string): LotType | undefined =>
  LOT_TYPES.find((t) => LOT_TYPE_SLUG[t] === slug);

const REAL_ESTATE_FIELDS = [
  'propertyKind',
  'cadastralMunicipality',
  'parcelNumber',
  'buildingId',
  'partId',
  'idZnak',
  'areaM2',
  'address',
  'encumbrancesText',
  'landUse',
  'isAgricultural',
] as const;
const MOVABLE_FIELDS = [
  'manufacturer',
  'model',
  'manufactureYear',
  'mileageKm',
  'vin',
  'firstRegistration',
  'serialNumber',
  'quantity',
  'unit',
  'storageLocation',
] as const;
export type CategoryField = (typeof REAL_ESTATE_FIELDS)[number] | (typeof MOVABLE_FIELDS)[number];

/** The category-specific fields of each category (the rest are cleared on save). */
export const LOT_TYPE_FIELDS: Record<LotType, readonly CategoryField[]> = {
  REAL_ESTATE: REAL_ESTATE_FIELDS,
  VEHICLE: ['manufacturer', 'model', 'manufactureYear', 'mileageKm', 'vin', 'firstRegistration'],
  EQUIPMENT: ['manufacturer', 'model', 'manufactureYear', 'serialNumber', 'quantity', 'unit'],
  INVENTORY: ['quantity', 'unit', 'storageLocation'],
  OTHER: [],
};

/** Whole number from a form field ("2019", "120.000") or JSON number; blank = null. */
const optionalInt = (min: number, max: number, message: string) =>
  z.preprocess(
    (v) =>
      v === '' || v == null ? null : typeof v === 'string' ? Number(v.replace(/[.\s]/g, '')) : v,
    z.number({ error: message }).int(message).min(min, message).max(max, message).nullable(),
  );

const decimal = (message: string, decimals: number) =>
  z
    .string()
    .regex(new RegExp(`^\\d{1,10}(\\.\\d{1,${String(decimals)}})?$`), message)
    .nullish()
    .transform((v) => v ?? null);

export const lotInputSchema = z
  .object({
    /** Category; defaults to real estate (older clients). */
    type: z.enum(LOT_TYPES, { error: 'Izberite kategorijo.' }).default('REAL_ESTATE'),
    title: requiredText(300),
    propertyKind: z.enum(PROPERTY_KINDS, { error: 'Izberite vrsto nepremičnine.' }).nullish(),
    /** Town / municipality, shown publicly and used for the location filter. */
    municipality: requiredText(100),
    description: optionalText(10_000),
    cadastralMunicipality: optionalText(200),
    parcelNumber: optionalText(100),
    buildingId: optionalText(50),
    partId: optionalText(50),
    idZnak: optionalText(100),
    /** Square metres as a decimal string with up to 2 decimals, e.g. "58.40". */
    areaM2: decimal('Vnesite površino, npr. 58,40.', 2),
    address: optionalText(500),
    encumbrancesText: optionalText(10_000),
    appraisalValueCents: optionalCentsString,
    landUse: optionalText(300),
    isAgricultural: z.boolean().default(false),

    manufacturer: optionalText(100),
    model: optionalText(100),
    manufactureYear: optionalInt(1900, 2100, 'Vnesite letnik, npr. 2019.'),
    mileageKm: optionalInt(0, 9_999_999, 'Vnesite prevožene kilometre.'),
    /** VIN: letters and digits, spaces removed, upper case. */
    vin: z
      .string()
      .transform((v) => v.replace(/\s/g, '').toUpperCase())
      .pipe(z.string().regex(/^([A-Z0-9]{5,20})?$/, 'Številka šasije: 5–20 črk in številk.'))
      .nullish()
      .transform((v) => (v == null || v === '' ? null : v)),
    /** Date of first registration, YYYY-MM-DD. */
    firstRegistration: z.iso
      .date({ error: 'Vnesite datum prve registracije.' })
      .nullish()
      .transform((v) => v ?? null),
    serialNumber: optionalText(100),
    /** Quantity as a decimal string with up to 3 decimals, e.g. "12" or "2.5". */
    quantity: decimal('Vnesite količino, npr. 12 ali 2,5.', 3),
    unit: optionalText(20),
    storageLocation: optionalText(300),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'REAL_ESTATE' && !v.propertyKind) {
      ctx.addIssue({
        code: 'custom',
        path: ['propertyKind'],
        message: 'Izberite vrsto nepremičnine.',
      });
    }
    if ((v.type === 'EQUIPMENT' || v.type === 'INVENTORY') && v.quantity !== null && !v.unit) {
      ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Vnesite enoto, npr. kos.' });
    }
  })
  // Keep only the fields of the chosen category, so switching category leaves no stale data.
  .transform((v) => {
    const keep = new Set<string>(LOT_TYPE_FIELDS[v.type]);
    const cleared = Object.fromEntries(
      [...REAL_ESTATE_FIELDS, ...MOVABLE_FIELDS]
        .filter((f) => !keep.has(f))
        .map((f) => [f, f === 'isAgricultural' ? false : null]),
    );
    return {
      ...v,
      ...cleared,
      // Not a real estate: the (non-null) kind column holds OTHER and is never shown.
      propertyKind: v.type === 'REAL_ESTATE' ? (v.propertyKind ?? 'OTHER') : 'OTHER',
    } as Omit<typeof v, 'propertyKind'> & { propertyKind: PropertyKind };
  });
export type LotInput = z.infer<typeof lotInputSchema>;

export const lotDtoSchema = z.object({
  id: z.uuid(),
  caseId: z.uuid(),
  type: z.enum(LOT_TYPES),
  title: z.string(),
  propertyKind: z.enum(PROPERTY_KINDS),
  municipality: z.string().nullable(),
  description: z.string().nullable(),
  cadastralMunicipality: z.string().nullable(),
  parcelNumber: z.string().nullable(),
  buildingId: z.string().nullable(),
  partId: z.string().nullable(),
  idZnak: z.string().nullable(),
  areaM2: z.string().nullable(),
  address: z.string().nullable(),
  encumbrancesText: z.string().nullable(),
  appraisalValueCents: z.string().nullable(),
  landUse: z.string().nullable(),
  isAgricultural: z.boolean(),
  manufacturer: z.string().nullable(),
  model: z.string().nullable(),
  manufactureYear: z.number().int().nullable(),
  mileageKm: z.number().int().nullable(),
  vin: z.string().nullable(),
  firstRegistration: z.string().nullable(),
  serialNumber: z.string().nullable(),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  storageLocation: z.string().nullable(),
});
export type LotDto = z.infer<typeof lotDtoSchema>;
