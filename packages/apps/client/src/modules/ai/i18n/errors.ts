import { copyFor } from '@pollium/readable-react/errors/copy';
import { AIErrors } from '@volt/contracts/modules/ai/errors';

/** What the AI endpoints and the chat socket say when they refuse; the codes every endpoint answers are the app's. */
export const aiCopy = copyFor(AIErrors, {
    ApprovalNotFound: 'That request was already answered.',
    ConversationNotFound: 'This conversation no longer exists.',
    ConversationNotJoined: 'Still connecting to this conversation. Try again in a moment.',
    ConversationNothingToCompact: 'This conversation is already as short as it can be.',
    IntegrationNotConfigured: 'No AI provider is set up for this team yet. Add one in the team settings.',
    MessageExists: 'That message was already sent.',
    ProviderUnavailable: 'That model is not available to this team. Pick another one.',
    ToolNotFound: 'Volt AI asked for a tool this app does not have.',
    TurnInProgress: 'Volt AI is still answering in this conversation.',
    TurnMalformed: 'That message could not be sent. Try again.'
});
