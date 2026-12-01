import { describe, expect, test } from 'vitest';
import { parsePluginProgressLine } from '@volt/contracts/modules/plugin/progress';
import { PluginStderrDemuxer } from '@modules/plugin/services/runtime/plugin-stderr-demuxer';
import type { PluginProgressDirective } from '@volt/contracts/modules/plugin/progress';

describe('parsePluginProgressLine', () => {
    test('reads a fraction, a percentage and done/total', () => {
        expect(parsePluginProgressLine('@volt:progress 0.42')).toStrictEqual({ progress: 0.42 });
        expect(parsePluginProgressLine('@volt:progress .5')).toStrictEqual({ progress: 0.5 });
        expect(parsePluginProgressLine('@volt:progress 42%')).toStrictEqual({ progress: 0.42 });
        expect(parsePluginProgressLine('@volt:progress 340/1000 Meshing cells')).toStrictEqual({
            progress: 0.34,
            text: 'Meshing cells'
        });
    });

    test('clamps values outside 0..1', () => {
        expect(parsePluginProgressLine('@volt:progress 1.7')).toStrictEqual({ progress: 1 });
        expect(parsePluginProgressLine('@volt:progress 12/10')).toStrictEqual({ progress: 1 });
        expect(parsePluginProgressLine('@volt:progress 250%')).toStrictEqual({ progress: 1 });
    });

    test('reads a status, and drops the carriage return of a CRLF line', () => {
        expect(parsePluginProgressLine('@volt:status Indexing neighbours\r')).toStrictEqual({ text: 'Indexing neighbours' });
        expect(parsePluginProgressLine('@volt:progress 0.5\r')).toStrictEqual({ progress: 0.5 });
    });

    test('cuts a long text', () => {
        const directive = parsePluginProgressLine(`@volt:status ${'x'.repeat(500)}`);
        expect(directive?.text?.length).toBe(160);
        expect(directive?.text?.endsWith('…')).toBe(true);
    });

    test('leaves what is not a directive it understands', () => {
        for (const line of [
            '@volt:progress',
            '@volt:progress nope',
            '@volt:progress 3/0',
            '@volt:progress -0.2',
            '@volt:progressive 0.5',
            '@volt:status',
            '@volt:status    ',
            ' @volt:progress 0.5',
            'done @volt:progress 0.5',
            '@volt:unknown 0.5'
        ]) {
            expect(parsePluginProgressLine(line), line).toBeNull();
        }
    });
});

const collect = () => {
    const texts: string[] = [];
    const directives: PluginProgressDirective[] = [];
    const demuxer = new PluginStderrDemuxer({
        onText: (text) => texts.push(text),
        onDirective: (directive) => directives.push(directive)
    });
    return {
        demuxer,
        texts,
        directives
    };
};

describe('PluginStderrDemuxer', () => {
    test('takes directives out of the text and keeps the rest in order', () => {
        const { demuxer, texts, directives } = collect();
        demuxer.push(Buffer.from('starting\n@volt:progress 0.25 Meshing\nmidway\n@volt:status Writing\ndone\n'));
        demuxer.end();

        expect(texts).toStrictEqual(['starting\n', 'midway\n', 'done\n']);
        expect(directives).toStrictEqual([
            {
                progress: 0.25,
                text: 'Meshing'
            },
            { text: 'Writing' }
        ]);
    });

    test('joins a directive split across chunks', () => {
        const { demuxer, texts, directives } = collect();
        demuxer.push(Buffer.from('@volt:'));
        demuxer.push(Buffer.from('progr'));
        demuxer.push(Buffer.from('ess 3/4\nafter\n'));
        demuxer.end();

        expect(directives).toStrictEqual([{ progress: 0.75 }]);
        expect(texts).toStrictEqual(['after\n']);
    });

    test('sends plain text on before its line ends, so the log stays live', () => {
        const { demuxer, texts } = collect();
        demuxer.push(Buffer.from('compiling the'));
        expect(texts).toStrictEqual(['compiling the']);
        demuxer.push(Buffer.from(' kernels @volt:progress 0.5\n'));
        expect(texts).toStrictEqual(['compiling the', ' kernels @volt:progress 0.5\n']);
    });

    test('keeps a directive that does not parse in the log', () => {
        const { demuxer, texts, directives } = collect();
        demuxer.push(Buffer.from('@volt:progress soon\n'));
        demuxer.end();

        expect(texts).toStrictEqual(['@volt:progress soon\n']);
        expect(directives).toStrictEqual([]);
    });

    test('reads a last directive without its line break when the stream ends', () => {
        const { demuxer, texts, directives } = collect();
        demuxer.push(Buffer.from('@volt:progress 100%'));
        expect(directives).toStrictEqual([]);
        demuxer.end();

        expect(directives).toStrictEqual([{ progress: 1 }]);
        expect(texts).toStrictEqual([]);
    });

    test('decodes a character split across chunks', () => {
        const { demuxer, directives } = collect();
        const line = Buffer.from('@volt:status Construyendo la malla · paso ñ\n');
        const splitAt = line.indexOf(Buffer.from('ñ')) + 1;
        demuxer.push(line.subarray(0, splitAt));
        demuxer.push(line.subarray(splitAt));
        demuxer.end();

        expect(directives).toStrictEqual([{ text: 'Construyendo la malla · paso ñ' }]);
    });
});
