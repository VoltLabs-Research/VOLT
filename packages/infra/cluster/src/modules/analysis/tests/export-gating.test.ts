import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { WorkflowSession } from '@modules/analysis/services/workflow/WorkflowSession';
import { WorkflowArgumentsHandler } from '@modules/analysis/services/workflow/nodes/ArgumentsHandler';
import type { WorkflowNodeRegistry } from '@modules/analysis/services/workflow/NodeRegistry';
import type { WorkflowExecutionContext, WorkflowValueMap } from '@shared/contracts/types/workflow.types';
import type { IArgumentDefinition, IWorkflow, IWorkflowNode } from '@volt/contracts/modules/plugin/workflow';

// The boolean arguments and exposure nodes of opendxa's plugin.json, trimmed to what gating reads.
const workflow = JSON.parse(
    readFileSync(path.join(__dirname, 'fixtures', 'opendxa-workflow.json'), 'utf8')
) as IWorkflow;

const argumentsNode = workflow.nodes.find((node) => node.type === 'arguments') as IWorkflowNode;
const argumentDefinitions: IArgumentDefinition[] = argumentsNode.data.arguments?.arguments ?? [];
const declaredExposureCount = workflow.nodes.filter((node) => node.type === 'exposure').length;

const defaultConfig = (): WorkflowValueMap => {
    const config: WorkflowValueMap = {};
    for (const definition of argumentDefinitions) {
        if (definition.argument !== undefined && definition.default !== undefined) {
            config[definition.argument] = definition.default;
        }
    }
    return config;
};

const exposureNamesFor = (config?: WorkflowValueMap): string[] => (
    WorkflowSession.collectExposureDefinitions(workflow, config)
        .map((exposure) => exposure.name)
        .sort()
);

const DEFAULT_EXPOSURES = [
    'Burgers Length Distribution',
    'Burgers Segment Counts',
    'Defect Mesh',
    'Dislocations',
    'Network Statistics'
].sort();

// Runs the real arguments node, so the flags checked are the ones the binary would receive.
const cliArgumentsFor = async (config: WorkflowValueMap): Promise<string[]> => {
    const handler = new WorkflowArgumentsHandler({} as WorkflowNodeRegistry);
    const context = {
        userConfig: config,
        runtimeArguments: {},
        nestedWorkflows: new Map()
    } as unknown as WorkflowExecutionContext;
    const output = await handler.execute(argumentsNode, context);
    return output.as_array as string[];
};

const flagValue = (cliArguments: string[], flag: string): string[] => {
    const position = cliArguments.indexOf(flag);
    return position === -1 ? [] : cliArguments.slice(position, position + 2);
};

describe('opendxa exposure gating', () => {
    it('keeps every declared exposure when no config is given, for older callers', () => {
        expect(exposureNamesFor()).toHaveLength(declaredExposureCount);
    });

    it('exposes exactly the five outputs opendxa writes by default', () => {
        expect(exposureNamesFor(defaultConfig())).toStrictEqual(DEFAULT_EXPOSURES);
    });

    it('does not expose Structure Identification by default, since opendxa does not write its file', () => {
        // Exposing it anyway made the export look for atoms.parquet and fail with ENOENT.
        expect(exposureNamesFor(defaultConfig())).not.toContain('Structure Identification');
    });

    it('drops only the Defect Mesh when export_defect_mesh is false', () => {
        const names = exposureNamesFor({
            ...defaultConfig(),
            export_defect_mesh: false
        });

        expect(names).not.toContain('Defect Mesh');
        expect(names).toHaveLength(DEFAULT_EXPOSURES.length - 1);
    });

    it('drops the three summary-derived exposures when export_dislocation_network_stats is false', () => {
        const names = exposureNamesFor({
            ...defaultConfig(),
            export_dislocation_network_stats: false
        });

        expect(names).toHaveLength(DEFAULT_EXPOSURES.length - 3);
        expect(names.filter((name) => name.startsWith('Burgers') || name === 'Network Statistics')).toStrictEqual([]);
    });

    it('adds Structure Identification when export_structure_identification is true', () => {
        expect(exposureNamesFor({
            ...defaultConfig(),
            export_structure_identification: true
        })).toContain('Structure Identification');
    });

    it('exposes Core Atoms from mark_core_atoms alone, without Structure Identification', () => {
        const names = exposureNamesFor({
            ...defaultConfig(),
            export_structure_identification: false,
            mark_core_atoms: true
        });

        expect(names).toContain('Core Atoms');
        expect(names).not.toContain('Structure Identification');
    });

    it('does not gate mark_core_atoms behind visibleWhen, since the binary already decouples it', () => {
        const definition = argumentDefinitions.find((candidate) => candidate.argument === 'mark_core_atoms');

        expect(definition).toBeDefined();
        expect(definition!.visibleWhen).toBeUndefined();
    });

    it('leaves no exposure, and does not throw, when every export_ argument is off', () => {
        const allOff: WorkflowValueMap = {};
        for (const definition of argumentDefinitions) {
            if (definition.argument?.startsWith('export_')) {
                allOff[definition.argument] = false;
            }
        }

        expect(exposureNamesFor(allOff)).toStrictEqual([]);
    });

    it('declares export_defect_mesh with the explicit CLI value style', () => {
        const definition = argumentDefinitions.find((candidate) => candidate.argument === 'export_defect_mesh');

        expect(definition?.cliValueStyle).toBe('explicit');
    });

    it('passes "--export_defect_mesh false" when off, which a presence-only flag could not say', async () => {
        const cliArguments = await cliArgumentsFor({
            ...defaultConfig(),
            export_defect_mesh: false
        });

        expect(flagValue(cliArguments, '--export_defect_mesh')).toStrictEqual(['--export_defect_mesh', 'false']);
    });

    it('passes "--export_defect_mesh true" when on', async () => {
        const cliArguments = await cliArgumentsFor({
            ...defaultConfig(),
            export_defect_mesh: true
        });

        expect(flagValue(cliArguments, '--export_defect_mesh')).toStrictEqual(['--export_defect_mesh', 'true']);
    });

    it('has no exportWhen pointing at an argument that does not exist', () => {
        const declared = new Set(argumentDefinitions.map((definition) => definition.argument));
        const danglingGates = workflow.nodes
            .filter((node) => node.type === 'exposure')
            .map((node) => node.data.exposure?.exportWhen?.argument)
            .filter((argument): argument is string => argument !== undefined)
            .filter((argument) => !declared.has(argument));

        expect(danglingGates).toStrictEqual([]);
    });
});
