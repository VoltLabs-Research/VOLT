import type { tags } from 'typia';
import type { PageQuery } from '@pollium/readable-contracts/http';
import type { ScriptingNotebookContainerResources, ScriptingNotebookScope } from './domain';

export interface CreateScriptingNotebookInput{
    title?: string;
    // A connected cluster of the team's when absent.
    teamClusterId?: string;
}

export interface UpdateScriptingNotebookInput{
    // Trimmed by the server, so a title of only whitespace would be empty.
    title?: string & tags.Pattern<'\\S'>;
    teamClusterId?: string;
    containerResources?: ScriptingNotebookContainerResources;
}

export interface CreateScriptingJupyterSessionInput{
    notebookId?: string;
    trajectoryId?: string;
    teamClusterId?: string;
}

export interface NotebookListQuery extends PageQuery{
    trajectoryId?: string;
    scope?: ScriptingNotebookScope;
}
