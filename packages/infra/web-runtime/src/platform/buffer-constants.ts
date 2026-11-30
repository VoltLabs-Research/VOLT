// Node's `buffer.constants`, which the npm Buffer (feross/buffer) has only as `kMaxLength`. thread-stream
// (pino's transports) sizes its writes by them. Every bundle's buffer is this one module, patched once.
import buffer from 'buffer';

// V8's longest string on 64-bit platforms, which Node reports.
const MAX_STRING_LENGTH = 2 ** 29 - 24;

const patched = buffer as typeof buffer & { constants?: { MAX_LENGTH: number; MAX_STRING_LENGTH: number } };
patched.constants ??= { MAX_LENGTH: buffer.kMaxLength, MAX_STRING_LENGTH };
