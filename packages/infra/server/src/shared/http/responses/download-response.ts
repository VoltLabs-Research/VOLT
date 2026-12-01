import { download } from '@pollium/readable/http/download';
import { ExportType } from '@shared/persistence/persistence';
import { toCsvContent } from '@shared/http/responses/ExportFileResponse';
import type { RawResponse } from '@pollium/readable/http/responses';
import type { Readable } from 'node:stream';

interface StreamResponseParams {
    stream: Readable;
    contentType: string;
    filename?: string;
    disposition?: 'attachment' | 'inline';
    contentLength?: number;
    cacheControl?: string;
    extraHeaders?: Record<string, string>;
}

interface SerializedDownloadResponseParams {
    filename: string;
    format: ExportType;
    rows: Record<string, unknown>[];
    columns?: string[];
}

export const sanitizeDownloadName = (value: string, fallback = 'export'): string => {
    const normalizedValue = String(value || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '');

    return normalizedValue || fallback;
};

// A file answer: Content-Disposition only when it has a name, attachment unless said otherwise.
export const createDownloadStreamResponse = ({
    stream,
    contentType,
    filename,
    disposition = 'attachment',
    contentLength,
    cacheControl,
    extraHeaders
}: StreamResponseParams): RawResponse => download(stream, {
    contentType,
    ...(filename === undefined ? {} : {
        filename,
        disposition
    }),
    ...(contentLength === undefined ? {} : { length: contentLength }),
    ...(cacheControl === undefined ? {} : { cache: cacheControl }),
    ...(extraHeaders === undefined ? {} : { headers: extraHeaders })
});

export const createSerializedDownloadResponse = ({
    filename,
    format,
    rows,
    columns
}: SerializedDownloadResponseParams): RawResponse => {
    if (format === ExportType.Csv) {
        return download(toCsvContent(rows, columns), {
            filename: `${filename}.csv`,
            contentType: 'text/csv; charset=utf-8'
        });
    }

    return download(JSON.stringify(rows, null, 2), {
        filename: `${filename}.json`,
        contentType: 'application/json; charset=utf-8'
    });
};
