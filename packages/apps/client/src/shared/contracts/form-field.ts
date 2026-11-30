import type { ChangeEvent, InputHTMLAttributes, ReactNode, RefCallback } from 'react';

export interface SelectOption {
    value: string;
    title: string;
    description?: string;
};

interface SyntheticInputTarget {
    name: string;
    value: string;
};

export interface SyntheticChangeEvent {
    target: SyntheticInputTarget;
    currentTarget: SyntheticInputTarget;
};

export type FormFieldChangeEvent = ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> | SyntheticChangeEvent;
export type FormFieldChangeHandler = {
    bivarianceHack(event: FormFieldChangeEvent): void;
}['bivarianceHack'];

export interface FormFieldAutocompleteOption {
    value: string;
    label?: string;
};

interface FormFieldAutocompleteConfig {
    trigger?: string;
    options: Array<string | number | FormFieldAutocompleteOption>;
    maxItems?: number;
};

export interface SharedFieldProps {
    label?: string;
    fieldType?: 'input' | 'select' | 'checkbox' | 'textarea' | 'color';
    placeholder?: string;
    icon?: ReactNode;
    options?: SelectOption[];
    rows?: number;
    className?: string;
    disabled?: boolean;
    type?: string;
    autoFocus?: boolean;
    variant?: 'default' | 'inline' | 'canvas';
    suggestions?: Array<string | number>;
    onFetchSuggestions?: () => void;
    autocomplete?: FormFieldAutocompleteConfig;
    inputProps?: InputHTMLAttributes<HTMLInputElement>;
    isLoading?: boolean;
    error?: string;
};

export interface ControllerField {
    value: unknown;
    onChange: (...args: unknown[]) => void;
    onBlur: () => void;
    name: string;
    ref: RefCallback<HTMLInputElement | HTMLTextAreaElement>;
};

export interface FieldStatusAriaProps {
    'aria-describedby': string | undefined;
    'aria-invalid': true | undefined;
    'aria-errormessage': string | undefined;
};

export interface FieldRendererProps {
    field: ControllerField;
    error?: string;
    label?: string;
    fieldType: 'input' | 'select' | 'checkbox' | 'textarea' | 'color';
    placeholder?: string;
    icon?: ReactNode;
    options: SelectOption[];
    rows: number;
    className: string;
    disabled: boolean;
    type?: string;
    autoFocus: boolean;
    variant: 'default' | 'inline' | 'canvas';
    suggestions?: Array<string | number>;
    onFetchSuggestions?: () => void;
    autocomplete?: FormFieldAutocompleteConfig;
    inputProps?: InputHTMLAttributes<HTMLInputElement>;
    isLoading: boolean;
};
