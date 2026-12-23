/**
 * Joins the kernel's files into one module. An AudioWorklet or Worker started
 * from a Blob cannot import its neighbours, so the files go in dependency order
 * and their import lines come out. Names must therefore be unique across files;
 * kernel.test.ts checks that the result still runs.
 */
export function joinModules(sources: string[]) {
  return sources.map((source) => source.replace(/^import .*$/gm, '')).join('\n');
}
