import { ILike, type FindOperator } from 'typeorm';

// A case-insensitive substring match. The text is escaped, so a % or _ a user types matches itself.
export const containsText = (text: string): FindOperator<string> => ILike(`%${text.replace(/[\\%_]/g, '\\$&')}%`);
