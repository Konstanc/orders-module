import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Customer } from '../customers/customer.contract.js';
import { CurrentCustomer } from './current-customer.decorator.js';
import { CustomerIdentityGuard } from './customer-identity.guard.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { SimulatePaymentDto } from './dto/simulate-payment.dto.js';
import type {
  Order,
  OrderStatusResponse,
  OrderSummary,
} from './order.contract.js';
import { OrdersService } from './orders.service.js';

/** Invalid UUIDs in a path behave like an unknown order: both are 404. */
const orderIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('orders')
@UseGuards(CustomerIdentityGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  placeOrder(
    @CurrentCustomer() customer: Customer,
    @Body() body: CreateOrderDto,
  ): Promise<Order> {
    return this.ordersService.placeOrder(customer, body);
  }

  @Get()
  listOrders(@CurrentCustomer() customer: Customer): Promise<OrderSummary[]> {
    return this.ordersService.listOrders(customer.id);
  }

  @Get(':orderId')
  getOrder(
    @CurrentCustomer() customer: Customer,
    @Param('orderId', orderIdPipe) orderId: string,
  ): Promise<Order> {
    return this.ordersService.getOrder(customer.id, orderId);
  }

  @Get(':orderId/status')
  getOrderStatus(
    @CurrentCustomer() customer: Customer,
    @Param('orderId', orderIdPipe) orderId: string,
  ): Promise<OrderStatusResponse> {
    return this.ordersService.getOrderStatus(customer.id, orderId);
  }

  @Post(':orderId/payments/simulate')
  @HttpCode(HttpStatus.OK)
  simulatePayment(
    @CurrentCustomer() customer: Customer,
    @Param('orderId', orderIdPipe) orderId: string,
    @Body() body: SimulatePaymentDto,
  ): Promise<Order> {
    return this.ordersService.simulatePayment(
      customer.id,
      orderId,
      body.outcome,
    );
  }

  @Post(':orderId/refunds')
  @HttpCode(HttpStatus.OK)
  requestRefund(
    @CurrentCustomer() customer: Customer,
    @Param('orderId', orderIdPipe) orderId: string,
  ): Promise<Order> {
    return this.ordersService.refund(customer.id, orderId);
  }
}
