import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseBoolPipe,
  Query,
} from '@nestjs/common';
import {
  type ProductWithPrices,
  ProductsService,
} from './products.service.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(
    @Query('availableOnly', new DefaultValuePipe(true), ParseBoolPipe)
    availableOnly: boolean,
  ): Promise<ProductWithPrices[]> {
    return this.productsService.findAll(availableOnly);
  }
}
