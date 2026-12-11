import {
  createParamDecorator,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Customer } from '../customers/customer.contract.js';

/** Reads the customer resolved by `CustomerIdentityGuard`. */
export const CurrentCustomer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Customer => {
    const request = context.switchToHttp().getRequest<{
      customer?: Customer;
    }>();

    if (!request.customer) {
      throw new UnauthorizedException('Customer identity is missing');
    }

    return request.customer;
  },
);
