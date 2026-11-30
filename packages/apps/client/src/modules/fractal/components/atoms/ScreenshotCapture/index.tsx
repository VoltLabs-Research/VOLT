import { useScreenshotStore } from '@/modules/canvas/store/use-screenshot-store';
import { resolveScreenshotScale, resolveScreenshotSize } from '@/modules/canvas/utils/screenshot';
import { applyCameraAnglePreset, getCaptureBounds, measureSimulationCellBounds } from '@/modules/fractal/utils/camera-framing';
import { encodeCanvasToPngBlob } from '@/modules/fractal/components/atoms/ScreenshotCapture/capture-canvas';
import { triggerBrowserDownload } from '@/shared/utils/file';
import { useEffect, useRef, useCallback } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { sileo } from 'sileo';
import { PerspectiveCamera, Points, Scene, ShaderMaterial, Vector3 } from 'three';

import type { ScreenshotRequest } from '@/modules/canvas/utils/screenshot';
import type { ModelWorldBounds } from '@/modules/fractal/contracts/model';
import type { OrbitControlsHandle } from '@/modules/fractal/contracts';
import type { ScreenshotComposition } from '@/modules/fractal/contracts/screenshot-composition';
import type { MutableRefObject } from 'react';

interface ScreenshotCaptureProps {
    captureRequest?: ScreenshotRequest | null;
    onCaptureHandled: () => void;
    onStatusChange?: (message: string) => void;
    orbitRef?: MutableRefObject<OrbitControlsHandle | null>;
    modelWorldBounds?: ModelWorldBounds | null;
    screenshotComposition?: ScreenshotComposition;
}

interface ScreenshotViewSnapshot {
    position: Vector3;
    target: Vector3;
    up: Vector3;
    zoom: number;
    aspect?: number;
}

type PointScaleSnapshot = Array<{ material: ShaderMaterial; pointScale: number }>;

interface PendingCapture {
    requestId: number;
    filename?: string;
    silentToast: boolean;
    framesRemaining: number;
    originalDpr: number;
    originalSize: { width: number; height: number };
    requestedSize: { width: number; height: number };
    pointCloudScaleSnapshot: PointScaleSnapshot;
    snapshot: ScreenshotViewSnapshot;
    screenshotComposition?: ScreenshotComposition;
    captureInFlight: boolean;
    settleError?: Error;
}

const scalePointCloudMaterials = (scene: Scene, scale: number): PointScaleSnapshot => {
    const snapshot: PointScaleSnapshot = [];

    if (Math.abs(scale - 1) < 1e-3) {
        return snapshot;
    }

    scene.traverse((object) => {
        const material = object instanceof Points ? object.material : null;
        if (!(material instanceof ShaderMaterial) || !material.uniforms?.pointScale) {
            return;
        }

        const pointScale = material.uniforms.pointScale.value;
        if (typeof pointScale !== 'number') {
            return;
        }

        snapshot.push({
            material,
            pointScale
        });
        material.uniforms.pointScale.value = pointScale * scale;
    });

    return snapshot;
};

const restorePointCloudMaterials = (snapshot: PointScaleSnapshot) => {
    snapshot.forEach(({ material, pointScale }) => {
        if (material.uniforms?.pointScale) {
            material.uniforms.pointScale.value = pointScale;
        }
    });
};

// A composition that frames and crops to the simulation cell takes the cell as it is drawn when
// the capture starts, edited, with its periodic images and where it was dragged, rather than the
// frame's stored box, which is only the fallback.
const resolveDrawnComposition = (
    scene: Scene,
    composition: ScreenshotComposition | undefined
): ScreenshotComposition | undefined => {
    if (composition?.cropSource !== 'simulation-cell') return composition;
    const drawnCell = measureSimulationCellBounds(scene);
    return drawnCell
        ? {
            ...composition,
            framingBoundsWorld: drawnCell,
            cropBoundsWorld: drawnCell
        }
        : composition;
};

