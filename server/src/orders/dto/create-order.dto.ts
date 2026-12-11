import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  CreateOrderItemRequest,
  CreateOrderRequest,
} from '../order.contract.js';
import type { CountryCode } from '../../common/country.contract.js';

export class CreateOrderItemDto implements CreateOrderItemRequest {
  @IsUUID()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(99)
  quantity: number;
}

export class CreateOrderDto implements CreateOrderRequest {
  @IsIn(['GB', 'IE'])
  country: CountryCode;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  couponCode?: string;
}
