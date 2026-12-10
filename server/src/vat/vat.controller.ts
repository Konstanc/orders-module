import { Controller, Get } from '@nestjs/common';
import type { VatRate } from './vat.contract.js';
import { VatService } from './vat.service.js';

@Controller('vat')
export class VatController {
  constructor(private readonly vatService: VatService) {}

  @Get()
  findAll(): VatRate[] {
    return this.vatService.findAll();
  }
}
