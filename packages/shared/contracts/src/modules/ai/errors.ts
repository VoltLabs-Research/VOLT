import { defineErrors } from '@pollium/readable-contracts/errors';

export const AIErrors = defineErrors({
    domain: 'AI',
    causes: {
        ApprovalNotFound: 404,
        ConversationNotFound: 404,
        ConversationNotJoined: 409,
        ConversationNothingToCompact: 409,
        IntegrationNotConfigured: 400,
        MessageExists: 409,
        ProviderUnavailable: 400,
        ToolNotFound: 404,
        TurnInProgress: 409,
        TurnMalformed: 400
    }
});
