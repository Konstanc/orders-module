import type { ConfigService } from '@nestjs/config';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './database.module.js';
import { seedDatabase } from './seed.js';
import { SeedService } from './seed.service.js';

vi.mock('./seed.js', () => ({
  seedDatabase: vi.fn(),
}));

vi.mock('drizzle-orm/node-postgres/migrator', () => ({
  migrate: vi.fn(),
}));

describe('SeedService', () => {
  const db = {} as Database;

  function createService(seedOnStartup?: string): SeedService {
    const configService = {
      get: vi.fn().mockReturnValue(seedOnStartup),
    } as unknown as ConfigService;

    return new SeedService(db, configService);
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not migrate or seed when SEED_ON_STARTUP is not enabled', async () => {
    await createService(undefined).onApplicationBootstrap();
    await createService('false').onApplicationBootstrap();

    expect(migrate).not.toHaveBeenCalled();
    expect(seedDatabase).not.toHaveBeenCalled();
  });

  it('migrates and then seeds when SEED_ON_STARTUP is true', async () => {
    vi.mocked(seedDatabase).mockResolvedValue({
      customerCount: 2,
      couponCount: 3,
      productCount: 8,
      priceListCount: 8,
    });

    await createService('true').onApplicationBootstrap();

    expect(migrate).toHaveBeenCalledWith(db, expect.any(Object));
    expect(seedDatabase).toHaveBeenCalledWith(db);
    expect(vi.mocked(migrate).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(seedDatabase).mock.invocationCallOrder[0],
    );
  });
});
