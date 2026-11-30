import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface ExposureEditorFormValues {
    name: string;
    id: string;
    results: string;
}

const EXPOSURE_EDITOR_DEFAULT_VALUES = {
    name: '',
    id: '',
    results: ''
} satisfies ExposureEditorFormValues;

const ExposureEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<ExposureEditorFormValues>(node, 'exposure', EXPOSURE_EDITOR_DEFAULT_VALUES);

    return (
        <>
            <FormSection title='Exposure'>
                <FormField
                    variant='inline'
                    label='Name'
                    fieldType='input'
                    {...form.field('name')}
                    placeholder='analysis_results'
                />
            </FormSection>

            <FormSection title='Data'>
                <FormField
                    variant='inline'
                    label='Filename'
                    fieldType='input'
                    {...form.field('results')}
                    placeholder='results.parquet'
                />
                <FormField
                    variant='inline'
                    label='Id'
                    fieldType='input'
                    {...form.field('id')}
                    placeholder='(optional) shared pipeline key'
                />
            </FormSection>
        </>
    );
};

export default ExposureEditor;
