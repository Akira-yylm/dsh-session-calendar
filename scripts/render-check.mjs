// Dev check: renders the client module with a fake React to catch the kind of
// render-time ReferenceError that a syntax check cannot see. Run: node scripts/render-check.mjs
import fs from 'node:fs'

const target = new URL('../client.js', import.meta.url)
const source = fs.readFileSync(target, 'utf8')
  .replace('let settingsPinned = false', 'let settingsPinned = true')
  // force the photo branch in the settings panel
  .replace("      const { t, settings, panelRef, panelWidth, onRight, pinned, onTogglePin } = props\n      const look = settings.draft\n      const background = look.background", "      const { t, settings, panelRef, panelWidth, onRight, pinned, onTogglePin } = props\n      const look = settings.draft\n      const background = { ...look.background, mode: 'image', image: 'data:image/png;base64,' }")
  // Force the overlay open and the settings panel open, so both branches render.
  .replace('if (!sharedState.open) return null', '')
  .replace('const [settingsOpen, setSettingsOpen] = React.useState(settingsPinned)', 'const [settingsOpen, setSettingsOpen] = React.useState(true)')

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    const flat = []
    const push = (c) => {
      if (c === null || c === undefined || c === false || c === true) return
      if (Array.isArray(c)) { c.forEach(push); return }
      flat.push(c)
    }
    children.forEach(push)
    return { type, props: props || {}, children: flat }
  },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  useRef(initial) { return { current: initial } },
  useEffect() { return undefined },
  useLayoutEffect() { return undefined },
  useMemo(factory) { return factory() },
  useCallback(fn) { return fn },
  useSyncExternalStore(subscribe, getSnapshot) { return getSnapshot() },
}

const store = new Map()
store.set('dsh-session-calendar/settings/v1', JSON.stringify({
  active: '默认',
  profiles: { '默认': { background: { mode: 'image', image: 'data:image/png;base64,', imageX: 30, imageY: 70, imageZoom: 150, imageAlpha: 80, color: '#303136', alpha: 94 }, palette: ['#FC757B', '#F97F5F'], accent: '#4D6BFE', border: '', text: '', font: 'PingFang SC', fontWeight: '400', fontRecent: ['PingFang SC|400'], launchIcon: '', launchBorder: '', launchBg: '' } },
  draft: { background: { mode: 'image', image: 'data:image/png;base64,', imageX: 30, imageY: 70, imageZoom: 150, imageAlpha: 80, color: '#303136', alpha: 94 }, palette: ['#FC757B', '#F97F5F'], accent: '#4D6BFE', border: '', text: '', font: 'PingFang SC', fontWeight: '400', fontRecent: ['PingFang SC|400'], launchIcon: '', launchBorder: '', launchBg: '' },
}))
const localStorageStub = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
}

globalThis.window = {
  localStorage: localStorageStub,
  addEventListener() {}, removeEventListener() {},
  setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id),
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  innerWidth: 1280, innerHeight: 800,
  queryLocalFonts: undefined,
  __ModuleLoader__: {
    load({ factory }) {
      globalThis.__factory = factory
    },
  },
}
globalThis.document = {
  addEventListener() {}, removeEventListener() {},
  documentElement: { dataset: {} },
  head: { appendChild() {} },
  createElement: () => ({ setAttribute() {}, appendChild() {}, style: {}, textContent: '' }),
  querySelector: () => null,
  activeElement: null,
}
globalThis.Element = class Element {}
globalThis.Node = class Node {}
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node' }, configurable: true })

// node --check style eval
new Function(source.replace('window.__ModuleLoader__.load(', 'globalThis.window.__ModuleLoader__.load('))()

const require = (name) => {
  if (name === 'react') return React
  return {}
}
const api = globalThis.__factory(require)

let failed = 0
const invoked = new Set()
const classes = new Set()
function walk(node, depth = 0) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { node.forEach((c) => walk(c, depth)); return }
  if (typeof node !== 'object') return
  if (node.type !== undefined) {
    const type = node.type
    if (typeof type === 'function') {
      invoked.add(type.name || 'anonymous')
    }
    if (typeof node.props?.className === 'string') classes.add(node.props.className.split(' ')[0])
    if (typeof type === 'function') {
      try {
        const out = type({ ...node.props, children: node.children })
        walk(out, depth + 1)
      } catch (error) {
        failed += 1
        console.log('RENDER ERROR in', type.name || 'anonymous', '->', error.message)
        console.log(String(error.stack).split('\n').slice(0, 4).join('\n'))
      }
      return
    }
    walk(node.children, depth + 1)
    return
  }
  walk(node.children, depth + 1)
}

// call apply() with a fake ctx so the registered components are captured
const registrations = []
const ctx = {
  effect: (fn) => { const cleanup = fn(); return () => { if (typeof cleanup === 'function') cleanup() } },
  locale: { register: () => ({}) },
  slots: {
    inject: (name, fn) => fn(),
    register: (config, component) => { registrations.push({ config, component }); return () => {} },
  },
  uiWorkspace: { openSession: () => {} },
}
api.apply(ctx)
console.log('registered:', registrations.map((entry) => entry.config.name + ' / ' + (entry.component.name || 'anon')))

const t = (key) => key
let rendered = 0
let leaves = 0
const originalWalk = walk
walk = function (node, depth) {
  if (node && typeof node === 'object' && typeof node.type === 'string') leaves += 1
  return originalWalk(node, depth)
}
for (const { config, component } of registrations) {
  try {
    walk(React.createElement(component, {
      t,
      openSession: () => {},
      useSessions: () => [],
      useWorkspaces: () => [],
    }))
    rendered += 1
    console.log('rendered', config.name)
  } catch (error) {
    failed += 1
    console.log('RENDER ERROR in', config.name, '->', error.message)
    console.log(String(error.stack).split('\n').slice(0, 5).join('\n'))
  }
}
console.log('components invoked:', [...invoked].join(', '))
console.log('key classes:', ['sc-pad', 'sc-photo', 'sc-card', 'sc-side', 'sc-shell', 'sc-filePick'].map((name) => name + '=' + classes.has(name)).join(' '))
console.log(rendered + ' component(s) rendered,', failed === 0 ? 'NO RENDER ERRORS' : failed + ' RENDER ERROR(S)')
