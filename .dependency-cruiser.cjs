/**
 * Architecture boundaries (see ARCHITECTURE.md). `npm run lint` fails when a rule is broken.
 *
 *   core            pure TypeScript shared by every layer (no Electron, Node or React)
 *   modules         main-process application logic (pure; talks to the platform through ports)
 *   infrastructure  adapters: Electron, SQLite, file system, adblock, logging
 *   bootstrap       composition root and Electron lifecycle
 *   preload         the only bridge between the UI and the main process
 *   renderer        React UI (browser APIs only)
 */
const NODE_BUILTINS =
  '^(node:)?(assert|buffer|child_process|crypto|events|fs|http|https|net|os|path|process|sqlite|stream|timers|url|util|worker_threads|zlib)(/|$)'

/** Resolved paths of Electron-only and React packages. */
const ELECTRON = '^node_modules/(electron|electron-[^/]+|@ghostery)/'
const REACT = '^node_modules/(react|react-dom|radix-ui|zustand)/'

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies make modules impossible to change independently.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-is-pure',
      severity: 'error',
      comment: 'src/core is shared by the UI and the main process: no Electron, Node built-ins, React or other layers.',
      from: { path: '^src/core' },
      to: {
        path: ['^src/(modules|infrastructure|bootstrap|preload|renderer)', ELECTRON, REACT, NODE_BUILTINS],
      },
    },
    {
      name: 'core-no-node-builtins',
      severity: 'error',
      from: { path: '^src/core' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'modules-are-platform-independent',
      severity: 'error',
      comment: 'Application logic reaches Electron, SQLite and the file system only through ports implemented in infrastructure.',
      from: { path: '^src/modules' },
      to: { path: ['^src/(infrastructure|bootstrap|preload|renderer)', ELECTRON, REACT] },
    },
    {
      name: 'modules-no-node-builtins',
      severity: 'error',
      from: { path: '^src/modules' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'renderer-is-sandboxed',
      severity: 'error',
      comment: 'The UI runs in a sandboxed renderer: platform access only through the preload bridge (window.ze).',
      from: { path: '^src/renderer' },
      to: { path: ['^src/(modules|infrastructure|bootstrap|preload)', ELECTRON] },
    },
    {
      name: 'renderer-no-node-builtins',
      severity: 'error',
      from: { path: '^src/renderer' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'preload-is-minimal',
      severity: 'error',
      comment: 'The preload exposes the typed IPC contract only.',
      from: { path: '^src/preload' },
      to: { path: ['^src/(modules|infrastructure|bootstrap|renderer)'] },
    },
    {
      name: 'infrastructure-not-ui',
      severity: 'error',
      from: { path: '^src/infrastructure' },
      to: { path: ['^src/(bootstrap|renderer|preload)'] },
    },
    {
      name: 'no-test-code-in-app',
      severity: 'error',
      comment: 'The test website and fixtures are never part of the application.',
      from: { path: '^src' },
      to: { path: '^tests' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(out|dist|release)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.tests.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
  },
}
