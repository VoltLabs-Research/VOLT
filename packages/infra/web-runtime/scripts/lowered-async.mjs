// What the workers' bundles are built without: async functions, async generators and for await become
// generators driven through promise callbacks, so that every await resumes through
// Promise.prototype.then, which src/platform/async-context.ts carries the async context across. A
// native await resumes inside V8, where nothing can restore it.
export const LOWERED_ASYNC = { 'async-await': false, 'async-generator': false, 'for-await': false };
