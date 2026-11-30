import { Not } from 'typeorm';
import Session from '@modules/session/models/Session';
import { parseUserAgent } from '@volt/contracts/modules/session/user-agent';
import { SessionErrors } from '@volt/contracts/modules/session/errors';

const toSessionView = (entity: Session, currentToken?: string) => {
    const ua = parseUserAgent(entity.userAgent ?? '');
    return {
        _id: entity.id,
        user: entity.user,
        userAgent: entity.userAgent,
        ip: entity.ip,
        isActive: entity.isActive,
        lastActivity: entity.lastActivity,
        action: entity.action,
        success: entity.success,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
        isCurrent: Boolean(currentToken && entity.token === currentToken),
        browser: ua.browser,
        os: ua.os,
        isMobile: ua.isMobile
    };
};

class SessionService{
    async getActiveSessions(userId: string, currentToken?: string){
        const sessions = await Session.find({
            where: {
                user: userId,
                isActive: true
            },
            order: { lastActivity: 'DESC' }
        });
        return sessions.map((session) => toSessionView(session, currentToken));
    }

    async getLoginActivity(userId: string, limit = 20){
        const sessions = await Session.find({
            where: { user: userId },
            order: { createdAt: 'DESC' },
            take: limit
        });
        return { activities: sessions.map((session) => toSessionView(session)) };
    }

    async revokeSession(sessionId: string, userId: string): Promise<void>{
        const session = await Session.findOneBy({ id: sessionId });
        if(!session){
            throw SessionErrors.NotFound();
        }

        if(session.user !== userId){
            throw SessionErrors.RevokeForbidden();
        }

        await Object.assign(session, { isActive: false }).save();
    }

    // A secret key has no session row, so ending its "session" changes nothing.
    async endSession(token: string): Promise<void>{
        await Session.update({
            token,
            isActive: true
        }, { isActive: false });
    }

    async revokeAllSessions(userId: string, currentToken: string): Promise<{ revokedCount: number }>{
        const result = await Session.update(
            {
                user: userId,
                token: Not(currentToken),
                isActive: true
            },
            { isActive: false }
        );

        return { revokedCount: result.affected ?? 0 };
    }
}

export default new SessionService();
