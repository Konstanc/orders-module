import { Injectable } from '@nestjs/common';
import type { VatRate } from './vat.contract.js';

/**
 * Standard VAT rates for the countries the storefront delivers to. The demo
 * hardcodes them; a real store would keep them in a tax service and update
 * them when legislation changes.
 */
const VAT_RATES: readonly VatRate[] = [
  { country: 'GB', ratePercent: 20 },
  { country: 'IE', ratePercent: 23 },
];

@Injectable()
export class VatService {
  findAll(): VatRate[] {
    // Hand out copies so a caller cannot change the hardcoded source values.
    return VAT_RATES.map((rate) => ({ ...rate }));
  }
}
