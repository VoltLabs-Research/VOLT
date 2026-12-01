import { randomUUID } from 'node:crypto';

// This process, as the queue knows it. Every lease a worker slot takes is `<process>:<slot>`, so a
// process that starts again, or a peer on the same Postgres, can tell the leases of a process that
// is gone from those of one that still runs them.
export const QUEUE_WORKER_PROCESS_ID = randomUUID();

let slotSequence = 0;

export const nextQueueWorkerSlotId = (): string => `${QUEUE_WORKER_PROCESS_ID}:${++slotSequence}`;
