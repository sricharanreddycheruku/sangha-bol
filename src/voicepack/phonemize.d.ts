// espeak-ng built to wasm by piper-phonemize; the package ships no types
declare module '@diffusionstudio/piper-wasm/build/piper_phonemize.js' {
  const create: (m: Record<string, unknown>) => Promise<{ callMain(args: string[]): void }>;
  export default create;
}
