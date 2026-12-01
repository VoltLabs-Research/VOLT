// Installs ./async-context in the worker before any of its code schedules a callback.
import { installAsyncContext } from './async-context';

installAsyncContext();

export {};
