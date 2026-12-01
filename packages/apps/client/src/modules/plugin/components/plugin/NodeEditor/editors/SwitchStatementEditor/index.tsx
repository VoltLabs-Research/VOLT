import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import useNodeReferenceAutocomplete from '@/modules/plugin/hooks/plugin/use-node-reference-autocomplete';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface SwitchStatementEditorFormValues {
    expression: string;
}

const SWITCH_STATEMENT_DEFAULT_VALUES: SwitchStatementEditorFormValues = { expression: '' };

const SwitchStatementEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<SwitchStatementEditorFormValues>(node, 'switchStatement', SWITCH_STATEMENT_DEFAULT_VALUES);
    const nodeReferenceOptions = useNodeReferenceAutocomplete(node.id);

    return (
        <FormSection title='Evaluation'>
            <FormField
                variant='inline'
                label='Expression'
                fieldType='input'
                {...form.field('expression')}
                placeholder='{{ some-node-id.some-value }}'
                autocomplete={{ options: nodeReferenceOptions }}
            />
        </FormSection>
    );
};

export default SwitchStatementEditor;
