import type { tags } from 'typia';

export interface LoginActivityQuery{
    // The most recent attempts to answer.
    limit?: number & tags.Type<'uint32'> & tags.Minimum<1>;
}
