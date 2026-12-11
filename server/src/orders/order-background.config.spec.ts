import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_ORDER_EMAIL_BACKOFF_MS,
  DEFAULT_ORDER_EMAIL_MAX_ATTEMPTS,
  DEFAULT_ORDER_RECONCILIATION_BATCH_SIZE,
  DEFAULT_ORDER_RECONCILIATION_INTERVAL_MS,
  parseBooleanFlag,
  parsePositiveInteger,
  parseRate,
  readOrderBackgroundConfig,
} from './order-background.config.js';

describe('order background config', () => {
  it('parses boolean flags and falls back for invalid values', () => {
    expect(parseBooleanFlag('true', false)).toBe(true);
    expect(parseBooleanFlag('OFF', true)).toBe(false);
    expect(parseBooleanFlag('maybe', true)).toBe(true);
    expect(parseBooleanFlag(undefined, false)).toBe(false);
  });

  it('accepts only positive integers within range', () => {
    expect(parsePositiveInteger('10', 5)).toBe(10);
    expect(parsePositiveInteger('0', 5)).toBe(5);
    expect(parsePositiveInteger('-1', 5)).toBe(5);
    expect(parsePositiveInteger('nope', 5)).toBe(5);
    expect(parsePositiveInteger('0', 5, { minimum: 0 })).toBe(0);
  });

  it('accepts probabilities between zero and one only', () => {
    expect(parseRate('0.25')).toBe(0.25);
    expect(parseRate('1')).toBe(1);
    expect(parseRate('1.1')).toBe(0);
    expect(parseRate('-0.1')).toBe(0);
    expect(parseRate(undefined, 0.5)).toBe(0.5);
  });

  it('reads the documented defaults when values are missing or invalid', () => {
    const config = readOrderBackgroundConfig(
      new ConfigService({
        BACKGROUND_JOBS_ENABLED: 'not-a-flag',
        ORDER_RECONCILIATION_INTERVAL_MS: '0',
        ORDER_RECONCILIATION_BATCH_SIZE: '-2',
        ORDER_EMAIL_MAX_ATTEMPTS: '0',
        ORDER_EMAIL_BACKOFF_MS: 'bad',
        EMAIL_SIMULATION_FAILURE_RATE: '2',
      }),
    );

    expect(config.jobsEnabled).toBe(true);
    expect(config.reconciliationEnabled).toBe(true);
    expect(config.reconciliationIntervalMs).toBe(
      DEFAULT_ORDER_RECONCILIATION_INTERVAL_MS,
    );
    expect(config.reconciliationBatchSize).toBe(
      DEFAULT_ORDER_RECONCILIATION_BATCH_SIZE,
    );
    expect(config.emailMaxAttempts).toBe(DEFAULT_ORDER_EMAIL_MAX_ATTEMPTS);
    expect(config.emailBackoffMs).toBe(DEFAULT_ORDER_EMAIL_BACKOFF_MS);
    expect(config.transientFailureRate).toBe(0);
  });
});
