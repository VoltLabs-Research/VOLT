import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PluginProcessChannel } from '@modules/plugin/services/runtime/PluginProcessChannel';
import { resolvePythonStubPath } from '@modules/plugin/services/runtime/python-stub-path';
import type { ProcessExecutionLogChunk, ProcessExecutionLogSink } from '@shared/contracts/types/execution-log';
import type { PluginProgressDirective } from '@volt/contracts/modules/plugin/progress';

const PYTHON = 'python3';
const hasPython = spawnSync(PYTHON, ['--version']).status === 0;

const PLUGIN_SOURCE = `
import os
import subprocess

print("imported")


def process(frame, config):
    if config.get("mode") == "generator":
        return _generator(config)
    print("hello from process")
    os.write(1, b"raw write to fd 1\\n")
    subprocess.Popen(["echo", "child output"]).wait()
    return {"n": config.get("n")}


def _generator(config):
    yield "Meshing"
    for index in range(4):
        yield (index + 1) / 4
    return {"cells": 4}
`;

// stderr is a pipe of its own, so its last lines may land just after the response.
const STDERR_SETTLE_MS = 100;

interface RecordingSink extends ProcessExecutionLogSink {
    text: () => string;
    directives: PluginProgressDirective[];
}

const recordingSink = (): RecordingSink => {
    const chunks: ProcessExecutionLogChunk[] = [];
    const directives: PluginProgressDirective[] = [];
    return {
        handleChunk: (chunk) => {
            chunks.push(chunk);
        },
        handleProgress: (directive) => {
            directives.push(directive);
        },
        text: () => chunks.map((chunk) => chunk.text).join(''),
        directives
    };
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, STDERR_SETTLE_MS));

describe.skipIf(!hasPython)('volt_plugin_stub', () => {
    let pluginRoot: string;
    let channel: PluginProcessChannel;

    beforeAll(async () => {
        pluginRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'volt-stub-test-'));
        await fs.writeFile(path.join(pluginRoot, 'main.py'), PLUGIN_SOURCE);
        channel = new PluginProcessChannel({
            pluginId: 'stub-test',
            commandPath: PYTHON,
            stubPath: resolvePythonStubPath(),
            pluginRoot,
            entrypointScript: 'main.py'
        }, 'stub-test', 20_000);
        await channel.waitUntilReady();
    });

    afterAll(async () => {
        await channel.destroy();
        await fs.rm(pluginRoot, {
            recursive: true,
            force: true
        });
    });

    test('what the plugin prints reaches its log, not the frames its responses travel in', async () => {
        const sink = recordingSink();
        const first = await channel.send({
            opcode: 'process',
            config: { n: 1 }
        }, { logSink: sink });
        const second = await channel.send({
            opcode: 'process',
            config: { n: 2 }
        }, { logSink: sink });

        expect(first).toStrictEqual({
            ok: true,
            result: { n: 1 }
        });
        expect(second).toStrictEqual({
            ok: true,
            result: { n: 2 }
        });
        await settle();
        expect(sink.text()).toMatch(/hello from process/);
        expect(sink.text()).toMatch(/raw write to fd 1/);
        expect(sink.text()).toMatch(/child output/);
    });

    test('a process() that yields reports its progress and returns its result', async () => {
        const sink = recordingSink();
        const response = await channel.send({
            opcode: 'process',
            config: { mode: 'generator' }
        }, { logSink: sink });

        expect(response).toStrictEqual({
            ok: true,
            result: { cells: 4 }
        });
        await settle();
        expect(sink.directives[0]).toStrictEqual({ text: 'Meshing' });
        expect(sink.directives.at(-1)).toStrictEqual({ progress: 1 });
        expect(sink.text()).not.toMatch(/@volt:/);
    });
});
