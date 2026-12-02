import { ListBox, Select, Switch } from '@heroui/react';
import type { ControllerField, FieldStatusAriaProps, SelectOption } from '@/shared/contracts/form-field';
import OptionListBoxItem from '@/shared/ui/components/OptionListBoxItem';

interface FieldChoiceControlProps {
    field: ControllerField;
    fieldId: string;
    disabled: boolean;
    isInvalid: boolean;
    ariaLabelledBy: string | undefined;
    fieldStatusAriaProps: FieldStatusAriaProps;
}

interface FieldSelectProps extends FieldChoiceControlProps {
    options: SelectOption[];
    placeholder?: string;
    className?: string;
    triggerClassName?: string;
    valueClassName?: string;
}

export const FieldSelect = ({
    field,
    fieldId,
    disabled,
    isInvalid,
    ariaLabelledBy,
    fieldStatusAriaProps,
    options,
    placeholder,
    className,
    triggerClassName,
    valueClassName
}: FieldSelectProps) => (
    <Select
        id={fieldId}
        className={className}
        // An empty string would select nothing yet hide the placeholder; null keeps the placeholder visible.
        selectedKey={String(field.value ?? '') || null}
        onSelectionChange={(key) => field.onChange(key === null ? '' : String(key))}
        placeholder={placeholder}
        isDisabled={disabled}
        isInvalid={isInvalid}
        validationBehavior='aria'
        fullWidth
        aria-labelledby={ariaLabelledBy}
        aria-describedby={fieldStatusAriaProps['aria-describedby']}
        aria-errormessage={fieldStatusAriaProps['aria-errormessage']}
    >
        <Select.Trigger className={triggerClassName}>
            <Select.Value className={valueClassName}>
                {({ isPlaceholder, selectedText, defaultChildren }) => (
                    isPlaceholder ? defaultChildren : selectedText
                )}
            </Select.Value>
            <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
            <ListBox>
                {options.map((option) => (
                    <OptionListBoxItem key={option.value} option={option} />
                ))}
            </ListBox>
        </Select.Popover>
    </Select>
);

interface FieldSwitchProps extends FieldChoiceControlProps {
    size?: 'sm' | 'md';
}

export const FieldSwitch = ({
    field,
    fieldId,
    disabled,
    isInvalid,
    ariaLabelledBy,
    fieldStatusAriaProps,
    size
}: FieldSwitchProps) => (
    <Switch
        id={fieldId}
        size={size}
        isSelected={Boolean(field.value)}
        onChange={(next) => field.onChange(next)}
        isDisabled={disabled}
        isInvalid={isInvalid}
        validationBehavior='aria'
        aria-labelledby={ariaLabelledBy}
        aria-describedby={fieldStatusAriaProps['aria-describedby']}
        aria-errormessage={fieldStatusAriaProps['aria-errormessage']}
    >
        <Switch.Content>
            <Switch.Control>
                <Switch.Thumb />
            </Switch.Control>
        </Switch.Content>
    </Switch>
);
