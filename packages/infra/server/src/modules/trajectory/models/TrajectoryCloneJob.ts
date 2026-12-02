import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import ClaimableJobModel from '@shared/persistence/ClaimableJobModel';
import { ReferenceColumn } from '@shared/persistence/ReferenceColumn';
import Team from '@modules/team/models/Team';
import { TrajectoryCloneJobState } from '@modules/trajectory/contracts/trajectory-clone-job';
import type { TrajectoryCloneJobStats } from '@modules/trajectory/contracts/trajectory-clone-job';

@Entity('trajectory_clone_jobs')
@Index(['team'])
@Index(['sourceTrajectoryId'])
@Index(['destinationTrajectoryId'])
@Index(['destinationClusterId'])
@Index(['requestedBy'])
@Index(['team', 'state', 'updatedAt'])
@Index(['destinationTrajectoryId', 'state'])
export default class TrajectoryCloneJob extends ClaimableJobModel{
    @ManyToOne(() => Team, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'team' })
    teamRef?: Team;

    @ReferenceColumn()
    team!: string;

    @Column('varchar')
    sourceTrajectoryId!: string;

    @Column('varchar')
    destinationTrajectoryId!: string;

    @Column({
        type: 'varchar',
        nullable: true
    })
    sourceClusterId!: string | null;

    @Column('varchar')
    destinationClusterId!: string;

    @Column({
        type: 'simple-enum',
        enum: TrajectoryCloneJobState,
        default: TrajectoryCloneJobState.Queued
    })
    state!: TrajectoryCloneJobState;

    @Column({
        type: 'simple-json',
        default: '{"totalFrames":0,"copiedFrames":0,"copiedBytes":0}'
    })
    stats!: TrajectoryCloneJobStats;

    @Column('varchar')
    requestedBy!: string;
}
