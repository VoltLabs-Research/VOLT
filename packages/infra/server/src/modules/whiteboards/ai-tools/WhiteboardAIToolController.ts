import typia from 'typia';
import AIToolController from '@shared/ai/AIToolController';
import { AITool, AIToolAccess, BrowserAITool } from '@shared/ai/tool';
import type { AIToolScope } from '@shared/contracts/types/AiToolScope';
import { parsePagination } from '@pollium/readable/http/params';
import whiteboardService, { WHITEBOARD_PAGE } from '@modules/whiteboards/services/WhiteboardService';
import whiteboardFolderService from '@modules/whiteboards/services/WhiteboardFolderService';
import { EMPTY_WHITEBOARD_SCENE } from '@modules/whiteboards/contracts/whiteboard';
import type { WhiteboardScene } from '@modules/whiteboards/contracts/whiteboard';
import { text } from 'node:stream/consumers';
import type {
    CreateWhiteboardInput,
    DeleteWhiteboardFolderInput,
    DrawOnWhiteboardInput,
    ListWhiteboardsInput,
    MoveWhiteboardInput,
    UpdateWhiteboardInput,
    WhiteboardRefInput
} from '@volt/contracts/modules/whiteboards/ai-tools';
import { TeamArea } from '@volt/contracts/modules/team/access';

type StoredScene = WhiteboardScene & { files?: Record<string, unknown> };

export default class WhiteboardAIToolController extends AIToolController {
    @AITool({
        name: 'create_whiteboard',
        description: 'Create a new whiteboard.',
        parameters: typia.llm.parameters<CreateWhiteboardInput>(),
        validate: typia.createValidate<CreateWhiteboardInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Whiteboard,
        approval: false
    })
    createWhiteboard(input: CreateWhiteboardInput & AIToolScope) {
        return whiteboardService.createWhiteboard(input.teamId, input.userId, input);
    }

    @AITool({
        name: 'list_whiteboards',
        description: 'List all whiteboards in the team.',
        parameters: typia.llm.parameters<ListWhiteboardsInput>(),
        validate: typia.createValidate<ListWhiteboardsInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Whiteboard
    })
    async listWhiteboards(input: ListWhiteboardsInput & AIToolScope) {
        const { total, items: data } = await whiteboardService.listWhiteboards(input.teamId, { folderId: input.folderId }, parsePagination({
            page: input.page ?? 1,
            limit: input.limit ?? 50
        }, WHITEBOARD_PAGE));
        return {
            summary: `Found ${total} whiteboards.`,
            data
        };
    }

    @AITool({
        name: 'get_whiteboard',
        description: 'Get detailed information about a specific whiteboard.',
        parameters: typia.llm.parameters<WhiteboardRefInput>(),
        validate: typia.createValidate<WhiteboardRefInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Whiteboard
    })
    async getWhiteboard(input: WhiteboardRefInput & AIToolScope) {
        const whiteboard = await whiteboardService.getWhiteboard(input.teamId, input.whiteboardId);
        return {
            summary: `Retrieved whiteboard ${input.whiteboardId}.`,
            data: whiteboard
        };
    }

    @AITool({
        name: 'get_whiteboard_state',
        description: 'Read the full Excalidraw scene of a whiteboard (elements, appState and files).',
        parameters: typia.llm.parameters<WhiteboardRefInput>(),
        validate: typia.createValidate<WhiteboardRefInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Whiteboard
    })
    async getWhiteboardState(input: WhiteboardRefInput & AIToolScope) {
        const raw = await text(await whiteboardService.getWhiteboardState(input.teamId, input.whiteboardId));

        let scene: StoredScene;
        try {
            scene = JSON.parse(raw) as StoredScene;
        } catch {
            scene = EMPTY_WHITEBOARD_SCENE;
        }

        return {
            summary: `Whiteboard scene has ${scene.elements.length} element(s) at revision ${scene.revision}.`,
            data: {
                revision: scene.revision,
                elements: scene.elements,
                appState: scene.appState,
                files: scene.files ?? {}
            }
        };
    }

    @AITool({
        name: 'update_whiteboard',
        description: 'Update a whiteboard.',
        parameters: typia.llm.parameters<UpdateWhiteboardInput>(),
        validate: typia.createValidate<UpdateWhiteboardInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Whiteboard
    })
    updateWhiteboard(input: UpdateWhiteboardInput & AIToolScope) {
        return whiteboardService.updateWhiteboard(input.teamId, input.whiteboardId, input.userId, input);
    }

    @AITool({
        name: 'move_whiteboard',
        description: 'Move a whiteboard to a different folder.',
        parameters: typia.llm.parameters<MoveWhiteboardInput>(),
        validate: typia.createValidate<MoveWhiteboardInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Whiteboard
    })
    async moveWhiteboard(input: MoveWhiteboardInput & AIToolScope) {
        await whiteboardService.moveWhiteboard(input.teamId, input.whiteboardId, input.folderId);
        return {
            summary: `Moved whiteboard ${input.whiteboardId}.`,
            data: null
        };
    }

    @AITool({
        name: 'delete_whiteboard',
        description: 'Delete a whiteboard.',
        parameters: typia.llm.parameters<WhiteboardRefInput>(),
        validate: typia.createValidate<WhiteboardRefInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Whiteboard
    })
    async deleteWhiteboard(input: WhiteboardRefInput & AIToolScope) {
        await whiteboardService.deleteWhiteboard(input.teamId, input.whiteboardId, input.userId);
        return {
            summary: `Deleted whiteboard ${input.whiteboardId}.`,
            data: null
        };
    }

    @AITool({
        name: 'delete_whiteboard_folder',
        description: 'Delete a whiteboard folder.',
        parameters: typia.llm.parameters<DeleteWhiteboardFolderInput>(),
        validate: typia.createValidate<DeleteWhiteboardFolderInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Whiteboard
    })
    async deleteWhiteboardFolder(input: DeleteWhiteboardFolderInput & AIToolScope) {
        await whiteboardFolderService.deleteFolder(input.teamId, input.folderId, input.userId);
        return {
            summary: `Deleted whiteboard folder ${input.folderId}.`,
            data: null
        };
    }

    @BrowserAITool({
        name: 'draw_on_whiteboard',
        description: 'Draw actual content (boxes, text, arrows, lines, ellipses, diamonds) onto a '
            + 'whiteboard so the user sees the diagram appear live. Provide a list of high-level elements; '
            + 'connect shapes by giving them ids and binding arrows with start/end. Use this to build '
            + 'flowcharts, pipelines, mind maps and sketches — do not just create an empty board. '
            + 'Resolve the whiteboardId with create_whiteboard / list_whiteboards first.',
        parameters: typia.llm.parameters<DrawOnWhiteboardInput>(),
        validate: typia.createValidate<DrawOnWhiteboardInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Whiteboard,
        approval: false
    })
    drawOnWhiteboard(): void {}
}
