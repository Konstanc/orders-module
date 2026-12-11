import { ConfigService } from '@nestjs/config';
import {
  PERMANENT_EMAIL_FAILURE_MARKER,
  PermanentEmailError,
  SimulatedEmailService,
  TransientEmailError,
} from './simulated-email.service.js';

function service(
  overrides: Record<string, string> = {},
): SimulatedEmailService {
  return new SimulatedEmailService(new ConfigService(overrides));
}

const message = {
  to: 'customer@example.com',
  subject: 'Order confirmed',
  body: 'Thanks',
};

describe('SimulatedEmailService', () => {
  it('succeeds by default', () => {
    expect(() => service().send(message)).not.toThrow();
  });

  it('simulates a transient failure', () => {
    expect(() =>
      service({ EMAIL_SIMULATION_FAILURE_RATE: '1' }).send(message),
    ).toThrow(TransientEmailError);
  });

  it('simulates a permanent failure by rate', () => {
    expect(() =>
      service({ EMAIL_SIMULATION_PERMANENT_FAILURE_RATE: '1' }).send(message),
    ).toThrow(PermanentEmailError);
  });

  it('simulates a permanent failure for the documented marker', () => {
    expect(() =>
      service().send({
        ...message,
        to: `bounce+${PERMANENT_EMAIL_FAILURE_MARKER}@example.com`,
      }),
    ).toThrow(PermanentEmailError);
  });
});
