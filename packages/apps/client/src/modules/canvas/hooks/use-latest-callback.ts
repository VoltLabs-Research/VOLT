import { useCallback, useLayoutEffect, useRef } from 'react';

// A function that keeps its identity across renders and always calls the latest `fn`. A readable-react
// mutation hands a new `run` on every render, so a handler memoized on it would change every render too,
// and every memoized row it reaches would render again.
const useLatestCallback = <Args extends unknown[], Result>(fn: (...args: Args) => Result) => {
    const fnRef = useRef(fn);
    useLayoutEffect(() => {
        fnRef.current = fn;
    });
    return useCallback((...args: Args) => fnRef.current(...args), []);
};

export default useLatestCallback;
