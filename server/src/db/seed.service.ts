import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { type Database, DRIZZLE } from './database.constants.js';
import { seedDatabase } from './seed.js';

const migrationsFolder = fileURLToPath(
  new URL('../../drizzle', import.meta.url),
);

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.configService.get<string>('SEED_ON_STARTUP') !== 'true') {
      return;
    }

    await migrate(this.db, { migrationsFolder });

    const { customerCount, couponCount, productCount, priceListCount } =
      await seedDatabase(this.db);
    this.logger.log(
      `Seeded ${customerCount} customers, ${couponCount} discount coupons, ${productCount} products and ${priceListCount} prices.`,
    );
  }
}
