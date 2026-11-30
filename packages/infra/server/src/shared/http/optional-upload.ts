import { formOf, type UploadOptions } from '@pollium/readable/http/multipart';
import { createParamDecorator } from '@pollium/readable/http/params';

// The file of a field when the request is a form that carries one, undefined otherwise, under the same
// limits and filters as @UploadedFile, which refuses a request without the file. For a route that takes
// either a JSON body or a form with a file in it.
export const OptionalUploadedFile = (options: UploadOptions): ParameterDecorator => {
    const upload = { ...options };

    return createParamDecorator(async (req) => (await formOf(req, [upload])).files.get(upload));
};
