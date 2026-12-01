// Injected into every backend bundle: free references to `process` and `Buffer` resolve here, as
// they resolve to Node's globals on a Node machine. It runs first, so it also installs the async context.
import './async-context-global';
import { Buffer } from 'buffer';
import './buffer-base64url';
import './buffer-constants';
import browserProcess from './process';

Object.assign(globalThis, { process: browserProcess, Buffer, global: globalThis });

export { browserProcess as process, Buffer };
