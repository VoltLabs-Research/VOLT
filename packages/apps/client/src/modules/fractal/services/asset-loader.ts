import * as THREE from 'three';
import { call } from '@pollium/readable-react/http/call';
import { getBackendOrigin } from '@/app/backend/backend-origin';
import { disposeObject3DResources } from '@/modules/fractal/utils/resource-disposal';
import { debugFractal, warnFractal } from '@/modules/fractal/utils/debug-log';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { geometryPool } from '@/modules/fractal/services/geometry-pool';
import type IFractalAssetLoader from '@/modules/fractal/contracts/asset-loader';
import type { Endpoint } from '@pollium/readable-contracts/routing';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const summarizeRenderableContent = (root: THREE.Object3D) => {
    let points = 0;
    let meshes = 0;
    let vertices = 0;
    root.traverse((child) => {
        if (child instanceof THREE.Points) {
            points += 1;
            vertices += child.geometry.getAttribute('position')?.count ?? 0;
            return;
        }
        if (child instanceof THREE.Mesh) {
            meshes += 1;
            vertices += child.geometry.getAttribute('position')?.count ?? 0;
        }
    });
    return {
        points,
        meshes,
        vertices
    };
};

const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd] as const;

// Servers released before models were stored quantized and gzipped send zstd frames instead.
const assertCurrentModelEncoding = (arrayBuffer: ArrayBuffer): void => {
    if (arrayBuffer.byteLength < ZSTD_MAGIC.length) return;
    const bytes = new Uint8Array(arrayBuffer, 0, ZSTD_MAGIC.length);
    if (ZSTD_MAGIC.every((value, index) => bytes[index] === value)) {
        throw new Error('This VOLT server stores models in an older format. Update the server to view them.');
    }
};

const IDENTITY_ROTATION = new THREE.Quaternion();

/**
 * KHR_mesh_quantization keeps positions as integers that the node's translation and scale turn
 * into coordinates. The viewer works in coordinates (bounds, framing, clipping, point sizes), so
 * they are expanded into floats once, here, and the node transform is folded into them.
 */
const expandQuantizedPositions = (root: THREE.Object3D): void => {
    root.traverse((child) => {
        if (!(child instanceof THREE.Points) && !(child instanceof THREE.Mesh)) return;
        const geometry: THREE.BufferGeometry = child.geometry;
        const position = geometry.getAttribute('position');
        if (!position || position.array instanceof Float32Array) return;

        const count = position.count;
        const expanded = new Float32Array(count * 3);
        const isPlainGrid = !position.normalized
            && child.quaternion.equals(IDENTITY_ROTATION)
            && child.scale.x === child.scale.y
            && child.scale.y === child.scale.z;

        if (isPlainGrid) {
            const source = position.array;
            const stride = position instanceof THREE.InterleavedBufferAttribute ? position.data.stride : position.itemSize;
            const offset = position instanceof THREE.InterleavedBufferAttribute ? position.offset : 0;
            const step = child.scale.x;
            const { x: originX, y: originY, z: originZ } = child.position;
            for (let index = 0; index < count; index += 1) {
                const read = index * stride + offset;
                expanded[index * 3] = source[read] * step + originX;
                expanded[index * 3 + 1] = source[read + 1] * step + originY;
                expanded[index * 3 + 2] = source[read + 2] * step + originZ;
            }
            geometry.setAttribute('position', new THREE.BufferAttribute(expanded, 3));
        } else {
            for (let index = 0; index < count; index += 1) {
                expanded[index * 3] = position.getX(index);
                expanded[index * 3 + 1] = position.getY(index);
                expanded[index * 3 + 2] = position.getZ(index);
            }
            geometry.setAttribute('position', new THREE.BufferAttribute(expanded, 3));
            child.updateMatrix();
            geometry.applyMatrix4(child.matrix);
        }

        child.position.set(0, 0, 0);
        child.quaternion.identity();
        child.scale.set(1, 1, 1);
        child.updateMatrix();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    });
};

// Decoding runs off the main thread; a 3.8M-atom frame decodes in tens of milliseconds.
// eslint-disable-next-line react-hooks/rules-of-hooks -- meshoptimizer's API, not a React hook.
MeshoptDecoder.useWorkers(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)));

export class FractalAssetLoader implements IFractalAssetLoader {
    private static sharedDracoLoader: DRACOLoader | null = null;

    private static createAbortError() {
        const error = new Error('Asset loading was aborted');
        error.name = 'AbortError';
        return error;
    }

    private static isDirectBrowserAssetUrl(url: string): boolean {
        return url.startsWith('blob:') || url.startsWith('data:');
    }

    private static isExternalAssetUrl(url: string): boolean {
        try {
            const assetUrl = new URL(url, window.location.href);
            if (assetUrl.protocol !== 'http:' && assetUrl.protocol !== 'https:') {
                return false;
            }

            const backendOrigin = new URL(getBackendOrigin(), window.location.href).origin;
            return assetUrl.origin !== backendOrigin;
        } catch {
            return false;
        }
    }

