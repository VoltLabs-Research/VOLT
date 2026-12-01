import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface ModifierEditorFormValues {
    key: string;
    name: string;
    author: string;
    license: string;
    version: string;
    homepage: string;
    description: string;
    category: string;
}

const MODIFIER_EDITOR_DEFAULT_VALUES = {
    key: '',
    name: '',
    author: '',
    license: '',
    version: '',
    homepage: '',
    description: '',
    category: ''
} satisfies ModifierEditorFormValues;

const ModifierEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<ModifierEditorFormValues>(node, 'modifier', MODIFIER_EDITOR_DEFAULT_VALUES);

    return (
        <>
            <FormSection title='Plugin Info'>
                <FormField
                    variant='inline'
                    label='Name'
                    fieldType='input'
                    {...form.field('name')}
                    placeholder='My Plugin'
                />
                <FormField
                    variant='inline'
                    label='Key'
                    fieldType='input'
                    {...form.field('key')}
                    placeholder='my-plugin'
                />
                <FormField
                    variant='inline'
                    label='Version'
                    fieldType='input'
                    {...form.field('version')}
                    placeholder='1.0.0'
                />
                <FormField
                    variant='inline'
                    label='Description'
                    fieldType='input'
                    {...form.field('description')}
                    placeholder='Plugin description…'
                />
                <FormField
                    variant='inline'
                    label='Category'
                    fieldType='input'
                    {...form.field('category')}
                    placeholder='Structure identification'
                />
            </FormSection>

            <FormSection title='Author'>
                <FormField
                    variant='inline'
                    label='Name'
                    fieldType='input'
                    {...form.field('author')}
                    placeholder='Your name'
                />
                <FormField
                    variant='inline'
                    label='License'
                    fieldType='input'
                    {...form.field('license')}
                    placeholder='MIT'
                />
                <FormField
                    variant='inline'
                    label='Homepage'
                    fieldType='input'
                    {...form.field('homepage')}
                    placeholder='https://…'
                />
            </FormSection>
        </>
    );
};

export default ModifierEditor;
