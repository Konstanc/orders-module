import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { VatModule } from '../vat/vat.module.js';
import { CustomerIdentityGuard } from './customer-identity.guard.js';
import { NoopOrderJobs, ORDER_JOBS } from './order-jobs.js';
import { OrderTransitionsService } from './order-transitions.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [CustomersModule, VatModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderTransitionsService,
    CustomerIdentityGuard,
    NoopOrderJobs,
    { provide: ORDER_JOBS, useExisting: NoopOrderJobs },
  ],
  exports: [OrdersService, OrderTransitionsService, ORDER_JOBS],
})
export class OrdersModule {}
