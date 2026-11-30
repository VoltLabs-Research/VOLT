import type { tags } from 'typia';

// `\S` is what a `trim()` check asks: a value of only whitespace counts as none. MinLength counts
// UTF-16 units, so four emoji make eight; it is a floor, and the web app checks the same one before
// sending.
type Password = string & tags.Pattern<'\\S'> & tags.MinLength<8>;

export interface SignInInput{
    email: string & tags.Pattern<'\\S'>;
    password: string & tags.Pattern<'\\S'>;
}

export interface SignUpInput{
    email: string & tags.Pattern<'\\S'>;
    firstName: string & tags.Pattern<'\\S'>;
    // May be empty: a single name signs up as the first name alone.
    lastName: string;
    password: Password;
}

export interface UpdatePasswordInput{
    passwordCurrent?: string;
    password: Password;
}

// Sent as JSON; a new avatar is sent instead as multipart, its file in the `avatar` field.
export interface UpdateAccountInput{
    firstName?: string;
    lastName?: string;
    fullName?: string;
    email?: string;
}
