import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CustomersModule } from './customers/customers.module.js';
import { DatabaseModule } from './db/database.module.js';
import { OrdersJobsModule } from './orders/orders-jobs.module.js';
import { ProductsModule } from './products/products.module.js';
import { VatModule } from './vat/vat.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Owns the orders feature wiring (services, reconciliation, controllers)
    // and, when enabled, the BullMQ queues and workers. It reads
    // BACKGROUND_JOBS_ENABLED after ConfigModule has loaded `.env`.
    OrdersJobsModule.register(),
    DatabaseModule,
    CustomersModule,
    ProductsModule,
    VatModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
