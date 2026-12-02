import { ListBox, Select } from '@heroui/react';
import OptionListBoxItem from '@/shared/ui/components/OptionListBoxItem';

import type { SelectOption } from '@/shared/contracts/form-field';

interface OptionSelectProps {
    options: SelectOption[];
    value: string | null;
    onChange: (value: string) => void;
    // One of the two names the control: a visible label's id, or a label of its own.
    ariaLabel?: string;
    ariaLabelledBy?: string;
    placeholder?: string;
    isDisabled?: boolean;
    triggerClassName?: string;
}

// A required choice outside a form: clearing the selection is ignored, so onChange always gets a value.
const OptionSelect = ({
    options,
    value,
    onChange,
    ariaLabel,
    ariaLabelledBy,
    placeholder,
    isDisabled = false,
    triggerClassName
}: OptionSelectProps) => (
    <Select
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        selectedKey={value}
        onSelectionChange={(key) => {
            if (key === null) {
                return;
            }

            onChange(String(key));
        }}
        placeholder={placeholder}
        isDisabled={isDisabled}
        fullWidth
        className='min-w-0'
    >
        <Select.Trigger className={triggerClassName}>
            <Select.Value className='min-w-0 truncate'>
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

export default OptionSelect;
