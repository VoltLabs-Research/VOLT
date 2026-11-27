import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import BaseModel from '@shared/persistence/BaseModel';
import { ReferenceColumn } from '@shared/persistence/ReferenceColumn';
import User from '@modules/auth/models/User';

@Entity('teams')
// Named as TypeORM 0.3 named it. TypeORM 1.0 hashes a partial index's name differently, and
// without the name every existing database would drop and rebuild this index on boot.
@Index('IDX_c02e67bd622985433fe2f879b5', ['inviteCode'], {
    unique: true,
    where: '"inviteCode" IS NOT NULL'
})
export default class Team extends BaseModel{
    @Column('varchar')
    name!: string;

    @Column({
        type: 'varchar',
        nullable: true
    })
    description!: string | null;

    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'owner' })
    ownerRef?: User;

    @ReferenceColumn()
    owner!: string;

    @Column({
        type: 'varchar',
        nullable: true
    })
    inviteCode!: string | null;
}
