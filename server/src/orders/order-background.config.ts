import type { ConfigService } from '@nestjs/config';

export const DEFAULT_ORDER_EMAIL_MAX_ATTEMPTS = 5;
export const DEFAULT_ORDER_EMAIL_BACKOFF_MS = 5_000;
export const DEFAULT_ORDER_RECONCILIATION_INTERVAL_MS = 30_000;
export const DEFAULT_ORDER_RECONCILIATION_BATCH_SIZE = 100;
export const DEFAULT_ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS = 24;
export const DEFAULT_ORDER_OUTBOX_BATCH_SIZE = 100;

export type OrderBackgroundConfig = {
  jobsEnabled: boolean;
  reconciliationEnabled: boolean;
  reconciliationIntervalMs: number;
  reconciliationBatchSize: number;
  confirmationRepairWindowHours: number;
  outboxBatchSize: number;
  emailMaxAttempts: number;
  emailBackoffMs: number;
  transientFailureRate: number;
  permanentFailureRate: number;
};

/** Parses a boolean env flag, falling back when the value is absent/invalid. */
export function parseBooleanFlag(
  value: string | undefined,
  fallback: boolean,
): boolean {
  if (value === undefined) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();

  if (['true', '1', 'yes', 'on'].includes(normalized)) {
    return true;
  }

  if (['false', '0', 'no', 'off'].includes(normalized)) {
    return false;
  }

  return fallback;
}

/** Parses a positive integer, falling back when missing or outside the range. */
export function parsePositiveInteger(
  value: string | undefined,
  fallback: number,
  options: { minimum?: number; maximum?: number } = {},
): number {
  const parsed = Number(value);
  const minimum = options.minimum ?? 1;
  const maximum = options.maximum ?? Number.MAX_SAFE_INTEGER;

  return Number.isInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : fallback;
}

/** Parses a probability in the inclusive 0..1 range. */
export function parseRate(value: string | undefined, fallback = 0): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1
    ? parsed
    : fallback;
}

/**
 * Reads every orders background setting once at construction time. Invalid
 * values fall back to the documented defaults instead of preventing boot.
 */
export function readOrderBackgroundConfig(
  configService: ConfigService,
): OrderBackgroundConfig {
  const get = (key: string): string | undefined =>
    configService.get<string>(key);

  return {
    jobsEnabled: parseBooleanFlag(get('BACKGROUND_JOBS_ENABLED'), true),
    reconciliationEnabled: parseBooleanFlag(
      get('ORDER_RECONCILIATION_ENABLED'),
      true,
    ),
    reconciliationIntervalMs: parsePositiveInteger(
      get('ORDER_RECONCILIATION_INTERVAL_MS'),
      DEFAULT_ORDER_RECONCILIATION_INTERVAL_MS,
    ),
    reconciliationBatchSize: parsePositiveInteger(
      get('ORDER_RECONCILIATION_BATCH_SIZE'),
      DEFAULT_ORDER_RECONCILIATION_BATCH_SIZE,
    ),
    confirmationRepairWindowHours: parsePositiveInteger(
      get('ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS'),
      DEFAULT_ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS,
    ),
    outboxBatchSize: parsePositiveInteger(
      get('ORDER_OUTBOX_BATCH_SIZE'),
      DEFAULT_ORDER_OUTBOX_BATCH_SIZE,
    ),
    emailMaxAttempts: parsePositiveInteger(
      get('ORDER_EMAIL_MAX_ATTEMPTS'),
      DEFAULT_ORDER_EMAIL_MAX_ATTEMPTS,
    ),
    // Zero backoff is valid: retries happen on the next sweep/job attempt.
    emailBackoffMs: parsePositiveInteger(
      get('ORDER_EMAIL_BACKOFF_MS'),
      DEFAULT_ORDER_EMAIL_BACKOFF_MS,
      { minimum: 0 },
    ),
    transientFailureRate: parseRate(get('EMAIL_SIMULATION_FAILURE_RATE')),
    permanentFailureRate: parseRate(
      get('EMAIL_SIMULATION_PERMANENT_FAILURE_RATE'),
    ),
  };
}
