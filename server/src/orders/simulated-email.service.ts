import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readOrderBackgroundConfig } from './order-background.config.js';

export type SimulatedEmailMessage = {
  to: string;
  subject: string;
  body: string;
};

/** Recoverable delivery failure; the outbox row stays pending. */
export class TransientEmailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransientEmailError';
  }
}

/** Terminal delivery failure; the outbox row becomes failed. */
export class PermanentEmailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentEmailError';
  }
}

/**
 * Marker that makes the simulated provider fail permanently. It is documented
 * in the README so the failed/UnrecoverableError path can be exercised without
 * changing the failure-rate configuration.
 */
export const PERMANENT_EMAIL_FAILURE_MARKER = 'permanent-failure';

/**
 * Local stand-in for a mail provider. It logs the rendered message instead of
 * sending it and can be configured to throw transient or permanent errors.
 */
@Injectable()
export class SimulatedEmailService {
  private readonly logger = new Logger(SimulatedEmailService.name);
  private readonly transientFailureRate: number;
  private readonly permanentFailureRate: number;

  constructor(configService: ConfigService) {
    const config = readOrderBackgroundConfig(configService);

    this.transientFailureRate = config.transientFailureRate;
    this.permanentFailureRate = config.permanentFailureRate;
  }

  send(message: SimulatedEmailMessage): void {
    if (
      message.to.toLowerCase().includes(PERMANENT_EMAIL_FAILURE_MARKER) ||
      Math.random() < this.permanentFailureRate
    ) {
      throw new PermanentEmailError(
        `Simulated permanent email failure for ${message.to}`,
      );
    }

    if (Math.random() < this.transientFailureRate) {
      throw new TransientEmailError(
        `Simulated transient email failure for ${message.to}`,
      );
    }

    this.logger.log(
      `[email] (simulated) To: ${message.to} Subject: ${message.subject}`,
    );
  }
}
