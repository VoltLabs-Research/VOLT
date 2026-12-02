// What the smoke pages that drive the runtime through a parent Node program share: files written
// into the origin-private file system the runtime mounts, and the runner that boots /tmp/parent.js.
import { BackendHost } from '../src/host/BackendHost';

export const writeFile = async (root: FileSystemDirectoryHandle, filePath: string, text: string): Promise<void> => {
    const parts = filePath.split('/').filter(Boolean);
    let directory = root;
    for(const part of parts.slice(0, -1)){
        directory = await directory.getDirectoryHandle(part, { create: true });
    }
    const writable = await (await directory.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
    await writable.write(text);
    await writable.close();
};

export const startParent = (directory: string, report: (step: string, value: unknown) => void): void => {
    const host = new BackendHost();
    host.onExit = (name, code) => report('exit', { name, code });
    // The runner serves no port: the parent reports its checks itself and exits.
    void host.start({
        name: 'parent',
        scriptUrl: new URL('../node-runner.worker.js', import.meta.url),
        port: -1,
        boot: { env: {}, script: '/tmp/parent.js', argv: [], cwd: '/tmp', fs: { directory } }
    }).catch((error: Error) => report('error', error.message));
};
