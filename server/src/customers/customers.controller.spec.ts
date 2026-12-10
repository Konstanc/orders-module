import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { Customer } from './customer.contract.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

const customer: Customer = {
  id: 'customer-1',
  name: 'Frank Herbert',
  email: 'frank.herbert@dune.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
  completedOrdersCount: 2,
  abandonedOrdersCount: 3,
  discountCoupons: [],
};

describe('CustomersController', () => {
  let app: INestApplication<App>;
  const findByEmail = vi.fn();

  beforeEach(async () => {
    findByEmail.mockReset().mockResolvedValue(customer);

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [{ provide: CustomersService, useValue: { findByEmail } }],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('returns the customer for a known email', async () => {
    await request(app.getHttpServer())
      .post('/customers/login')
      .send({ email: customer.email })
      .expect(200)
      .expect(customer);

    expect(findByEmail).toHaveBeenCalledWith(customer.email);
  });

  it('rejects a missing email', async () => {
    await request(app.getHttpServer())
      .post('/customers/login')
      .send({})
      .expect(400);

    expect(findByEmail).not.toHaveBeenCalled();
  });

  it('rejects an empty email', async () => {
    await request(app.getHttpServer())
      .post('/customers/login')
      .send({ email: '   ' })
      .expect(400);

    expect(findByEmail).not.toHaveBeenCalled();
  });

  it('rejects a non-string email', async () => {
    await request(app.getHttpServer())
      .post('/customers/login')
      .send({ email: 42 })
      .expect(400);

    expect(findByEmail).not.toHaveBeenCalled();
  });

  it('rejects an unknown email', async () => {
    findByEmail.mockResolvedValueOnce(null);

    await request(app.getHttpServer())
      .post('/customers/login')
      .send({ email: 'nobody@example.com' })
      .expect(401);
  });
});
