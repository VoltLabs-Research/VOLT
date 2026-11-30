import FormField from '@/shared/ui/components/FormField';
import { Modal } from '@/shared/ui/modal/Modal';
import ModalFooterActions from '@/shared/ui/components/ModalFooterActions';
import { useCallback } from 'react';
import type { InputHTMLAttributes, KeyboardEvent } from 'react';
import type { ModalFooterAction } from '@/shared/ui/components/ModalFooterActions';

interface TextInputModalProps {
    modalId: string;
    modalTitle: string;
    description: string;
    fieldLabel: string;
    placeholder: string;
    value: string;
    error?: string;
    autoFocus?: boolean;
    primaryLabel: string;
    submitDisabled: boolean;
    isSubmitting: boolean;
    primaryIsLoading?: boolean;
    inputProps?: InputHTMLAttributes<HTMLInputElement>;
    onValueChange: (value: string) => void;
    onSubmit: () => void | Promise<void>;
    onCancel: () => void;
    onClose: () => void;
};

const TextInputModal = ({
    modalId,
    modalTitle,
    description,
    fieldLabel,
    placeholder,
    value,
    error,
    autoFocus = false,
    primaryLabel,
    submitDisabled,
    isSubmitting,
    primaryIsLoading,
    inputProps,
    onValueChange,
    onSubmit,
    onCancel,
    onClose
}: TextInputModalProps) => {
    const handleKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
        inputProps?.onKeyDown?.(event);
        if (event.defaultPrevented || event.key !== 'Enter') {
            return;
        }

        event.preventDefault();
        onSubmit();
    }, [inputProps, onSubmit]);

    const mergedInputProps: InputHTMLAttributes<HTMLInputElement> = {
        ...inputProps,
        onKeyDown: handleKeyDown
    };

    const secondaryAction: ModalFooterAction = {
        label: 'Cancel',
        onPress: onCancel,
        isDisabled: isSubmitting
    };

    const primaryAction: ModalFooterAction = {
        label: primaryLabel,
        onPress: onSubmit,
        isDisabled: submitDisabled,
        ...(primaryIsLoading === undefined ? {} : { isPending: primaryIsLoading })
    };

    return (
        <Modal
            id={modalId}
            title={modalTitle}
            description={description}
            onClose={onClose}
            footer={<ModalFooterActions primary={primaryAction} secondary={secondaryAction} />}
        >
            <FormField
                label={fieldLabel}
                placeholder={placeholder}
                autoFocus={autoFocus}
                value={value}
                onChange={onValueChange}
                inputProps={mergedInputProps}
                errorMessage={error}
            />
        </Modal>
    );
};

export default TextInputModal;
