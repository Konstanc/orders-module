import { Module } from '@nestjs/common';
import { NoopOrderJobs, ORDER_JOBS } from './order-jobs.js';
import { OrderTransitionsService } from './order-transitions.service.js';

@Module({
  providers: [
    OrderTransitionsService,
    NoopOrderJobs,
    { provide: ORDER_JOBS, useExisting: NoopOrderJobs },
  ],
  exports: [OrderTransitionsService, ORDER_JOBS],
})
export class OrdersModule {}
