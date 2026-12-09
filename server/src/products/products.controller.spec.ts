import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

describe('ProductsController', () => {
  let app: INestApplication<App>;
  const findAll = vi.fn();

  beforeEach(async () => {
    findAll.mockReset().mockResolvedValue([]);

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [{ provide: ProductsService, useValue: { findAll } }],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('filters by default when availableOnly is omitted', async () => {
    await request(app.getHttpServer()).get('/products').expect(200).expect([]);

    expect(findAll).toHaveBeenCalledWith(true);
  });

  it('passes availableOnly=true to the service', async () => {
    await request(app.getHttpServer())
      .get('/products?availableOnly=true')
      .expect(200);

    expect(findAll).toHaveBeenCalledWith(true);
  });

  it('passes availableOnly=false to the service', async () => {
    await request(app.getHttpServer())
      .get('/products?availableOnly=false')
      .expect(200);

    expect(findAll).toHaveBeenCalledWith(false);
  });

  it('rejects an invalid availableOnly value', async () => {
    await request(app.getHttpServer())
      .get('/products?availableOnly=maybe')
      .expect(400);

    expect(findAll).not.toHaveBeenCalled();
  });
});
