/** Vite's build-time `import.meta.glob` (used to bundle SQL migrations into the main process). */
interface ImportMeta {
  glob<T>(pattern: string, options: { query: '?raw'; import: 'default'; eager: true }): Record<string, T>
}
