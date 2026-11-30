import DefaultFieldRenderer from './DefaultFieldRenderer';
import InlineCanvasFieldRenderer from './InlineCanvasFieldRenderer';
import type { ControllerField, SharedFieldProps } from '@/shared/contracts/form-field';

export type FieldValue = string | number | boolean;

/**
 * A field of a form. `{...form.field('email')}` from readable-react's useForm gives it its name,
 * value, onChange (the value, not an event), onBlur and error; a field that belongs to no form
 * passes them itself.
 */
export interface FormFieldProps<V extends FieldValue = string> extends Omit<SharedFieldProps, 'error'> {
    name?: string;
    // Unset draws an empty field: a form's optional field starts that way.
    value?: V;
    onChange: (value: V) => void;
    onBlur?: () => void;
    isInvalid?: boolean;
    errorMessage?: string;
}

const noop = (): void => {};

// A color input hands over its change event; every other control hands over the value.
const valueOf = (next: unknown): unknown => (
    typeof next === 'object' && next !== null && 'target' in next
        ? (next as { target: { value: unknown } }).target.value
        : next
);

const FormField = <V extends FieldValue = string>({
    name = '',
    value,
    onChange,
    onBlur = noop,
    isInvalid,
    errorMessage,
    ...display
}: FormFieldProps<V>) => {
    const field: ControllerField = {
        name,
        value,
        onChange: (next) => onChange(valueOf(next) as V),
        onBlur,
        ref: noop
    };
    const error = isInvalid === false ? undefined : errorMessage;
    const variant = display.variant ?? 'default';
    const Renderer = variant === 'default' ? DefaultFieldRenderer : InlineCanvasFieldRenderer;

    return (
        <Renderer
            field={field}
            error={error}
            label={display.label}
            fieldType={display.fieldType ?? 'input'}
            placeholder={display.placeholder}
            icon={display.icon}
            options={display.options ?? []}
            rows={display.rows ?? 3}
            className={display.className ?? ''}
            disabled={display.disabled ?? false}
            type={display.type}
            autoFocus={display.autoFocus ?? false}
            variant={variant}
            suggestions={display.suggestions}
            onFetchSuggestions={display.onFetchSuggestions}
            autocomplete={display.autocomplete}
            inputProps={display.inputProps}
            isLoading={display.isLoading ?? false}
        />
    );
};

export default FormField;
