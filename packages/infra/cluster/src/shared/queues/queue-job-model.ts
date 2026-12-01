import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { JSON_COLUMN_TYPE, TIMESTAMP_COLUMN_TYPE } from '@shared/persistence/column-types';
import type { JsonObject } from '@shared/contracts/types/json';

const QUEUE_JOB_STATES = ['waiting', 'delayed', 'active', 'completed', 'failed'] as const;

export type QueueJobState = typeof QUEUE_JOB_STATES[number];

@Entity('queue_jobs')
@Index(['queue', 'state', 'runAt'])
@Index(['state', 'lockedUntil'])
@Index(['jobKey'])
// Named as TypeORM 0.3 named it. TypeORM 1.0 hashes a partial index's name differently, and
// without the name every existing database would drop and rebuild this index on boot.
@Index('IDX_7c59f4eb331b344b521824523d', ['queue', 'jobKey'], {
    unique: true,
    where: `state IN ('waiting', 'delayed', 'active')`
})
export class QueueJob {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column('varchar', { length: 64 })
    queue!: string;

    @Column('varchar', { length: 256 })
    jobKey!: string;

    @Column({ type: JSON_COLUMN_TYPE })
    payload!: JsonObject;

    @Column('varchar', {
        length: 16,
        default: 'waiting'
    })
    state!: QueueJobState;

    @Column('int', { default: 0 })
    attemptsMade!: number;

    @Column('int', { default: 1 })
    maxAttempts!: number;

    @Column('varchar', {
        length: 32,
        nullable: true
    })
    backoffType!: string | null;

    @Column('int', { nullable: true })
    backoffDelayMs!: number | null;

    @Column('int', { default: 0 })
    stalledCount!: number;

    @Column({ type: TIMESTAMP_COLUMN_TYPE })
    runAt!: Date;

    @Column({
        type: TIMESTAMP_COLUMN_TYPE,
        nullable: true
    })
    lockedUntil!: Date | null;

    // `<worker process id>:<slot>` (queue-worker-process.ts).
    @Column('varchar', {
        length: 64,
        nullable: true
    })
    lockedBy!: string | null;

    @Column('text', { nullable: true })
    failedReason!: string | null;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;
}
