import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { VatModule } from '../vat/vat.module.js';
import { CustomerIdentityGuard } from './customer-identity.guard.js';
import { OrderEmailProcessor } from './order-email.processor.js';
import { OrderReconciliationService } from './order-reconciliation.service.js';
import { OrderTransitionsService } from './order-transitions.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { SimulatedEmailService } from './simulated-email.service.js';

@Module({
  imports: [CustomersModule, VatModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderTransitionsService,
    CustomerIdentityGuard,
    SimulatedEmailService,
    OrderEmailProcessor,
    OrderReconciliationService,
  ],
  exports: [OrdersService, OrderTransitionsService, OrderEmailProcessor],
})
export class OrdersModule {}
