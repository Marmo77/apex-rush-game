// three ships no typings and @types/three is outside the approved dependency list.
declare module 'three';
declare module '*.css';
// Vite dev server hot reload; undefined in the build and in Node.
interface ImportMeta {
  hot?: { accept(dependency: string, callback: (module: any) => void): void };
}
declare module 'three/addons/*';
