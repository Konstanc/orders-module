import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CustomersModule } from './customers/customers.module.js';
import { DatabaseModule } from './db/database.module.js';
import { ProductsModule } from './products/products.module.js';
import { VatModule } from './vat/vat.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    CustomersModule,
    ProductsModule,
    VatModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
