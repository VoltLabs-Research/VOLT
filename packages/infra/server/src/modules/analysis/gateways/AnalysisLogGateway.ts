import { OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import Analysis from '@modules/analysis/models/Analysis';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import { ANALYSIS_LOG_EVENTS, analysisLogRoom, type AnalysisLogChunk } from '@modules/analysis/services/analysis-log-room';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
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

// A frame's execution log as it is written, for an analysis of the tab's selected team. A tab first
// gets what came after the cursor it read up to, or the whole log when it read none.
@BrowserChannel()
export default class AnalysisLogGateway extends BrowserGateway{
    @OnMessage(ANALYSIS_LOG_EVENTS.SUBSCRIBE)
    async subscribe(@Connection() connection: BrowserConnection, @Payload() payload: SubscribePayload): Promise<void>{
        const teamId = connection.data.currentTeamId;
        if (!connection.data.user || !teamId) throw TeamErrors.IdRequired();

        const analysis = await Analysis.findOneBy({ id: payload.analysisId });
        if (!analysis || analysis.team !== teamId) throw TeamErrors.MembershipForbidden();

        // A tab that read nothing yet, as one whose frame was still queued, gets the log from its start.
        await analysisExecutionLogService.followFrameLog({
            analysisId: payload.analysisId,
            teamId,
            trajectoryId: analysis.trajectory,
            timestep: payload.timestep,
            afterCursor: payload.afterCursor
        }, (replay) => {
            this.connections.join(connection, analysisLogRoom(payload.analysisId, payload.timestep));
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
        });
    }

    @OnMessage(ANALYSIS_LOG_EVENTS.UNSUBSCRIBE)
    unsubscribe(@Connection() connection: BrowserConnection, @Payload() payload: UnsubscribePayload): void{
        this.connections.leave(connection, analysisLogRoom(payload.analysisId, payload.timestep));
    }
}
