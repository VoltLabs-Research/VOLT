import fs from 'node:fs/promises';
import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Param } from '@pollium/readable/http/params';
import { RawResponse } from '@pollium/readable/http/responses';
import {
    SYS_BUCKETS,
    USER_FILES_BASE_PATH,
    readFileMetadata,
    userFilePath
} from '@shared/services/FilesystemStorageService';
import type { SysBucket } from '@shared/services/FilesystemStorageService';

const SERVABLE_BUCKETS = new Set<string>(Object.values(SYS_BUCKETS));

const CACHE_CONTROL = 'public, max-age=31536000, immutable';

const notFound = (): RawResponse => new RawResponse('Not Found', 'text/plain; charset=utf-8', 404);

// Files the server keeps on its own disk (avatars), public by URL, as an <img> loads them.
export default class UserFileController extends BaseController {
    @Route({
        method: 'GET',
        path: `${USER_FILES_BASE_PATH}/:bucket/*`
    })
    async read(
        @Param('bucket') bucket: string,
        @Param('*') objectName: string
    ): Promise<RawResponse> {
        if (!SERVABLE_BUCKETS.has(bucket)) return notFound();

        let handle: fs.FileHandle;
        try {
            handle = await fs.open(userFilePath(bucket as SysBucket, objectName), 'r');
        } catch {
            return notFound();
        }

        const metadata = await readFileMetadata(bucket as SysBucket, objectName);

        return new RawResponse(handle.createReadStream(), metadata?.contentType ?? 'application/octet-stream', 200, { 'cache-control': CACHE_CONTROL });
    }
}
