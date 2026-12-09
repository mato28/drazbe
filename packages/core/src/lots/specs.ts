import type { LotRow } from '@domik/db';

type SpecLot = Pick<
  LotRow,
  | 'type'
  | 'manufacturer'
  | 'model'
  | 'manufactureYear'
  | 'mileageKm'
  | 'vin'
  | 'firstRegistration'
  | 'serialNumber'
  | 'quantity'
  | 'unit'
>;

const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** "2.5" -> "2,5", "12.000" -> "12" (numeric column has 3 decimals). */
const decimal = (v: string) => v.replace(/\.?0+$/, '').replace('.', ',');
/** "2019-04-02" -> "2. 4. 2019". */
const date = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d)}. ${String(m)}. ${String(y)}`;
};

/**
 * One-line description of a movable for documents (contract, report), e.g.
 * "MAN TGX 18.500, letnik 2019, 412.000 km, VIN WMA06…, prva registracija 2. 4. 2019".
 * Empty for real estate (its data is described by the land-register fields).
 */
export function lotSpecs(lot: SpecLot): string {
  if (lot.type === 'REAL_ESTATE') return '';
  const parts = [
    [lot.manufacturer, lot.model].filter(Boolean).join(' '),
    lot.manufactureYear !== null ? `letnik ${String(lot.manufactureYear)}` : '',
    lot.mileageKm !== null ? `${thousands(lot.mileageKm)} km` : '',
    lot.vin ? `VIN ${lot.vin}` : '',
    lot.firstRegistration ? `prva registracija ${date(lot.firstRegistration)}` : '',
    lot.serialNumber ? `serijska št. ${lot.serialNumber}` : '',
    lot.quantity ? `količina ${decimal(lot.quantity)}${lot.unit ? ` ${lot.unit}` : ''}` : '',
  ];
  return parts.filter((p) => p !== '').join(', ');
}
