import { OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import Analysis from '@modules/analysis/models/Analysis';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import { ANALYSIS_LOG_EVENTS, analysisLogRoom, type AnalysisLogChunk } from '@modules/analysis/services/analysis-log-room';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@modules/socket/services/browser-channel';
import { TeamErrors } from '@volt/contracts/modules/team/errors';

interface SubscribePayload{
    analysisId: string;
    timestep: number;
    afterCursor?: string;
}

interface UnsubscribePayload{
    analysisId: string;
    timestep: number;
}

// A frame's execution log as it is written, for an analysis of the tab's selected team. A tab that
// already read the log up to a cursor gets what came after it first.
@BrowserChannel()
export default class AnalysisLogGateway extends BrowserGateway{
    @OnMessage(ANALYSIS_LOG_EVENTS.SUBSCRIBE)
    async subscribe(@Connection() connection: BrowserConnection, @Payload() payload: SubscribePayload): Promise<void>{
        const teamId = connection.data.currentTeamId;
        if (!connection.data.user || !teamId) throw TeamErrors.IdRequired();

        const analysis = await Analysis.findOneBy({ id: payload.analysisId });
        if (!analysis || analysis.team !== teamId) throw TeamErrors.MembershipForbidden();

        this.connections.join(connection, analysisLogRoom(payload.analysisId, payload.timestep));
        if (!payload.afterCursor) return;

        const replay = await analysisExecutionLogService.getFrameLog({
            analysisId: payload.analysisId,
            teamId,
            trajectoryId: analysis.trajectory,
            timestep: payload.timestep,
            afterCursor: payload.afterCursor
        });
        if (replay.segments.length === 0 && !replay.sealed) return;

        connection.send(ANALYSIS_LOG_EVENTS.CHUNK, {
            analysisId: replay.analysisId,
            timestep: replay.timestep,
            cursor: replay.nextCursor,
            segments: replay.segments,
            sealed: replay.sealed,
            status: replay.status,
            truncated: replay.truncated
        } satisfies AnalysisLogChunk);
    }

    @OnMessage(ANALYSIS_LOG_EVENTS.UNSUBSCRIBE)
    unsubscribe(@Connection() connection: BrowserConnection, @Payload() payload: UnsubscribePayload): void{
        this.connections.leave(connection, analysisLogRoom(payload.analysisId, payload.timestep));
    }
}
