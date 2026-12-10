import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { VatController } from './vat.controller.js';
import { VatService } from './vat.service.js';

describe('VatController', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [VatController],
      providers: [VatService],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('returns the VAT rates for every supported country', async () => {
    await request(app.getHttpServer())
      .get('/vat')
      .expect(200)
      .expect([
        { country: 'GB', ratePercent: 20 },
        { country: 'IE', ratePercent: 23 },
      ]);
  });
});
