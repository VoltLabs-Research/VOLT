import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import useNodeReferenceAutocomplete from '@/modules/plugin/hooks/plugin/use-node-reference-autocomplete';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface ForEachEditorFormValues {
    iterableSource: string;
}

const FOR_EACH_EDITOR_DEFAULT_VALUES = {
    iterableSource: ''
} satisfies ForEachEditorFormValues;

const ForEachEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<ForEachEditorFormValues>(node, 'forEach', FOR_EACH_EDITOR_DEFAULT_VALUES);
    const nodeReferenceOptions = useNodeReferenceAutocomplete(node.id);

    return (
        <FormSection title='Iteration'>
            <FormField
                variant='inline'
                label='Iterable Source'
                fieldType='input'
                {...form.field('iterableSource')}
                placeholder='{{ Context.trajectory_dumps }}'
                autocomplete={{ options: nodeReferenceOptions }}
            />
        </FormSection>
    );
};

export default ForEachEditor;
