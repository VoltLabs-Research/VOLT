import { usePluginBuilderStore } from '@/modules/plugin/store/plugin/use-plugin-builder-store';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useEffect, useMemo, useRef } from 'react';
import type { INodeData } from '@volt/contracts/modules/plugin/workflow';
import type { Node } from '@xyflow/react';

/**
 * A node editor's form: it starts from what the builder holds for the node, writes every edit back
 * to the builder as it is made, and starts again when another node is opened.
 */
const useNodeForm = <TFormValues extends object>(
    node: Node<INodeData>,
    dataKey: keyof INodeData,
    defaults: TFormValues
) => {
    const updateNodeData = usePluginBuilderStore((state) => state.updateNodeData);
    const storeNodes = usePluginBuilderStore((state) => state.nodes);

    const initialValues = useMemo((): TFormValues => {
        const storeNode = storeNodes.find((storeNodeItem) => storeNodeItem.id === node.id);
        const value = (storeNode?.data ?? node.data)[dataKey];

        return value === undefined ? defaults : value as TFormValues;
    }, [storeNodes, node.id, node.data, dataKey, defaults]);

    const form = useForm<TFormValues, void>({ initial: initialValues });
    const { values, reset } = form;
    const writtenRef = useRef(values);
    const previousNodeIdRef = useRef(node.id);

    useEffect(() => {
        if (writtenRef.current === values) return;

        writtenRef.current = values;
        updateNodeData(node.id, { [dataKey]: values });
    }, [values, updateNodeData, node.id, dataKey]);

    useEffect(() => {
        if (previousNodeIdRef.current === node.id) return;

        previousNodeIdRef.current = node.id;
        reset(initialValues);
    }, [reset, initialValues, node.id]);

    return form;
};

export default useNodeForm;
