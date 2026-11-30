import { In } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import AIConversation from '@modules/ai/models/AIConversation';
import AIMessage from '@modules/ai/models/AIMessage';

// Messages first: they point at their conversation.
export const deleteConversations = async (filter: FindOptionsWhere<AIConversation>): Promise<void> => {
    const conversations = await AIConversation.find({
        where: filter,
        select: { id: true }
    });

    if(conversations.length === 0){
        return;
    }

    await AIMessage.delete({ conversationId: In(conversations.map((conversation) => conversation.id)) });
    await AIConversation.delete(filter);
};
