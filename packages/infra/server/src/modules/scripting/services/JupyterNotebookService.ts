import { ErrorCodes } from '@core/constants/error-codes';
import ApplicationError from '@shared/errors/ApplicationError';
import defaultNotebookTemplate from './templates/default-scripting-notebook.ipynb?raw';
import ovitoNotebookTemplate from './templates/ovito-usage-example.ipynb?raw';

interface ScriptingNotebookTemplateDocument extends Record<string, unknown> {
    cells: Record<string, unknown>[];
}

// The templates are built into the server, so no file has to sit beside it at run time. OVITO's example
// needs the package Jupyter's image has, which no kernel running in the browser (NOTEBOOK_KERNELS=browser,
// a local stack's client) can install.
const NOTEBOOK_TEMPLATES = [
    defaultNotebookTemplate,
    ...(process.env.NOTEBOOK_KERNELS === 'browser' ? [] : [ovitoNotebookTemplate])
];

const isRecord = (value: unknown): value is Record<string, unknown> => {
    return !!value && !Array.isArray(value) && typeof value === 'object';
};

const parseNotebookTemplate = (templateRaw: string): ScriptingNotebookTemplateDocument => {
    const parsedTemplate: unknown = JSON.parse(templateRaw);

    if (!isRecord(parsedTemplate) || !Array.isArray(parsedTemplate.cells) || !parsedTemplate.cells.every(isRecord)) {
        throw new ApplicationError(
            ErrorCodes.RESOURCE_LOAD_ERROR,
            'Notebook template content must be a valid notebook document',
            500
        );
    }

    return parsedTemplate as ScriptingNotebookTemplateDocument;
};

export class JupyterNotebookService {
    async resolveNotebookTemplateContent(): Promise<Record<string, unknown>> {
        const templates = NOTEBOOK_TEMPLATES.map(parseNotebookTemplate);
        const [baseNotebook, ...additionalNotebooks] = templates;

        return {
            ...baseNotebook,
            cells: [
                ...baseNotebook.cells,
                ...additionalNotebooks.flatMap((notebook) => notebook.cells)
            ]
        };
    }
}
