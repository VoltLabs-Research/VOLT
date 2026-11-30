// The memory a page's programs run in. Every backend, process and thread is a worker of the page's
// renderer process, and their JavaScript heaps share one limit: when any of them reaches it, V8 ends
// the whole process, the page with it. Chromium reports that limit only to the page, so the page
// hands it to its workers as their machine's memory; the device's memory counts when it is lower.
const GIB = 1024 ** 3;

export const pageMachineMemory = (): number => {
    const deviceMemory = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) * GIB;
    const heapLimit = (performance as Performance & { memory?: { jsHeapSizeLimit: number } }).memory?.jsHeapSizeLimit;
    return heapLimit ? Math.min(deviceMemory, heapLimit) : deviceMemory;
};
