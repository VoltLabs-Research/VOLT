// A smoke's Node program (`./x.program.ts?program`), as the source scripts/smoke.mjs builds it to.
declare module '*?program' {
    const source: string;
    export default source;
}
