import FormField from '@/shared/ui/components/FormField';
import type { InputHTMLAttributes } from 'react';
import type { SelectOption } from '@/modules/plugin/contracts/select-option';

interface ArgumentFieldProps {
    label: string;
    name: string;
    fieldType?: 'input' | 'select' | 'checkbox' | 'textarea';
    value?: string | number | boolean;
    onChange: (value: string | number | boolean) => void;
    options?: SelectOption[];
    placeholder?: string;
    inputProps?: InputHTMLAttributes<HTMLInputElement>;
    rows?: number;
}

const ArgumentField = (props: ArgumentFieldProps) => (
    <FormField {...props} variant='inline' />
);

export default ArgumentField;
