import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import { CONTEXT_OPTIONS } from '@/modules/plugin/utils/plugin/node-registry';
import { ModifierContext } from '@volt/contracts/modules/plugin/enums';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface ContextEditorFormValues {
    source: string;
}

const CONTEXT_EDITOR_DEFAULT_VALUES = {
    source: ModifierContext.TRAJECTORY_DUMPS
} satisfies ContextEditorFormValues;

const CONTEXT_SELECT_OPTIONS = CONTEXT_OPTIONS.map(opt => ({
    value: opt.value,
    title: opt.label
}));

const ContextEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<ContextEditorFormValues>(node, 'context', CONTEXT_EDITOR_DEFAULT_VALUES);

    return (
        <FormSection title='Data Source'>
            <FormField
                variant='inline'
                label='Source'
                fieldType='select'
                {...form.field('source')}
                options={CONTEXT_SELECT_OPTIONS}
            />
        </FormSection>
    );
};

export default ContextEditor;