const ScreenshotCapture = ({
    captureRequest,
    onCaptureHandled,
    onStatusChange,
    orbitRef,
    modelWorldBounds,
    screenshotComposition
}: ScreenshotCaptureProps) => {
    const { gl, scene, camera, invalidate, setDpr, setSize, size } = useThree();
    const pendingRef = useRef<PendingCapture | null>(null);
    const toastIdRef = useRef<string | null>(null);
    const sizeRef = useRef(size);
    sizeRef.current = size;

    const dismissToast = useCallback(() => {
        if (!toastIdRef.current) {
            return;
        }

        sileo.dismiss(toastIdRef.current);
        toastIdRef.current = null;
    }, []);

    const getSnapshot = useCallback((): ScreenshotViewSnapshot => {
        const controls = orbitRef?.current;
        return {
            position: camera.position.clone(),
            target: controls?.target.clone() ?? new Vector3(0, 0, 0),
            up: camera.up.clone(),
            zoom: camera.zoom,
            aspect: camera instanceof PerspectiveCamera ? camera.aspect : undefined
        };
    }, [camera, orbitRef]);

    const restoreSnapshot = useCallback((snapshot: ScreenshotViewSnapshot) => {
        const controls = orbitRef?.current;
        camera.position.copy(snapshot.position);
        camera.up.copy(snapshot.up);
        camera.zoom = snapshot.zoom;

        if (camera instanceof PerspectiveCamera && snapshot.aspect !== undefined) {
            camera.aspect = snapshot.aspect;
        }

        camera.updateProjectionMatrix();

        if (controls) {
            controls.target.copy(snapshot.target);
            controls.update();
        } else {
            camera.lookAt(snapshot.target);
        }
    }, [camera, orbitRef]);

    const applyAnglePreset = useCallback((request: ScreenshotRequest, composition: ScreenshotComposition | undefined) => {
        const controls = orbitRef?.current;
        const captureBounds = getCaptureBounds(
            scene,
            modelWorldBounds,
            composition?.framingBoundsWorld
        );
        const target = captureBounds?.center.clone() ?? controls?.target.clone() ?? new Vector3(0, 0, 0);
        applyCameraAnglePreset({
            anglePreset: request.anglePreset,
            camera,
            sceneUp: scene.up,
            target,
            captureBounds,
            controls
        });
    }, [camera, modelWorldBounds, orbitRef, scene]);

    const finishCapture = useCallback(async (pending: PendingCapture) => {
        try {
            const blob = await encodeCanvasToPngBlob(
                gl.domElement,
                camera,
                pending.screenshotComposition?.cropBoundsWorld
            );
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            triggerBrowserDownload(blob, pending.filename ?? `volt-screenshot-${timestamp}.png`);
            dismissToast();
            onStatusChange?.('Screenshot captured and downloaded.');
            if (!pending.silentToast) {
                sileo.success({ title: 'Screenshot captured' });
            }
        } catch (error) {
            dismissToast();
            onStatusChange?.('Screenshot failed. Could not capture the viewport.');
            if (!pending.silentToast) {
                sileo.error({
                    title: 'Screenshot failed',
                    description: 'Could not capture the viewport.'
                });
            }
            pending.settleError = error instanceof Error ? error : new Error('Screenshot failed.');
        } finally {
            restorePointCloudMaterials(pending.pointCloudScaleSnapshot);
            restoreSnapshot(pending.snapshot);
            gl.setPixelRatio(pending.originalDpr);
            gl.setSize(pending.originalSize.width, pending.originalSize.height, false);
            setDpr(pending.originalDpr);
            setSize(pending.originalSize.width, pending.originalSize.height);
            pendingRef.current = null;
            useScreenshotStore.getState().setIsCapturing(false);
            useScreenshotStore.getState().notifyCaptureSettled(pending.requestId, pending.settleError);
            invalidate();
        }
    }, [camera, dismissToast, gl, invalidate, onStatusChange, restoreSnapshot, setDpr, setSize]);

    useEffect(() => {
        if (!captureRequest || pendingRef.current) {
            return;
        }

        const snapshot = getSnapshot();
        const originalDpr = gl.getPixelRatio();
        const outputSize = resolveScreenshotSize(captureRequest, sizeRef.current, originalDpr);
        const screenshotScale = resolveScreenshotScale(
            {
                width: gl.domElement.width,
                height: gl.domElement.height
            },
            outputSize
        );
        const pointCloudScaleSnapshot = scalePointCloudMaterials(scene, screenshotScale);

        onCaptureHandled();
        useScreenshotStore.getState().setIsCapturing(true);

        setDpr(1);
        setSize(outputSize.width, outputSize.height);
        if (camera instanceof PerspectiveCamera) {
            camera.aspect = outputSize.width / outputSize.height;
            camera.updateProjectionMatrix();
        }
        const composition = resolveDrawnComposition(scene, screenshotComposition);
        applyAnglePreset(captureRequest, composition);

        pendingRef.current = {
            requestId: captureRequest.id,
            filename: captureRequest.filename,
            silentToast: Boolean(captureRequest.silent),
            framesRemaining: 2,
            originalDpr,
            originalSize: {
                width: sizeRef.current.width,
                height: sizeRef.current.height
            },
            requestedSize: outputSize,
            pointCloudScaleSnapshot,
            snapshot,
            screenshotComposition: composition,
            captureInFlight: false
        };

        onStatusChange?.('Capturing screenshot.');
        dismissToast();
        toastIdRef.current = sileo.show({
            type: 'loading',
            title: 'Capturing...',
            duration: null
        });
        invalidate();
    }, [
        applyAnglePreset,
        camera,
        captureRequest,
        dismissToast,
        getSnapshot,
        gl,
        invalidate,
        onCaptureHandled,
        onStatusChange,
        scene,
        screenshotComposition,
        setDpr,
        setSize
    ]);

    useFrame((state) => {
        // A positive priority takes rendering over from R3F so the capture reads the frame the
        // effect composer drew. When nothing else holds one, nothing else draws the frame.
        if (state.internal.priority === 1) {
            state.gl.render(state.scene, state.camera);
        }

        const pending = pendingRef.current;
        if (!pending || pending.captureInFlight) {
            return;
        }

        if (
            gl.domElement.width !== pending.requestedSize.width
            || gl.domElement.height !== pending.requestedSize.height
        ) {
            gl.setPixelRatio(1);
            gl.setSize(pending.requestedSize.width, pending.requestedSize.height, false);
            pending.framesRemaining = Math.max(pending.framesRemaining, 2);
            invalidate();
            return;
        }

        if (camera instanceof PerspectiveCamera) {
            const requestedAspect = pending.requestedSize.width / pending.requestedSize.height;
            if (Math.abs(camera.aspect - requestedAspect) > 1e-6) {
                camera.aspect = requestedAspect;
                camera.updateProjectionMatrix();
                pending.framesRemaining = Math.max(pending.framesRemaining, 2);
                invalidate();
                return;
            }
        }

        if (pending.framesRemaining > 0) {
            pending.framesRemaining -= 1;
            invalidate();
            return;
        }

        pending.captureInFlight = true;
        void finishCapture(pending);
    }, 2);

    useEffect(() => {
        return () => {
            dismissToast();
            const pending = pendingRef.current;
            if (pending) {
                useScreenshotStore.getState().notifyCaptureSettled(
                    pending.requestId,
                    new Error('Screenshot capture cancelled.')
                );
            }
            useScreenshotStore.getState().setIsCapturing(false);
        };
    }, [dismissToast]);

    return null;
};

export default ScreenshotCapture;
