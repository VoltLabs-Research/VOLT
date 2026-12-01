import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface SwitchCaseEditorFormValues {
    value: string;
    defaultCase: boolean;
}

const SWITCH_CASE_DEFAULT_VALUES: SwitchCaseEditorFormValues = {
    value: '',
    defaultCase: false
};

const SwitchCaseEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<SwitchCaseEditorFormValues>(node, 'switchCase', SWITCH_CASE_DEFAULT_VALUES);
    const isDefaultCase = form.watch('defaultCase') ?? false;

    return (
        <FormSection title='Case'>
            <FormField
                variant='inline'
                label='Value'
                fieldType='input'
                {...form.field('value')}
                placeholder='expected-value'
                disabled={isDefaultCase}
            />
            <FormField
                variant='inline'
                label='Default case'
                fieldType='checkbox'
                {...form.field('defaultCase')}
            />
        </FormSection>
    );
};

export default SwitchCaseEditor;