    private static async fetchArrayBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
        const response = await fetch(url, {
            signal,
            credentials: 'omit'
        });
        if (!response.ok) {
            throw new Error(`Failed to load GLB asset (status ${response.status})`);
        }
        return response.arrayBuffer();
    }

    private static async requestArrayBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
        if (
            FractalAssetLoader.isDirectBrowserAssetUrl(url)
            || FractalAssetLoader.isExternalAssetUrl(url)
        ) {
            return FractalAssetLoader.fetchArrayBuffer(url, signal);
        }

        // A model is built from scene state into a url on the api, so it is read as that path with the
        // session's token; a frame's model may take long to build and download, so it has no time limit.
        const { pathname, searchParams } = new URL(url, window.location.href);
        const model: Endpoint<never, void> = { method: 'GET', path: pathname };
        return call(model, {
            query: Object.fromEntries(searchParams),
            as: 'arrayBuffer',
            signal,
            timeoutMs: 0
        });
    }

    private static getDracoLoader(): DRACOLoader {
        if (!FractalAssetLoader.sharedDracoLoader) {
            FractalAssetLoader.sharedDracoLoader = new DRACOLoader();
            FractalAssetLoader.sharedDracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
        }
        return FractalAssetLoader.sharedDracoLoader;
    }

    private static createGlbLoader() {
        const gltfLoader = new GLTFLoader();
        try {
            gltfLoader.setDRACOLoader(FractalAssetLoader.getDracoLoader());
            gltfLoader.setMeshoptDecoder(MeshoptDecoder);
        } catch {
        }
        return gltfLoader;
    }

    static clearCache() {
        geometryPool.clear();
    }

    /**
     * Fetches a model ahead of time. Models are served immutable, so the response stays in the
     * browser's HTTP cache and a later load reads it from there.
     */
    static async preload(url: string, signal?: AbortSignal, resourceKeyOverride?: string): Promise<void> {
        const resourceKey = resourceKeyOverride || url;
        if (geometryPool.get(resourceKey) || FractalAssetLoader.isDirectBrowserAssetUrl(url)) return;
        await FractalAssetLoader.requestArrayBuffer(url, signal);
    }

    async load(
        url: string,
        onProgress?: (progress: number) => void,
        signal?: AbortSignal,
        resourceKeyOverride?: string
    ): Promise<THREE.Group> {
        const resourceKey = resourceKeyOverride || url;
        if (signal?.aborted) throw FractalAssetLoader.createAbortError();

        const cached = geometryPool.get(resourceKey);
        if (cached) {
            onProgress?.(1);
            debugFractal('asset-loader.geometry-cache-hit', {
                url,
                resourceKey
            });
            return this.wrapGeometry(cached);
        }

        const arrayBuffer = await FractalAssetLoader.requestArrayBuffer(url, signal);
        if (signal?.aborted) throw FractalAssetLoader.createAbortError();
        assertCurrentModelEncoding(arrayBuffer);
        debugFractal('asset-loader.fetch-complete', {
            url,
            resourceKey,
            bytes: arrayBuffer.byteLength
        });
        onProgress?.(1);

        const group = await this.parse(arrayBuffer, signal);
        expandQuantizedPositions(group);
        const geometry = this.extractRenderableGeometry(group);
        if (geometry) {
            geometryPool.insert(resourceKey, geometry);
        }
        return group;
    }

    private wrapGeometry(geometry: THREE.BufferGeometry): THREE.Group {
        const group = new THREE.Group();
        const points = new THREE.Points(geometry.clone(), new THREE.PointsMaterial({ size: 1 }));
        group.add(points);
        return group;
    }

    private extractRenderableGeometry(group: THREE.Group): THREE.BufferGeometry | null {
        let found: THREE.BufferGeometry | null = null;
        group.traverse((child) => {
            if (found) return;
            if (child instanceof THREE.Points) {
                found = child.geometry;
            }
        });
        return found;
    }

    private parse(arrayBuffer: ArrayBuffer, signal?: AbortSignal): Promise<THREE.Group> {
        return new Promise<THREE.Group>((resolve, reject) => {
            const gltfLoader = FractalAssetLoader.createGlbLoader();
            let settled = false;
            const rejectAbort = () => {
                if (settled) return;
                settled = true;
                signal?.removeEventListener('abort', rejectAbort);
                reject(FractalAssetLoader.createAbortError());
            };
            if (signal?.aborted) {
                rejectAbort();
                return;
            }
            signal?.addEventListener('abort', rejectAbort, { once: true });

            gltfLoader.parse(
                arrayBuffer,
                '',
                (gltf: GLTF) => {
                    if (settled) {
                        disposeObject3DResources(gltf.scene);
                        return;
                    }
                    settled = true;
                    signal?.removeEventListener('abort', rejectAbort);
                    if (signal?.aborted) {
                        disposeObject3DResources(gltf.scene);
                        reject(FractalAssetLoader.createAbortError());
                        return;
                    }
                    debugFractal('asset-loader.parse-success', summarizeRenderableContent(gltf.scene));
                    resolve(gltf.scene);
                },
                (error: unknown) => {
                    if (settled) return;
                    settled = true;
                    signal?.removeEventListener('abort', rejectAbort);
                    let parsedError: Error;
                    if (error instanceof Error) parsedError = error;
                    else parsedError = new Error(String(error));
                    warnFractal('asset-loader.parse-failed', { message: parsedError.message });
                    reject(parsedError);
                }
            );
        });
    }
}
