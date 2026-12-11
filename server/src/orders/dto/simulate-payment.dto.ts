import { IsIn } from 'class-validator';
import type { SimulatePaymentRequest } from '../order.contract.js';

export class SimulatePaymentDto implements SimulatePaymentRequest {
  @IsIn(['success', 'failure'])
  outcome: SimulatePaymentRequest['outcome'];
}
