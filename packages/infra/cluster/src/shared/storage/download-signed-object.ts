import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import type { ClusterObjectStore } from '@shared/contracts/types/cluster-object-store';

interface DownloadSignedObjectInput {
    objectStore: ClusterObjectStore;
    ownerClusterId: string;
    bucket: string;
    objectKey: string;
    directory: string;
    extension: string;
}

export interface SignedObjectFile {
    filePath: string;
    // True when the local copy already matched the object and nothing was downloaded.
    reused: boolean;
}

// Keeps a local copy of an object next to the signature it had, and downloads it again only when
// the object store reports a different one.
export const downloadSignedObject = async (input: DownloadSignedObjectInput): Promise<SignedObjectFile> => {
    const { objectStore, ownerClusterId, bucket, objectKey } = input;
    await fs.mkdir(input.directory, { recursive: true });
    const cacheId = createHash('sha256').update(`${ownerClusterId}::${objectKey}`).digest('hex');
    const filePath = path.join(input.directory, `${cacheId}${input.extension}`);
    const signaturePath = `${filePath}.signature`;

    const head = await objectStore.head(ownerClusterId, bucket, objectKey);
    const signature = head.etag
        ?? `${head.contentLength ?? 0}:${head.lastModified?.getTime() ?? 0}`;

    try {
        const [existingSignature] = await Promise.all([
            fs.readFile(signaturePath, 'utf8'),
            fs.access(filePath)
        ]);
        if (existingSignature === signature) {
            return {
                filePath,
                reused: true
            };
        }
    } catch {
        // No usable local copy; download it.
    }

    const response = await objectStore.getStream(ownerClusterId, bucket, objectKey, { skipMetadata: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await pipeline(response.stream, createWriteStream(tempPath));
    await fs.rename(tempPath, filePath);
    await fs.writeFile(signaturePath, signature);
    return {
        filePath,
        reused: false
    };
};
