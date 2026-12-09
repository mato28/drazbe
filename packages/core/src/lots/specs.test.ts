import { describe, expect, it } from 'vitest';
import { lotSpecs } from './specs';

const empty = {
  manufacturer: null,
  model: null,
  manufactureYear: null,
  mileageKm: null,
  vin: null,
  firstRegistration: null,
  serialNumber: null,
  quantity: null,
  unit: null,
} as const;

describe('lotSpecs', () => {
  it('describes a vehicle, a machine and stock in one line', () => {
    expect(
      lotSpecs({
        ...empty,
        type: 'VEHICLE',
        manufacturer: 'Škoda',
        model: 'Octavia',
        manufactureYear: 2021,
        mileageKm: 84_500,
        firstRegistration: '2021-03-05',
      }),
    ).toBe('Škoda Octavia, letnik 2021, 84.500 km, prva registracija 5. 3. 2021');
    expect(
      lotSpecs({
        ...empty,
        type: 'EQUIPMENT',
        manufacturer: 'DMG Mori',
        serialNumber: 'X-1',
        quantity: '1.000',
        unit: 'kos',
      }),
    ).toBe('DMG Mori, serijska št. X-1, količina 1 kos');
    expect(lotSpecs({ ...empty, type: 'INVENTORY', quantity: '2.500', unit: 'paleta' })).toBe(
      'količina 2,5 paleta',
    );
  });

  it('is empty for real estate and for a bare "other" item', () => {
    expect(lotSpecs({ ...empty, type: 'REAL_ESTATE', manufacturer: 'x' })).toBe('');
    expect(lotSpecs({ ...empty, type: 'OTHER' })).toBe('');
  });
});
