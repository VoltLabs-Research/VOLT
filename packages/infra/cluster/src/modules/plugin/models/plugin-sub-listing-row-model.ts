import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BIG_INTEGER_NUMBER_COLUMN, JSON_COLUMN_TYPE, jsonColumnDefault } from '@shared/persistence/column-types';
import type { JsonObject } from '@shared/contracts/types/json';

@Entity('plugin_sub_listing_rows')
@Index(['analysis', 'exposureId', 'timestep', 'subListingName'])
@Index(['analysis'])
export class PluginSubListingRow {
    @PrimaryColumn('varchar')
    _id!: string;

    @Column('varchar')
    analysis!: string;

    @Column('varchar')
    exposureId!: string;

    @Column(BIG_INTEGER_NUMBER_COLUMN)
    timestep!: number;

    @Column('varchar')
    subListingName!: string;

    @Column({
        type: JSON_COLUMN_TYPE,
        default: jsonColumnDefault('{}')
    })
    row!: JsonObject;
}

export const buildPluginSubListingRowId = (
    analysis: string,
    exposureId: string,
    timestep: number,
    subListingName: string,
    index: number
): string => `${analysis}:${exposureId}:${timestep}:${subListingName}:${index}`;

