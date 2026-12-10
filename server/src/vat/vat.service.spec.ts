import { VatService } from './vat.service.js';

describe('VatService', () => {
  it('returns the hardcoded VAT rates for GB and IE', () => {
    const service = new VatService();

    expect(service.findAll()).toEqual([
      { country: 'GB', ratePercent: 20 },
      { country: 'IE', ratePercent: 23 },
    ]);
  });

  it('returns copies so callers cannot mutate the source rates', () => {
    const service = new VatService();
    const rates = service.findAll();

    rates[0].ratePercent = 0;

    expect(service.findAll()).toEqual([
      { country: 'GB', ratePercent: 20 },
      { country: 'IE', ratePercent: 23 },
    ]);
  });
});
