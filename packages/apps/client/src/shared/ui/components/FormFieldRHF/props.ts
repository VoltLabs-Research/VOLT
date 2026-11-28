import type { FormFieldChangeHandler, SharedFieldProps } from '@/shared/contracts/form-field';
import type { Control, FieldValues, Path } from 'react-hook-form';

export interface ControlledProps<TForm extends FieldValues> extends SharedFieldProps {
    name: Path<TForm>;
    control: Control<TForm>;
    value?: never;
    onChange?: never;
    onBlur?: never;
    fieldKey?: never;
    fieldValue?: never;
    onFieldChange?: never;
};

export interface UncontrolledProps extends SharedFieldProps {
    name?: string;
    control?: never;
    value?: string | number | boolean;
    onChange?: FormFieldChangeHandler;
    onBlur?: () => void;
    fieldKey?: never;
    fieldValue?: never;
    onFieldChange?: never;
};

export interface CanvasStyleProps extends SharedFieldProps {
    name?: never;
    control?: never;
    value?: never;
    onChange?: never;
    onBlur?: never;
    fieldKey: string;
    fieldValue: string | number | boolean;
    onFieldChange: (key: string, value: string | number | boolean) => void;
};

export type FormFieldRHFProps<TForm extends FieldValues = FieldValues> =
    | ControlledProps<TForm>
    | UncontrolledProps
    | CanvasStyleProps;
