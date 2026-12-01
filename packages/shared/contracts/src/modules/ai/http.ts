import type { tags } from 'typia';

export interface CreateAIConversationInput{
    title?: string & tags.MaxLength<160>;
}

export interface UpdateAIConversationInput{
    // The server trims the title: one of only whitespace would be saved empty.
    title?: string & tags.Pattern<'\\S'> & tags.MaxLength<160>;
    isArchived?: boolean;
}
