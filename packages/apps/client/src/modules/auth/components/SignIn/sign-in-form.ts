import type { Form } from '@pollium/readable-react/forms/useForm';

export interface SignInValues {
    email: string;
    fullName: string;
    password: string;
    passwordConfirm: string;
}

export type SignInForm = Form<SignInValues, void>;
