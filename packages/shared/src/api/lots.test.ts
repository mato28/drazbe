import { describe, expect, it } from 'vitest';
import { lotInputSchema, lotTypeFromSlug, LOT_TYPE_SLUG, LOT_TYPES } from './lots';

const base = { title: 'Predmet', municipality: 'Celje' };

describe('lotInputSchema categories', () => {
  it('defaults to real estate and requires its kind', () => {
    expect(lotInputSchema.safeParse(base).success).toBe(false);
    const re = lotInputSchema.parse({ ...base, propertyKind: 'APARTMENT', areaM2: '58.40' });
    expect(re).toMatchObject({ type: 'REAL_ESTATE', propertyKind: 'APARTMENT', areaM2: '58.40' });
  });

  it('parses vehicle fields and normalises the VIN', () => {
    const v = lotInputSchema.parse({
      ...base,
      type: 'VEHICLE',
      title: 'MAN TGX, 2019',
      manufacturer: 'MAN',
      model: 'TGX 18.500',
      manufactureYear: '2019',
      mileageKm: '412.000',
      vin: 'wma 06xzz 1km123456',
      firstRegistration: '2019-04-02',
    });
    expect(v).toMatchObject({
      type: 'VEHICLE',
      manufactureYear: 2019,
      mileageKm: 412_000,
      vin: 'WMA06XZZ1KM123456',
      firstRegistration: '2019-04-02',
      propertyKind: 'OTHER',
    });
  });

  it('clears fields that do not belong to the category', () => {
    const v = lotInputSchema.parse({
      ...base,
      type: 'INVENTORY',
      quantity: '120',
      unit: 'paleta',
      storageLocation: 'Skladišče Celje',
      // left over from a previous category in the form
      areaM2: '58.40',
      idZnak: '1722-345-12',
      isAgricultural: true,
      vin: 'WMA06XZZ1KM123456',
      mileageKm: 10,
    });
    expect(v).toMatchObject({
      quantity: '120',
      unit: 'paleta',
      storageLocation: 'Skladišče Celje',
      areaM2: null,
      idZnak: null,
      isAgricultural: false,
      vin: null,
      mileageKm: null,
    });
  });

  it('rejects bad numbers and a quantity without a unit', () => {
    const bad = lotInputSchema.safeParse({
      ...base,
      type: 'EQUIPMENT',
      manufactureYear: '19',
      quantity: '3',
    });
    expect(bad.success).toBe(false);
    const paths = bad.error?.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['manufactureYear', 'unit']));
    expect(lotInputSchema.safeParse({ ...base, type: 'VEHICLE', vin: 'ab-12' }).success).toBe(
      false,
    );
  });

  it('has a URL slug for every category', () => {
    for (const t of LOT_TYPES) expect(lotTypeFromSlug(LOT_TYPE_SLUG[t])).toBe(t);
    expect(lotTypeFromSlug('avioni')).toBeUndefined();
  });
});
