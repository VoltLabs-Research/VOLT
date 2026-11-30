import { Paginated } from '@pollium/readable/http/responses';
import type { Page } from '@pollium/readable/http/params';

export type { Page };

export const paginate = <T, Extra extends object = Record<never, never>>(
    [items, total]: [T[], number],
    page: Page,
    extra?: Extra
): Paginated<T, Extra> => new Paginated(items, page, total, extra);
