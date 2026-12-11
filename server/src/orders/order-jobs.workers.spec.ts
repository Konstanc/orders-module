import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { OrderEmailWorker, OrderExpiryWorker } from './order-jobs.workers.js';
import type { OrderEmailProcessor } from './order-email.processor.js';
import type { OrderTransitionsService } from './order-transitions.service.js';
import { TransientEmailError } from './simulated-email.service.js';

const orderId = '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01';

describe('order job workers', () => {
  it('reschedules an early expiry job in place with a relative delay', async () => {
    const expireOrder = vi.fn().mockResolvedValue({
      outcome: 'noop',
      remainingMs: 5_000,
    });
    const worker = new OrderExpiryWorker({
      expireOrder,
    } as unknown as OrderTransitionsService);
    const moveToDelayed = vi.fn().mockResolvedValue(undefined);
    const job = {
      data: { orderId },
      moveToDelayed,
    } as unknown as Job<{ orderId: string }>;

    const before = Date.now();

    await expect(worker.process(job, 'job-token')).rejects.toBeInstanceOf(
      DelayedError,
    );

    const [timestamp, token] = moveToDelayed.mock.calls[0] as [number, string];
    expect(timestamp).toBeGreaterThanOrEqual(before + 5_000);
    expect(timestamp).toBeLessThanOrEqual(Date.now() + 5_000);
    expect(token).toBe('job-token');
  });

  it('does not move an expiry job when the order already reached a terminal state', async () => {
    const expireOrder = vi.fn().mockResolvedValue({ outcome: 'expired' });
    const worker = new OrderExpiryWorker({
      expireOrder,
    } as unknown as OrderTransitionsService);
    const moveToDelayed = vi.fn();
    const job = {
      data: { orderId },
      moveToDelayed,
    } as unknown as Job<{ orderId: string }>;

    await expect(worker.process(job, 'job-token')).resolves.toBeUndefined();
    expect(moveToDelayed).not.toHaveBeenCalled();
  });

  it('retries transient email failures and stops on permanent ones', async () => {
    const processByOrderId = vi
      .fn()
      .mockResolvedValueOnce({
        outcome: 'transient',
        attempts: 1,
        error: 'Try again',
        finalAttempt: false,
      })
      .mockResolvedValueOnce({
        outcome: 'permanent',
        attempts: 1,
        error: 'Bad recipient',
      });
    const worker = new OrderEmailWorker({
      processByOrderId,
    } as unknown as OrderEmailProcessor);
    const job = {
      data: { orderId },
      attemptsMade: 0,
      opts: { attempts: 5 },
    } as unknown as Job<{ orderId: string }>;

    await expect(worker.process(job)).rejects.toBeInstanceOf(
      TransientEmailError,
    );
    await expect(worker.process(job)).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('completes the email job when the outbox row is already sent', async () => {
    const processByOrderId = vi
      .fn()
      .mockResolvedValue({ outcome: 'skipped', status: 'sent' });
    const worker = new OrderEmailWorker({
      processByOrderId,
    } as unknown as OrderEmailProcessor);
    const job = {
      data: { orderId },
      attemptsMade: 0,
      opts: { attempts: 5 },
    } as unknown as Job<{ orderId: string }>;

    await expect(worker.process(job)).resolves.toBeUndefined();
  });
});
