import { BaseEntity, Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
import { JsonColumn } from '@pollium/readable/database/models';

@Entity('domain_event_spool')
@Index(['createdAt'])
export default class DomainEventSpoolEntry extends BaseEntity {
    @PrimaryColumn('varchar', { length: 64 })
    id!: string;

    @Column('varchar', { length: 128 })
    name!: string;

    @JsonColumn()
    payload!: Record<string, unknown>;

    @CreateDateColumn()
    createdAt!: Date;
}
