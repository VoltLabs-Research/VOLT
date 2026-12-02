import { Paginated } from '@pollium/readable/http/responses';
import type { Page } from '@pollium/readable/http/params';
import type { FindManyOptions, FindOptionsWhere, ObjectLiteral, Repository } from 'typeorm';

export type { Page };

export const paginate = <T, Extra extends object = Record<never, never>>(
    [items, total]: [T[], number],
    page: Page,
    extra?: Extra
): Paginated<T, Extra> => new Paginated(items, page, total, extra);

/**
 * A page of a model's rows and how many rows the filter matches. TypeORM 1.x counts a findAndCount that
 * has a `select` and a page by the distinct concatenation of the selected columns instead of the
 * primary key, so lists with a selected relation reported a wrong total, 0 once a selected column
 * was null, and the web app stopped loading more. The count here is the filter's alone.
 */
export const findPage = async <Entity extends ObjectLiteral>(
    repository: Repository<Entity>,
    options: FindManyOptions<Entity> & { where: FindOptionsWhere<Entity> | FindOptionsWhere<Entity>[] },
    page: Page
): Promise<[Entity[], number]> => Promise.all([
    repository.find({
        ...options,
        skip: page.offset,
        take: page.limit
    }),
    repository.count({ where: options.where })
]);
