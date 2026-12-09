import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseModule, DRIZZLE, type Database } from './database.module.js';

describe('DatabaseModule', () => {
  let moduleRef: TestingModule | undefined;

  afterEach(async () => {
    await moduleRef?.close();
    moduleRef = undefined;
  });

  it('provides a Drizzle client', async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              DATABASE_URL:
                'postgresql://devuser:devpassword@localhost:5432/fena_db_test',
            }),
          ],
        }),
        DatabaseModule,
      ],
    }).compile();

    expect(moduleRef.get<Database>(DRIZZLE)).toBeDefined();
  });

  it('fails to start when DATABASE_URL is missing', async () => {
    const original = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      await expect(
        Test.createTestingModule({
          imports: [
            ConfigModule.forRoot({
              isGlobal: true,
              ignoreEnvFile: true,
            }),
            DatabaseModule,
          ],
        }).compile(),
      ).rejects.toThrow(/DATABASE_URL/);
    } finally {
      if (original !== undefined) {
        process.env.DATABASE_URL = original;
      }
    }
  });
});
