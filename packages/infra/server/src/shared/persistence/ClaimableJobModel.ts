import { Column } from 'typeorm';
import BaseModel from '@shared/persistence/BaseModel';

// The lifecycle columns every job a worker claims under a lease carries. Abstract and without
// @Entity, so TypeORM maps these columns into each subclass's own table, as it does BaseModel's.
export default abstract class ClaimableJobModel extends BaseModel{
    @Column({
        type: 'varchar',
        nullable: true
    })
    errorCode!: string | null;

    @Column({
        type: 'varchar',
        nullable: true
    })
    errorMessage!: string | null;

    @Column({
        type: Date,
        nullable: true
    })
    startedAt!: Date | null;

    @Column({
        type: Date,
        nullable: true
    })
    finishedAt!: Date | null;

    @Column({
        type: 'varchar',
        nullable: true
    })
    claimedBy!: string | null;

    @Column({
        type: Date,
        nullable: true
    })
    claimExpiresAt!: Date | null;
}
