import pg from 'pg';

// Postgres fills `timestamp` columns (createdAt, updatedAt and every CURRENT_TIMESTAMP default) in UTC,
// while node-postgres writes and reads that type in the process's local time. On a host whose clock is
// not UTC every such date was shifted by the offset ("created in about 3 hours"), and a date VOLT wrote
// did not compare with one Postgres wrote. Both directions are UTC; `timestamptz` is unaffected.
pg.defaults.parseInputDatesAsUTC = true;
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (value: string) => new Date(`${value.replace(' ', 'T')}Z`));
