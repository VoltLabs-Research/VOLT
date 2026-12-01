import type { tags } from 'typia';

// The team's activity, or only the signed-in user's.
export type DailyActivityScope = 'team' | 'self';

export interface DailyActivityQuery{
    // How many days back, ending today.
    range?: number & tags.Type<'uint32'> & tags.Minimum<1>;
    scope?: DailyActivityScope;
}
