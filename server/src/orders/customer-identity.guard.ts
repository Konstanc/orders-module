import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Customer } from '../customers/customer.contract.js';
import { CustomersService } from '../customers/customers.service.js';

export const CUSTOMER_EMAIL_HEADER = 'x-customer-email';

export type CustomerRequest = Request & { customer?: Customer };

/**
 * Demo-only identity: the email header identifies the customer. This is not
 * authentication and must not be used for real access control.
 */
@Injectable()
export class CustomerIdentityGuard implements CanActivate {
  constructor(private readonly customersService: CustomersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CustomerRequest>();
    const header = request.headers[CUSTOMER_EMAIL_HEADER];

    if (typeof header !== 'string' || header.trim() === '') {
      throw new UnauthorizedException('X-Customer-Email header is required');
    }

    const customer = await this.customersService.findByEmail(header);

    if (!customer) {
      throw new UnauthorizedException(
        'No customer found for the X-Customer-Email header',
      );
    }

    request.customer = customer;
    return true;
  }
}
