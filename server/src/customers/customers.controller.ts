import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import type { Customer } from './customer.contract.js';
import { CustomersService } from './customers.service.js';

type LoginBody = {
  email?: unknown;
};

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  /**
   * Demo sign-in: the email alone identifies the customer. There is no
   * password or session, so this must not be used as real authentication.
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: LoginBody): Promise<Customer> {
    const email = body?.email;

    if (typeof email !== 'string' || email.trim() === '') {
      throw new BadRequestException('email must be a non-empty string');
    }

    const customer = await this.customersService.findByEmail(email);

    if (!customer) {
      throw new UnauthorizedException('No customer found with that email');
    }

    return customer;
  }
}
