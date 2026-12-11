import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { Customer } from '../customers/customer.contract.js';
import { CustomersService } from '../customers/customers.service.js';
import { CustomerIdentityGuard } from './customer-identity.guard.js';
import type { Order } from './order.contract.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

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

const order = {
  id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
  status: 'awaiting_payment',
  paymentStatus: 'pending',
} as Order;

describe('OrdersController', () => {
  let app: INestApplication<App>;
  const findByEmail = vi.fn();
  const placeOrder = vi.fn();
  const listOrders = vi.fn();
  const getOrder = vi.fn();
  const getOrderStatus = vi.fn();
  const simulatePayment = vi.fn();
  const refund = vi.fn();

  beforeEach(async () => {
    findByEmail.mockReset().mockResolvedValue(customer);
    placeOrder.mockReset().mockResolvedValue(order);
    listOrders.mockReset().mockResolvedValue([]);
    getOrder.mockReset().mockResolvedValue(order);
    getOrderStatus.mockReset().mockResolvedValue({
      id: order.id,
      status: 'awaiting_payment',
      paymentStatus: 'pending',
      expiresAt: new Date().toISOString(),
      paidAt: null,
      refundedAt: null,
      availableActions: { canPay: true, canRefund: false },
    });
    simulatePayment.mockReset().mockResolvedValue(order);
    refund.mockReset().mockResolvedValue(order);

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        CustomerIdentityGuard,
        { provide: CustomersService, useValue: { findByEmail } },
        {
          provide: OrdersService,
          useValue: {
            placeOrder,
            listOrders,
            getOrder,
            getOrderStatus,
            simulatePayment,
            refund,
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('requires the demo identity header', async () => {
    await request(app.getHttpServer()).get('/orders').expect(401);

    expect(findByEmail).not.toHaveBeenCalled();
  });

  it('rejects an unknown customer email', async () => {
    findByEmail.mockResolvedValueOnce(null);

    await request(app.getHttpServer())
      .get('/orders')
      .set('X-Customer-Email', 'nobody@example.com')
      .expect(401);
  });

  it('places an order without a customer email in the body', async () => {
    await request(app.getHttpServer())
      .post('/orders')
      .set('X-Customer-Email', customer.email)
      .send({
        country: 'GB',
        items: [
          {
            productId: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
            quantity: 2,
          },
        ],
        couponCode: 'ALL25',
      })
      .expect(201);

    expect(placeOrder).toHaveBeenCalledWith(customer, {
      country: 'GB',
      items: [
        {
          productId: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
          quantity: 2,
        },
      ],
      couponCode: 'ALL25',
    });
  });

  it('rejects a customer email in the body', async () => {
    await request(app.getHttpServer())
      .post('/orders')
      .set('X-Customer-Email', customer.email)
      .send({
        country: 'GB',
        customerEmail: customer.email,
        items: [
          {
            productId: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
            quantity: 1,
          },
        ],
      })
      .expect(400);

    expect(placeOrder).not.toHaveBeenCalled();
  });

  it('rejects invalid order bodies', async () => {
    await request(app.getHttpServer())
      .post('/orders')
      .set('X-Customer-Email', customer.email)
      .send({})
      .expect(400);

    await request(app.getHttpServer())
      .post('/orders')
      .set('X-Customer-Email', customer.email)
      .send({ country: 'US', items: [] })
      .expect(400);

    await request(app.getHttpServer())
      .post('/orders')
      .set('X-Customer-Email', customer.email)
      .send({
        country: 'GB',
        items: [
          {
            productId: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
            quantity: 100,
          },
        ],
      })
      .expect(400);

    expect(placeOrder).not.toHaveBeenCalled();
  });

  it('returns the customer order list', async () => {
    await request(app.getHttpServer())
      .get('/orders')
      .set('X-Customer-Email', customer.email)
      .expect(200)
      .expect([]);

    expect(listOrders).toHaveBeenCalledWith(customer.id);
  });

  it('returns order details and status', async () => {
    await request(app.getHttpServer())
      .get(`/orders/${order.id}`)
      .set('X-Customer-Email', customer.email)
      .expect(200);

    expect(getOrder).toHaveBeenCalledWith(customer.id, order.id);

    await request(app.getHttpServer())
      .get(`/orders/${order.id}/status`)
      .set('X-Customer-Email', customer.email)
      .expect(200);

    expect(getOrderStatus).toHaveBeenCalledWith(customer.id, order.id);
  });

  it('returns 404 for a malformed order id', async () => {
    await request(app.getHttpServer())
      .get('/orders/not-a-uuid')
      .set('X-Customer-Email', customer.email)
      .expect(404);

    expect(getOrder).not.toHaveBeenCalled();
  });

  it('simulates a payment with a validated outcome', async () => {
    await request(app.getHttpServer())
      .post(`/orders/${order.id}/payments/simulate`)
      .set('X-Customer-Email', customer.email)
      .send({ outcome: 'success' })
      .expect(200);

    expect(simulatePayment).toHaveBeenCalledWith(
      customer.id,
      order.id,
      'success',
    );

    await request(app.getHttpServer())
      .post(`/orders/${order.id}/payments/simulate`)
      .set('X-Customer-Email', customer.email)
      .send({ outcome: 'maybe' })
      .expect(400);
  });

  it('requests a full refund', async () => {
    await request(app.getHttpServer())
      .post(`/orders/${order.id}/refunds`)
      .set('X-Customer-Email', customer.email)
      .expect(200);

    expect(refund).toHaveBeenCalledWith(customer.id, order.id);
  });
});
