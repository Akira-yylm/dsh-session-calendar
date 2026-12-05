/**
 * Client half: the 「会话日历」 row under the sidebar's Free-session button and
 * the small month calendar it opens beside the left column.
 *
 * Placement: the sidebar's New-session row (and the Free-session row the
 * free-deepseek plugin stacks under it) is the `sidebar.session.action` HOC
 * seat. This layer registers with `order: -1`, so it is the outermost layer:
 * it receives the already-decorated row as `children`, renders it unchanged,
 * and appends its own row underneath. The wrapper mirrors the Free-session
 * row's column so the two rows stack exactly like the shell's own buttons, and
 * the row uses the same border and radius as the two rows above it.
 *
 * The window itself is a `shell.overlay` entry: that layer sits above every
 * column and outside their scroll containers, and its own root is click-through,
 * so only the card itself takes pointer events. The card is placed from the
 * trigger button's live bounding rect (our own element, never another
 * plugin's DOM) and closes on outside pointer-down, Escape, or a window resize.
 * Its surface follows the host's own floating-card recipe (`--dsw-specific-menu`
 * + `--dsw-elevation-prominent`), and the calendar grid follows the host date
 * picker's cell geometry and selection tokens.
 *
 * Data: the Client already owns Workspaces (`useWorkspaces`), Session rows and
 * titles (`useSessions`), so this half only fetches creation times from the
 * bundle's own Host route, then joins on `SessionId`. Days are bucketed in the
 * reader's browser time zone. Grouping follows the sidebar's Workspace order,
 * and a Session whose directory is no longer a registered Workspace falls back
 * to its folder-name group.
 */

window.__ModuleLoader__.load({
  id: '@akira-yylm/session-calendar',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Client locale namespace, also the registration `locale` for both seats. */
    const NS = 'sessionCalendar'
    /** Same-origin Host route that reports Session creation times. */
    const CREATED_PATH = '/dsh-session-calendar/created.json'
    /** Preferred card width in CSS pixels; narrow windows shrink it. */
    const CARD_WIDTH = 360
    /** Grid rows are fixed at six weeks so the card height never jumps. */
    const GRID_WEEKS = 6
    /**
     * The eight accent colours chosen for Workspaces, in family order:
     * coral → orange → peach → cream → green → teal → blue.
     */
    const PALETTE = ['#FC757B', '#F97F5F', '#FAA26F', '#FDCD94', '#FEE199', '#B0D6A9', '#65BDBA', '#3C9BC9']

    /** The background the card ships with: the host's own menu surface. */
    const DEFAULT_BACKGROUND = { mode: 'default', color: '#303136', alpha: 94, image: '', imageAlpha: 60, imageX: 50, imageY: 50, imageZoom: 100 }

    /**
     * Read the theme's resolved menu colour so "colour" mode starts from the
     * look the reader already has instead of a black swatch. Accepts the
     * `rgb()/rgba()` form a computed style returns.
     */
    function parseCssColor(raw) {
      const text = String(raw).trim()
      const match = /^rgba?\(([^)]+)\)$/i.exec(text)
      if (match === null) return null
      const parts = match[1].split(/[\s,/]+/).filter((part) => part !== '').map(Number)
      if (parts.length < 3 || parts.slice(0, 3).some((value) => !Number.isFinite(value))) return null
      return {
        color: toHex(parts.slice(0, 3)),
        alpha: parts.length > 3 && Number.isFinite(parts[3]) ? Math.round(parts[3] * 100) : 100,
      }
    }

    /** An independent copy of a look, so a saved profile never aliases the draft. */
    function cloneLook(look) {
      return {
        ...look,
        background: { ...look.background },
        palette: look.palette.slice(),
        fontRecent: look.fontRecent.slice(0, 3),
      }
    }

    /** The brand blue the controls select with; customisable like the rest. */
    const DEFAULT_ACCENT = '#4D6BFE'

    /**
     * One complete look: a background, the interface colour family, the selected
     * colour, and optional overrides for borders, text and the font. An empty
     * string means "keep the host's own value".
     */
    function defaultSettings() {
      return {
        background: { ...DEFAULT_BACKGROUND },
        palette: PALETTE.slice(),
        accent: DEFAULT_ACCENT,
        border: '',
        text: '',
        font: '',
        fontWeight: '',
        // The last three chosen families, shown above the separator.
        fontRecent: [],
        // The sidebar row can deviate from the rest.
        launchIcon: '',
        launchText: '',
        launchBorder: '',
        launchBg: '',
      }
    }

    // ---------------------------------------------------------------------
    // Workspace colours.
    //
    // A Workspace keeps one colour so the dots on the calendar and the rows of
    // the day list agree. Which of the eight it gets depends on how many
    // Workspaces exist, so that N Workspaces are spread as far apart as the
    // family allows:
    //
    // - 8 divides N (1, 2, 4, 8): step through the eight, e.g. four
    //   Workspaces take colours 1, 3, 5, 7.
    // - otherwise the family is resampled at the smallest size that holds a
    //   whole number of picks (three Workspaces need nine stops), and the picks
    //   include both ends, e.g. 1, 5, 9 — the last one is the blue end.
    // ---------------------------------------------------------------------

    /** Parse `#RRGGBB` into `[r, g, b]`; invalid input falls back to black. */
    function toRgb(hex) {
      const value = String(hex).replace('#', '')
      if (value.length !== 6) return [0, 0, 0]
      const red = Number.parseInt(value.slice(0, 2), 16)
      const green = Number.parseInt(value.slice(2, 4), 16)
      const blue = Number.parseInt(value.slice(4, 6), 16)
      if (!Number.isFinite(red) || !Number.isFinite(green) || !Number.isFinite(blue)) return [0, 0, 0]
      return [red, green, blue]
    }

    /** Format `[r, g, b]` as `#RRGGBB`, matching the uppercase palette. */
    function toHex(rgb) {
      return '#' + rgb
        .map((channel) => {
          const clamped = Math.max(0, Math.min(255, Math.round(channel)))
          return clamped.toString(16).padStart(2, '0').toUpperCase()
        })
        .join('')
    }

    /**
     * Sample the family curve at `size` evenly spaced stops. The curve runs
     * through {@link PALETTE}, so `size === PALETTE.length` returns the eight
     * chosen colours unchanged and any other size is the same family resampled.
     */
    function familyStops(size, palette = PALETTE) {
      const last = palette.length - 1
      const stops = []
      for (let index = 0; index < size; index += 1) {
        const position = size <= 1 ? 0 : (index / (size - 1)) * last
        const lower = Math.min(Math.floor(position), last - 1)
        const fraction = position - lower
        const from = toRgb(palette[lower])
        const to = toRgb(palette[lower + 1])
        stops.push(toHex([
          from[0] + (to[0] - from[0]) * fraction,
          from[1] + (to[1] - from[1]) * fraction,
          from[2] + (to[2] - from[2]) * fraction,
        ]))
      }
      return stops
    }

    /** The colours for `count` Workspaces, in Workspace order. */
    function workspacePalette(count, palette = PALETTE) {
      if (count <= 0) return []
      if (count <= palette.length && palette.length % count === 0) {
        const step = palette.length / count
        const picked = []
        for (let index = 0; index < count; index += 1) picked.push(palette[index * step])
        return picked
      }
      let size = palette.length
      while (size % count !== 0) size += 1
      const stops = familyStops(size, palette)
      const picked = []
      for (let index = 0; index < count; index += 1) {
        const position = count === 1 ? 0 : (index * (size - 1)) / (count - 1)
        picked.push(stops[Math.round(position)])
      }
      return picked
    }

    /** Memoised `workspacePalette`, because it runs on every render. */
    const paletteCache = new Map()
    function paletteFor(count, palette = PALETTE) {
      const key = count + '|' + palette.join(',')
      if (!paletteCache.has(key)) paletteCache.set(key, workspacePalette(count, palette))
      return paletteCache.get(key)
    }

    /**
     * The paint for one day's frame: the single colour when only one Workspace
     * created sessions that day, otherwise a gradient stopping at each of them.
     */
    /**
     * The picked day is filled with the same colours its frame uses — a solid
     * wash for one Workspace, an angular run around the cell's centre through
     * all of them when the day touches several — at this alpha.
     */
    function dayFill(colors) {
      if (colors.length === 0) return undefined
      const wash = (color) => 'color-mix(in srgb, ' + color + ' 50%, transparent)'
      if (colors.length === 1) return wash(colors[0])
      const step = 360 / colors.length
      const stops = colors.map((color, index) => wash(color) + ' ' + Math.round(index * step) + 'deg')
      stops.push(wash(colors[0]) + ' 360deg')
      return 'conic-gradient(from 0deg at 50% 50%, ' + stops.join(', ') + ')'
    }

    function dayRing(colors) {
      if (colors.length === 0) return undefined
      if (colors.length === 1) return colors[0]
      // A thin frame sits at one radius, so a radial run would show a single
      // colour there. Centring an angular gradient on the same point gives each
      // Workspace its own wedge around the cell instead.
      const step = 360 / colors.length
      const stops = colors.map((color, index) => color + ' ' + Math.round(index * step) + 'deg')
      stops.push(colors[0] + ' 360deg')
      return 'conic-gradient(from 0deg at 50% 50%, ' + stops.join(', ') + ')'
    }

    /** Distinct Workspace colour indexes a day needs dots for, in one row. */
    const MAX_DAY_DOTS = 8
    function dayColorIndexes(groups) {
      const indexes = []
      for (const group of groups) {
        if (!indexes.includes(group.colorIndex)) indexes.push(group.colorIndex)
      }
      indexes.sort((left, right) => {
        if (left < 0) return 1
        if (right < 0) return -1
        return left - right
      })
      return indexes.slice(0, MAX_DAY_DOTS)
    }

    // ---------------------------------------------------------------------
    // Copy. Chinese is also the runtime fallback when a seat omits `t`.
    // ---------------------------------------------------------------------

    const zh = {
      entry: '会话日历',
      panel: '会话日历',
      open: '打开会话日历',
      'mode.first': '首次',
      'mode.last': '最近',
      'mode.switch': '按第一次对话时间 / 按最近一次对话时间',
      close: '关闭会话日历',
      settings: '外观设置',
      theme: '主题色',
      accentColor: '选中色',
      borderColor: '边框颜色',
      textColor: '文字颜色',
      fontFamily: '字体',
      fontDefault: '默认字体',
      searchFont: '搜索字体…',
      noFontMatch: '没有匹配的字体',
      pluginButton: '插件按钮',
      resetValue: '点击恢复默认',
      launchIcon: '入口图标',
      launchText: '插件字体',
      launchBorder: '入口边框',
      launchBg: '入口背景',
      auto: '自动',
      defaultAccent: '默认',
      background: '背景',
      bgDefault: '默认',
      bgColor: '纯色',
      bgImage: '照片',
      color: '颜色',
      opacity: '透明度',
      zoom: '缩放',
      pickImage: '选择本地照片',
      replaceImage: '更换照片',
      removeImage: '移除照片',
      photoPosition: '拖动调整照片位置',
      resetPosition: '恢复默认位置',
      photoPositionHint: '拖动调整位置；滚轮缩放；方向键微调',
      palette: '主界面色系',
      resetPalette: '默认',
      addColor: '添加一个颜色',
      moveLeft: '左移一位',
      moveRight: '右移一位',
      removeColor: '删除选中的颜色',
      profiles: '配置文件',
      saveProfile: '保存到当前配置',
      saveAsProfile: '另存为',
      renameProfile: '重命名',
      pin: '固定：重新打开日历时保留设置面板',
      unpin: '取消固定：重新打开日历时不显示设置面板',
      deleteProfile: '删除配置',
      profileName: '新配置名称',
      untitledProfile: '未命名配置',
      today: '今天',
      prevMonth: '上个月',
      nextMonth: '下个月',
      loading: '正在读取会话…',
      errorTitle: '读不到会话创建时间',
      errorBody: '会话日历需要宿主返回创建时间的接口。刷新页面后可以重试。',
      retry: '重试',
      untitled: '未命名会话',
      unknownWorkspace: '未归属工作区',
      'emptyDay.first': '这一天没有创建会话',
      'emptyDay.last': '这一天没有进行对话',
      emptyDay: '这一天没有创建会话',
      monthLabel: '{year}年{month}月',
      dayLabel: '{month}月{day}日 周{weekday}',
      'dayWithCount.first': '{month}月{day}日，创建了 {count} 个会话',
      'dayWithCount.last': '{month}月{day}日，有 {count} 个会话进行了对话',
      dayWithCount: '{month}月{day}日，创建了 {count} 个会话',
      dayCount: '共 {count} 个会话',
      'weekday.0': '日',
      'weekday.1': '一',
      'weekday.2': '二',
      'weekday.3': '三',
      'weekday.4': '四',
      'weekday.5': '五',
      'weekday.6': '六',
      'month.0': '1',
      'month.1': '2',
      'month.2': '3',
      'month.3': '4',
      'month.4': '5',
      'month.5': '6',
      'month.6': '7',
      'month.7': '8',
      'month.8': '9',
      'month.9': '10',
      'month.10': '11',
      'month.11': '12',
    }

    const en = {
      entry: 'Session calendar',
      panel: 'Session calendar',
      open: 'Open the session calendar',
      'mode.first': 'First',
      'mode.last': 'Latest',
      'mode.switch': 'Group by first prompt or by latest conversation',
      close: 'Close the session calendar',
      settings: 'Appearance',
      theme: 'Theme colours',
      accentColor: 'Selected',
      borderColor: 'Borders',
      textColor: 'Text',
      fontFamily: 'Font',
      fontDefault: 'Default font',
      searchFont: 'Search fonts…',
      noFontMatch: 'No matching font',
      pluginButton: 'Plugin button',
      resetValue: 'Click to reset',
      launchIcon: 'Button icon',
      launchText: 'Button text',
      launchBorder: 'Button border',
      launchBg: 'Button background',
      auto: 'Auto',
      defaultAccent: 'Default',
      background: 'Background',
      bgDefault: 'Default',
      bgColor: 'Colour',
      bgImage: 'Photo',
      color: 'Colour',
      opacity: 'Opacity',
      zoom: 'Zoom',
      pickImage: 'Choose a local photo',
      replaceImage: 'Replace the photo',
      removeImage: 'Remove the photo',
      photoPosition: 'Drag to position the photo',
      resetPosition: 'Reset position',
      photoPositionHint: 'Drag to position; wheel to zoom; arrow keys to nudge',
      palette: 'Interface colours',
      resetPalette: 'Default',
      addColor: 'Add a colour',
      moveLeft: 'Move left',
      moveRight: 'Move right',
      removeColor: 'Remove the picked colour',
      profiles: 'Profile files',
      saveProfile: 'Save to this profile',
      saveAsProfile: 'Save as',
      renameProfile: 'Rename',
      pin: 'Keep the editor open when the calendar reopens',
      unpin: 'Do not keep the editor open when the calendar reopens',
      deleteProfile: 'Delete profile',
      profileName: 'New profile name',
      untitledProfile: 'Untitled profile',
      today: 'Today',
      prevMonth: 'Previous month',
      nextMonth: 'Next month',
      loading: 'Reading sessions…',
      errorTitle: 'Session creation times are unavailable',
      errorBody: 'The calendar needs its host route that reports creation times. Reload the page and retry.',
      retry: 'Retry',
      untitled: 'Untitled session',
      unknownWorkspace: 'No workspace',
      'emptyDay.first': 'No sessions were created on this day',
      'emptyDay.last': 'No conversation took place on this day',
      emptyDay: 'No sessions were created on this day',
      monthLabel: '{monthName} {year}',
      dayLabel: '{weekday}, {monthName} {day}',
      'dayWithCount.first': '{count} sessions were created on {monthName} {day}',
      'dayWithCount.last': '{count} sessions had conversations on {monthName} {day}',
      dayWithCount: '{count} sessions were created on {monthName} {day}',
      dayCount: '{count} sessions',
      'weekday.0': 'Sun',
      'weekday.1': 'Mon',
      'weekday.2': 'Tue',
      'weekday.3': 'Wed',
      'weekday.4': 'Thu',
      'weekday.5': 'Fri',
      'weekday.6': 'Sat',
      'month.0': 'January',
      'month.1': 'February',
      'month.2': 'March',
      'month.3': 'April',
      'month.4': 'May',
      'month.5': 'June',
      'month.6': 'July',
      'month.7': 'August',
      'month.8': 'September',
      'month.9': 'October',
      'month.10': 'November',
      'month.11': 'December',
    }

    /** Translate with a fallback, so a missing seat `t` still renders copy. */
    function copyOf(t) {
      if (typeof t === 'function') return t
      return (key, params) => format(zh[key] === undefined ? key : zh[key], params)
    }

    /** Fill `{name}` placeholders; the Client locale uses the same syntax. */
    function format(template, params) {
      if (params === undefined) return template
      return String(template).replace(/\{(\w+)\}/g, (match, name) => {
        const value = params[name]
        return value === undefined ? match : String(value)
      })
    }

    // ---------------------------------------------------------------------
    // Shared open state between the sidebar row and the overlay entry.
    // ---------------------------------------------------------------------

    /**
     * Which end of a Session's span the sheet groups by. It outlives the sheet,
     * so reopening it keeps the reader's last choice; the switch lives inside
     * the card now, not on the sidebar row.
     */
    let lastMode = 'first'

    /** Pinned editor: it reopens with the calendar and survives a close. */
    let settingsPinned = false

    /** Workspace groups the reader folded shut, by group key. */
    const collapsedGroups = new Set()


    // ---------------------------------------------------------------------
    // Custom looks.
    //
    // Two things are adjustable: the card's own background (a colour with an
    // opacity, or a local photo with an opacity) and the colour family every
    // Workspace colour derives from. Both ship with the values above as the
    // default, and a reader can keep several named profiles.
    // ---------------------------------------------------------------------

    const SETTINGS_KEY = 'dsh-session-calendar/settings/v1'
    /**
     * The durable copy. Desktop serves the Web application from an ephemeral
     * port, so `localStorage` (per origin) cannot outlive a restart; the Host
     * half writes this same payload to a file instead.
     */
    const SETTINGS_ROUTE = '/dsh-session-calendar/settings.json'

    /** `{ active, draft, profiles }`; the draft is what the UI shows. */
    let settingsState = { active: '默认', draft: defaultSettings(), profiles: {} }
    const settingsListeners = new Set()
    let settingsLoaded = false

    /** Clamp a stored look into the shape the UI expects. */
    function normaliseSettings(raw) {
      const fallback = defaultSettings()
      if (raw === null || typeof raw !== 'object') return fallback
      const background = raw.background !== null && typeof raw.background === 'object' ? raw.background : {}
      const mode = background.mode === 'color' || background.mode === 'image' ? background.mode : 'default'
      const palette = Array.isArray(raw.palette)
        ? raw.palette.map((value) => String(value)).filter((value) => /^#[0-9a-fA-F]{6}$/.test(value)).slice(0, 12)
        : []
      const colour = (value, fallbackValue) => (/^#[0-9a-fA-F]{6}$/.test(String(value)) ? String(value).toUpperCase() : fallbackValue)
      return {
        background: {
          mode,
          color: colour(background.color, fallback.background.color),
          alpha: Number.isFinite(background.alpha) ? Math.max(0, Math.min(100, Math.round(background.alpha))) : fallback.background.alpha,
          image: typeof background.image === 'string' ? background.image : '',
          imageAlpha: Number.isFinite(background.imageAlpha)
            ? Math.max(0, Math.min(100, Math.round(background.imageAlpha)))
            : fallback.background.imageAlpha,
          imageX: Number.isFinite(background.imageX) ? Math.max(0, Math.min(100, Math.round(background.imageX))) : fallback.background.imageX,
          imageY: Number.isFinite(background.imageY) ? Math.max(0, Math.min(100, Math.round(background.imageY))) : fallback.background.imageY,
          imageZoom: Number.isFinite(background.imageZoom)
            ? Math.max(100, Math.min(300, Math.round(background.imageZoom)))
            : fallback.background.imageZoom,
        },
        palette: palette.length >= 2 ? palette : fallback.palette,
        accent: colour(raw.accent, DEFAULT_ACCENT),
        border: colour(raw.border, ''),
        text: colour(raw.text, ''),
        font: typeof raw.font === 'string' ? raw.font.slice(0, 120) : '',
        fontWeight: ['300', '400', '500', '600', '700'].includes(String(raw.fontWeight)) ? String(raw.fontWeight) : '',
        fontRecent: Array.isArray(raw.fontRecent)
          ? raw.fontRecent.filter((value) => typeof value === 'string' && value !== '').slice(0, 3)
          : [],
        launchIcon: colour(raw.launchIcon, ''),
        launchText: colour(raw.launchText, ''),
        launchBorder: colour(raw.launchBorder, ''),
        launchBg: colour(raw.launchBg, ''),
      }
    }

    /** Turn a stored payload (from the cache or the host file) into settings. */
    function parseStored(parsed) {
      const profiles = {}
      if (parsed !== null && typeof parsed === 'object' && parsed.profiles !== null && typeof parsed.profiles === 'object') {
        for (const [name, value] of Object.entries(parsed.profiles)) {
          if (typeof name === 'string' && name !== '') profiles[name] = normaliseSettings(value)
        }
      }
      return {
        active: typeof parsed?.active === 'string' && parsed.active !== '' ? parsed.active : '默认',
        draft: normaliseSettings(parsed?.draft),
        profiles,
      }
    }

    function readSettings() {
      if (settingsLoaded) return
      settingsLoaded = true
      try {
        const raw = window.localStorage.getItem(SETTINGS_KEY)
        if (raw === null) return
        settingsState = parseStored(JSON.parse(raw))
      } catch {
        // Unreadable storage keeps the defaults; nothing else to do.
      }
    }

    let persistTimer = null

    /** Write the look back, coalesced: dragging a colour fires many changes. */
    /** Copy the current settings to the Host file; failures only cost durability. */
    function pushSettingsToHost() {
      try {
        const body = JSON.stringify(settingsState)
        void fetch(SETTINGS_ROUTE, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body,
        }).catch(() => undefined)
      } catch {
        // No fetch (an unusual embed) — the cache still works.
      }
    }

    function persistSettings() {
      if (persistTimer !== null) return
      persistTimer = window.setTimeout(() => {
        persistTimer = null
        const body = JSON.stringify(settingsState)
        try {
          window.localStorage.setItem(SETTINGS_KEY, body)
        } catch {
          // A full or blocked store only costs the cheap cache.
        }
        pushSettingsToHost()
      }, 250)
    }

    /**
     * Load the durable copy once at startup, and migrate an older local copy up
     * when the file does not exist yet. The local read has already happened, so
     * the UI can paint before this resolves.
     */
    let hostSettingsRead = false
    async function syncSettingsWithHost() {
      if (hostSettingsRead) return
      hostSettingsRead = true
      try {
        const response = await fetch(SETTINGS_ROUTE, { cache: 'no-store', credentials: 'same-origin' })
        if (!response.ok) return
        const payload = await response.json()
        const stored = payload !== null && typeof payload === 'object' ? payload.settings : null
        if (stored !== null && typeof stored === 'object') {
          settingsState = parseStored(stored)
          publishSettings(settingsState)
          return
        }
        // First run with this version: keep what this origin already has.
        let local = null
        try {
          const raw = window.localStorage.getItem(SETTINGS_KEY)
          if (raw !== null) local = JSON.parse(raw)
        } catch {
          local = null
        }
        if (local !== null && typeof local === 'object') {
          settingsState = parseStored(local)
          publishSettings(settingsState)
          pushSettingsToHost()
        }
      } catch {
        // An older Host without the route: stay on the browser copy.
      }
    }

    function publishSettings(next) {
      settingsState = next
      persistSettings()
      for (const listener of settingsListeners) listener()
    }

    function subscribeSettings(listener) {
      readSettings()
      settingsListeners.add(listener)
      return () => { settingsListeners.delete(listener) }
    }

    /** The look currently in effect (the draft; unedited it is the default). */
    function useSettings() {
      return React.useSyncExternalStore(subscribeSettings, () => settingsState)
    }

    /**
     * The look as inline custom properties. Empty overrides are simply absent,
     * so the stylesheet's theme tokens take over.
     */
    function lookStyle(look) {
      const style = {}
      if (look.accent !== '' && look.accent !== undefined) style['--sc-calendar-accent'] = look.accent
      if (look.border !== '' && look.border !== undefined) style['--sc-border'] = look.border
      if (look.text !== '' && look.text !== undefined) {
        style['--sc-text-strong'] = look.text
        style['--sc-text'] = 'color-mix(in srgb, ' + look.text + ' 78%, transparent)'
        style['--sc-text-dim'] = 'color-mix(in srgb, ' + look.text + ' 55%, transparent)'
      }
      if (look.font !== '' && look.font !== undefined) {
        style.fontFamily = cssFamily(look.font)
        // A plain regular pick leaves the host's own weights untouched.
        if (look.fontWeight !== '' && look.fontWeight !== undefined && look.fontWeight !== '400') {
          style.fontWeight = look.fontWeight
        }
      }
      if (look.launchIcon !== '' && look.launchIcon !== undefined) style['--sc-launch-icon'] = look.launchIcon
      if (look.launchText !== '' && look.launchText !== undefined) style['--sc-launch-text'] = look.launchText
      if (look.launchBorder !== '' && look.launchBorder !== undefined) style['--sc-launch-border'] = look.launchBorder
      if (look.launchBg !== '' && look.launchBg !== undefined) style['--sc-launch-bg'] = look.launchBg
      return style
    }

    function updateSettings(mutate) {
      readSettings()
      const next = mutate({ ...settingsState, draft: { ...settingsState.draft } })
      publishSettings(next)
    }

    let shared = { open: false, anchor: null, trigger: null }
    const listeners = new Set()

    function readShared() {
      return shared
    }

    function publish(next) {
      shared = next
      for (const listener of listeners) listener()
    }

    /**
     * The sidebar's outer right edge, which the calendar should hug.
     *
     * The entry is width:100% of its row, but rows sit inside the column's
     * padding, so the button's own right edge is not the column's. The column is
     * the ancestor that runs the full height of the frame (rows are ~30px tall),
     * while the things above it span the whole window. Pick the tallest narrow
     * one and take its right edge; fall back to the widest narrow one.
     */
    function sidebarEdgeRight(element) {
      if (element === null || element === undefined) return 268
      // Prefer the sidebar landmark itself when the host marks it up: that edge
      // is exact, no heuristics involved.
      if (typeof element.closest === 'function') {
        const column = element.closest('nav, aside, [role="navigation"], [role="complementary"]')
        if (column !== null && column !== undefined) {
          return column.getBoundingClientRect().right
        }
      }
      const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth
      const viewportHeight = typeof window === 'undefined' ? 900 : window.innerHeight
      const narrowLimit = viewportWidth * 0.6
      let tall = null
      let tallHeight = 0
      let widest = null
      let widestWidth = 0
      let node = element.parentElement
      while (node !== null && node !== undefined && node !== document.body) {
        const rect = node.getBoundingClientRect()
        if (rect.width > narrowLimit) break
        if (rect.width > widestWidth) {
          widestWidth = rect.width
          widest = rect.right
        }
        if (rect.height >= viewportHeight * 0.5 && rect.width > 120 && rect.height > tallHeight) {
          tallHeight = rect.height
          tall = rect.right
        }
        node = node.parentElement
      }
      if (tall !== null) return tall
      if (widest !== null) return widest
      return element.getBoundingClientRect().right
    }

    function openWith(anchor, trigger) {
      publish({ open: true, anchor, trigger })
    }

    function closeShared() {
      if (shared.open) publish({ open: false, anchor: null, trigger: null })
    }

    function useShared() {
      const [value, setValue] = React.useState(readShared)
      React.useEffect(() => {
        const listener = () => { setValue(readShared()) }
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }, [])
      return value
    }

    // ---------------------------------------------------------------------
    // Glyphs: stroke `currentColor`, sized by the seat that draws them.
    // ---------------------------------------------------------------------

    function glyphProps(size) {
      return {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      }
    }

    function CalendarGlyph({ size = 18 }) {
      return h(
        'svg',
        glyphProps(size),
        h('rect', {
          x: 3.4,
          y: 5.2,
          width: 17.2,
          height: 15.4,
          rx: 3.2,
          stroke: 'currentColor',
          strokeWidth: 1.6,
        }),
        h('path', {
          d: 'M3.9 9.6h16.2',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
        }),
        h('path', {
          d: 'M8.4 3.4v2.9M15.6 3.4v2.9',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
        }),
        h('rect', { x: 10.1, y: 12.6, width: 3.9, height: 3.9, rx: 1.2, fill: 'currentColor' }),
        h('circle', { cx: 7.5, cy: 14.55, r: 0.95, fill: 'currentColor', opacity: 0.45 }),
        h('circle', { cx: 16.5, cy: 14.55, r: 0.95, fill: 'currentColor', opacity: 0.45 }),
      )
    }

    function ChevronGlyph({ size = 16, direction = 'left' }) {
      return h(
        'svg',
        glyphProps(size),
        h('path', {
          d: direction === 'left' ? 'M14.2 6.4 8.6 12l5.6 5.6' : 'M9.8 6.4 15.4 12l-5.6 5.6',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function CloseGlyph({ size = 14 }) {
      return h(
        'svg',
        glyphProps(size),
        h('path', {
          d: 'M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
        }),
      )
    }

    /** A cog: the settings entry beside the month. */
    function GearGlyph({ size = 14 }) {
      return h(
        'svg',
        glyphProps(size),
        h('circle', {
          cx: 12, cy: 12, r: 3.4,
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
        }),
        h('circle', {
          cx: 12, cy: 12, r: 7.8,
          fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeDasharray: '2.2 2.5',
        }),
      )
    }

    /** A thumbtack: keeps the look editor open across reopenings. */
    function PinGlyph({ size = 14 }) {
      return h(
        'svg',
        glyphProps(size),
        h('path', {
          d: 'M9.2 3.6h5.6l-.8 5 3 2.7v1.5h-4.2V20l-.8 1-.8-1v-7.2H7v-1.5l3-2.7-.8-5Z',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinejoin: 'round',
        }),
      )
    }

    /** Common macOS families, used until the browser hands over the real list. */
    const FALLBACK_FONTS = [
      'PingFang SC', 'PingFang HK', 'PingFang TC', 'Hiragino Sans GB', 'Hiragino Sans',
      'Heiti SC', 'Songti SC', 'Kaiti SC', 'STSong', 'STKaiti', 'STHeiti', 'STFangsong',
      'Yuanti SC', 'Libian SC', 'Weibei SC', 'Xingkai SC', 'Hannotate SC', 'HanziPen SC',
      'Wawati SC', 'Baoli SC', 'Lantinghei SC', 'Fangsong', 'Noto Sans SC', 'Noto Serif SC',
      'Source Han Sans SC', 'Source Han Serif SC', 'Helvetica Neue', 'Helvetica', 'Arial',
      'Arial Narrow', 'Times New Roman', 'Times', 'Georgia', 'Palatino', 'Baskerville',
      'Didot', 'Optima', 'Futura', 'Gill Sans', 'Trebuchet MS', 'Verdana', 'Tahoma',
      'Courier New', 'Courier', 'Menlo', 'Monaco', 'SF Mono', 'SF Pro Text', 'SF Pro Display',
      '.AppleSystemUIFont', 'Impact', 'Rockwell',
    ]

    /**
     * Chinese names and their pinyin for the CJK families, so a search finds a
     * font whether it is typed in Chinese or in pinyin/English.
     */
    const FONT_ALIASES = {
      'PingFang SC': { zh: '苹方-简 苹方', py: 'pingfang' },
      'PingFang HK': { zh: '苹方-港 苹方', py: 'pingfang' },
      'PingFang TC': { zh: '苹方-繁 苹方', py: 'pingfang' },
      'Hiragino Sans GB': { zh: '冬青黑体', py: 'dongqingheiti' },
      'Hiragino Sans': { zh: '冬青黑体', py: 'dongqingheiti' },
      'Heiti SC': { zh: '黑体-简 黑体', py: 'heiti' },
      'Songti SC': { zh: '宋体-简 宋体', py: 'songti' },
      'Kaiti SC': { zh: '楷体-简 楷体', py: 'kaiti' },
      STHeiti: { zh: '华文黑体', py: 'huawenheiti' },
      STSong: { zh: '华文宋体', py: 'huawensongti' },
      STKaiti: { zh: '华文楷体', py: 'huawenkaiti' },
      STFangsong: { zh: '华文仿宋', py: 'huawenfangsong' },
      'Yuanti SC': { zh: '圆体-简 圆体 幼圆', py: 'yuanti' },
      'Libian SC': { zh: '隶变-简 隶变', py: 'libian' },
      'Weibei SC': { zh: '魏碑-简 魏碑', py: 'weibei' },
      'Xingkai SC': { zh: '行楷-简 行楷', py: 'xingkai' },
      'Hannotate SC': { zh: '手札体-简 手札体', py: 'shouzhati' },
      'HanziPen SC': { zh: '翩翩体-简 翩翩体', py: 'pianpianiti' },
      'Wawati SC': { zh: '娃娃体-简 娃娃体', py: 'wawati' },
      'Baoli SC': { zh: '报隶-简 报隶', py: 'baoli' },
      'Lantinghei SC': { zh: '兰亭黑-简 兰亭黑', py: 'lantinghei' },
      Fangsong: { zh: '仿宋', py: 'fangsong' },
      'Noto Sans SC': { zh: '思源黑体', py: 'siyuanheiti' },
      'Noto Serif SC': { zh: '思源宋体', py: 'siyuansongti' },
      'Source Han Sans SC': { zh: '思源黑体', py: 'siyuanheiti' },
      'Source Han Serif SC': { zh: '思源宋体', py: 'siyuansongti' },
    }

    /** Everything an entry can be searched by: label, native name, pinyin. */
    function fontSearchText(family, extra) {
      const alias = FONT_ALIASES[family]
      let text = String(family).toLowerCase()
      if (extra !== undefined && extra !== '') text += ' ' + String(extra).toLowerCase()
      if (alias !== undefined) text += ' ' + alias.zh + ' ' + alias.py
      return text
    }

    /** The weights offered for every family, in menu order. */
    const FONT_WEIGHTS = [[400, 'Regular'], [300, 'Light'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold']]

    /**
     * How far the photo may travel for a given zoom: the percentages are of the
     * layer's own size, so (zoom - 1) is the overflow and half of it each way.
     */
    function panPercent(position, zoomFactor) {
      return ((50 - position) / 50) * ((zoomFactor - 1) * 50)
    }

    /** A CSS-safe family value: quoted, so dotted names still apply. */
    function cssFamily(family) {
      return '"' + String(family).replace(/["\\]/g, '') + '"'
    }

    /** `PingFang SC · Bold`, or just the family for the regular face. */
    function fontLabel(family, weight) {
      if (family === '') return ''
      const hit = FONT_WEIGHTS.find(([value]) => value === weight)
      return hit === undefined || weight === 400 ? family : family + ' · ' + hit[1]
    }

    let localFontsPromise = null

    /** The local families, when Chromium's Local Font Access API is available. */
    function loadLocalFonts() {
      if (localFontsPromise !== null) return localFontsPromise
      localFontsPromise = new Promise((resolve) => {
        const query = typeof window === 'undefined' ? undefined : window.queryLocalFonts
        if (typeof query !== 'function') {
          resolve([])
          return
        }
        try {
          query.call(window).then((fonts) => {
            const byFamily = new Map()
            for (const font of fonts) {
              const family = String(font.family)
              const extra = [font.fullName, font.postscriptName].filter((part) => typeof part === 'string').join(' ')
              byFamily.set(family, (byFamily.get(family) || '') + ' ' + extra)
            }
            const list = [...byFamily.entries()]
              .map(([family, extra]) => ({ family, extra }))
              .sort((left, right) => left.family.localeCompare(right.family))
            resolve(list)
          }).catch(() => { resolve([]) })
        } catch {
          resolve([])
        }
      })
      return localFontsPromise
    }

    /**
     * A font menu like the office suites: the last three choices on top, a rule,
     * then every family the machine offers, each row drawn in its own face.
     */
    function FontPicker(props) {
      const { t, value, weight, recent, onPick } = props
      const [open, setOpen] = React.useState(false)
      const [menuBox, setMenuBox] = React.useState(null)
      const [fonts, setFonts] = React.useState(() => FALLBACK_FONTS.map((family) => ({ family, extra: '' })))
      const [query, setQuery] = React.useState('')
      const wrapRef = React.useRef(null)

      const toggleMenu = () => {
        if (open) {
          setOpen(false)
          return
        }
        const wrap = wrapRef.current
        if (wrap === null || wrap === undefined) return
        const rect = wrap.getBoundingClientRect()
        const width = Math.max(180, rect.width)
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
        const top = rect.bottom + 4
        setMenuBox({ left, top, width, maxHeight: Math.max(120, window.innerHeight - top - 12) })
        setQuery('')
        setOpen(true)
      }

      React.useEffect(() => {
        let alive = true
        loadLocalFonts().then((list) => {
          if (!alive || list.length === 0) return
          setFonts(list)
        })
        return () => { alive = false }
      }, [])

      React.useEffect(() => {
        if (!open) return
        const onDown = (event) => {
          const wrap = wrapRef.current
          if (wrap !== null && wrap !== undefined && event.target instanceof Node && wrap.contains(event.target)) return
          setOpen(false)
        }
        document.addEventListener('pointerdown', onDown, true)
        return () => { document.removeEventListener('pointerdown', onDown, true) }
      }, [open])

      const choose = (family, wide) => {
        onPick(family, wide)
        setOpen(false)
      }
      const label = value === '' ? t('fontDefault') : fontLabel(value, weight)
      const needle = query.trim().toLowerCase()
      // Every family offers its weight variants, so "Bold" is one entry away.
      const entries = []
      for (const record of fonts) {
        const haystack = fontSearchText(record.family, record.extra)
        for (const [value2, name] of FONT_WEIGHTS) {
          const label = fontLabel(record.family, value2)
          entries.push({ id: record.family + '|' + value2, family: record.family, weight: value2, label, haystack: haystack + ' ' + label.toLowerCase() })
        }
      }
      const matches = needle === '' ? entries : entries.filter((entry) => entry.haystack.includes(needle))
      const recentEntries = []
      for (const id of recent) {
        const parts = String(id).split('|')
        const family = parts[0]
        const w = Number(parts[1])
        if (family === '' || family === value && (Number.isFinite(w) ? w : 400) === (weight === '' ? 400 : Number(weight))) continue
        const entryLabel = fontLabel(family, Number.isFinite(w) ? w : 400)
        if (needle !== '' && !entryLabel.toLowerCase().includes(needle)) continue
        recentEntries.push({ id, family, weight: Number.isFinite(w) ? w : 400, label: entryLabel })
      }

      return h(
        'div',
        { className: 'sc-fontPicker', ref: wrapRef },
        h(
          'button',
          {
            type: 'button',
            className: 'sc-fontBtn',
            'aria-expanded': open ? 'true' : 'false',
            title: label,
            onClick: toggleMenu,
          },
          h('span', {
            className: 'sc-fontBtnLabel',
            style: value === '' ? undefined : { fontFamily: cssFamily(value), fontWeight: weight === '' ? 400 : Number(weight) },
          }, label),
          h('span', { className: 'sc-fontCaret', 'aria-hidden': 'true' }, '▾'),
        ),
        open
          ? h(
            'div',
            {
              className: 'sc-fontMenu',
              role: 'listbox',
              style: menuBox === null
                ? undefined
                : {
                  left: menuBox.left + 'px',
                  top: menuBox.top + 'px',
                  width: menuBox.width + 'px',
                  maxHeight: menuBox.maxHeight + 'px',
                },
            },
            h(
              'div',
              { className: 'sc-fontSearch' },
              h('input', {
                type: 'text',
                className: 'sc-textInput sc-fontSearchInput',
                placeholder: t('searchFont'),
                value: query,
                spellCheck: false,
                autoFocus: true,
                onChange: (event) => { setQuery(event.target.value) },
                onKeyDown: (event) => {
                  if (event.key !== 'Escape') return
                  event.preventDefault()
                  event.stopPropagation()
                  setOpen(false)
                },
              }),
            ),
            needle === ''
              ? h('button', { type: 'button', className: 'sc-fontItem sc-fontItemAuto', onClick: () => choose('', '') }, t('fontDefault'))
              : null,
            recentEntries.map((entry) => h(
              'button',
              {
                key: 'recent-' + entry.id,
                type: 'button',
                className: 'sc-fontItem',
                style: { fontFamily: cssFamily(entry.family), fontWeight: entry.weight },
                onClick: () => choose(entry.family, entry.weight),
              },
              entry.label,
            )),
            recentEntries.length > 0 ? h('div', { className: 'sc-fontSep' }) : null,
            matches.map((entry) => h(
              'button',
              {
                key: 'all-' + entry.id,
                type: 'button',
                className: 'sc-fontItem',
                style: { fontFamily: cssFamily(entry.family), fontWeight: entry.weight },
                onClick: () => choose(entry.family, entry.weight),
              },
              entry.label,
            )),
            matches.length === 0 ? h('div', { className: 'sc-fontEmpty' }, t('noFontMatch')) : null,
          )
          : null,
      )
    }

    function FolderGlyph({ size = 12 }) {
      return h(
        'svg',
        glyphProps(size),
        h('path', {
          d: 'M3.6 6.6a1.8 1.8 0 0 1 1.8-1.8h3.3l1.9 2.2h7.9a1.8 1.8 0 0 1 1.8 1.8v8.1a1.8 1.8 0 0 1-1.8 1.8H5.4a1.8 1.8 0 0 1-1.8-1.8V6.6Z',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
        }),
      )
    }

    // ---------------------------------------------------------------------
    // Date helpers. Every bucket is a browser-local calendar day.
    // ---------------------------------------------------------------------

    function pad2(value) {
      return value < 10 ? '0' + String(value) : String(value)
    }

    function dayKeyOf(date) {
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
    }

    function monthStartOf(date) {
      return new Date(date.getFullYear(), date.getMonth(), 1)
    }

    function shiftMonth(date, delta) {
      return new Date(date.getFullYear(), date.getMonth() + delta, 1)
    }

    function sameMonth(left, right) {
      return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth()
    }

    /**
     * Six fixed weeks of `month`, starting on Sunday. Leading and trailing
     * slots are `null`, exactly as the host date picker leaves them blank, so a
     * neighbouring month is never clickable under this month's header.
     */
    function buildGrid(month) {
      const first = monthStartOf(month)
      const offset = first.getDay()
      const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
      const cells = []
      for (let index = 0; index < GRID_WEEKS * 7; index += 1) {
        const day = index - offset + 1
        cells.push(day < 1 || day > daysInMonth
          ? null
          : new Date(month.getFullYear(), month.getMonth(), day))
      }
      return cells
    }

    function basenameOf(path) {
      const trimmed = String(path).replace(/[\\/]+$/, '')
      const parts = trimmed.split(/[\\/]/)
      return parts[parts.length - 1] || trimmed
    }

    /** The earliest day of `month` that has sessions, as a day key; else null. */
    function firstDayWithSessions(month, dayMap) {
      const prefix = month.getFullYear() + '-' + pad2(month.getMonth() + 1) + '-'
      let earliest = null
      for (const key of dayMap.keys()) {
        if (!key.startsWith(prefix)) continue
        if (earliest === null || key < earliest) earliest = key
      }
      return earliest
    }

    function clockOf(time) {
      const date = new Date(time)
      return pad2(date.getHours()) + ':' + pad2(date.getMinutes())
    }

    // ---------------------------------------------------------------------
    // Data: creation times from the Host, titles and workspaces from the page.
    // ---------------------------------------------------------------------

    /** Last accepted Host payload, so reopening paints instantly. */
    let payloadCache = null

    /** One parsed time row, or null when the row is unusable. */
    function readRow(row) {
      if (row === null || typeof row !== 'object') return null
      if (typeof row.id !== 'string' || row.id === '') return null
      if (!Number.isFinite(row.startedAt) && !Number.isFinite(row.createdAt)) return null
      return row
    }

    /**
     * The time this Session lands on under `mode`:
     * - `first`: when its conversation began;
     * - `last`: when it was last talked to.
     *
     * DSH already tracks the last human prompt: `SessionSummary.updatedAt` is
     * the newer of the Session's creation and that prompt's time, and only a
     * `user/message` ever advances it — opening a Session, or a command the UI
     * runs while opening it, does not. Everything falls back to the Session
     * object's creation time.
     */
    function anchorOf(row, mode, info) {
      if (mode === 'last') {
        if (info !== undefined && info !== null && Number.isFinite(info.updatedAt)) return info.updatedAt
        if (Number.isFinite(row.lastConversationAt)) return row.lastConversationAt
      }
      return Number.isFinite(row.startedAt) ? row.startedAt : row.createdAt
    }

    /** Fetch the Host's creation-time rows; refreshes on open and on retry. */
    function useCreated() {
      const [state, setState] = React.useState(() => payloadCache === null
        ? { status: 'loading', error: '', rows: [] }
        : { status: 'ready', error: '', rows: payloadCache })
      const [attempt, setAttempt] = React.useState(0)
      React.useEffect(() => {
        let cancelled = false
        if (payloadCache === null) setState((previous) => ({ ...previous, status: 'loading', error: '' }))
        fetch(CREATED_PATH, { headers: { accept: 'application/json' }, cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error('HTTP ' + response.status)
            return response.json()
          })
          .then((body) => {
            if (cancelled) return
            if (body !== null && typeof body === 'object' && typeof body.error === 'string' && body.error !== '') {
              throw new Error(body.error)
            }
            const rows = (Array.isArray(body?.sessions) ? body.sessions : []).map(readRow).filter((row) => row !== null)
            payloadCache = rows
            setState({ status: 'ready', error: '', rows })
          })
          .catch((error) => {
            if (cancelled) return
            const message = error instanceof Error ? error.message : String(error)
            setState((previous) => {
              // A failed background refresh keeps the rows already on screen.
              if (previous.rows.length > 0) {
                console.warn('session-calendar: refresh failed:', message)
                return previous
              }
              return { status: 'error', error: message, rows: [] }
            })
          })
        return () => { cancelled = true }
      }, [attempt])
      return { ...state, retry: () => { setAttempt((value) => value + 1) } }
    }

    /** An always-empty snapshot source, so hook order survives a missing seat prop. */
    function useNothing() {
      return undefined
    }

    /**
     * Bucket creation rows into calendar days, each day grouped by Workspace in
     * the sidebar's own order. Returns `Map<'YYYY-MM-DD', { count, groups }>`.
     */
    function indexDays(rows, sessionList, workspaceSnapshot, t, mode) {
      const sessions = (sessionList !== undefined && sessionList !== null && sessionList.byId) || {}
      const workspaces = (workspaceSnapshot !== undefined
        && workspaceSnapshot !== null
        && Array.isArray(workspaceSnapshot.items))
        ? workspaceSnapshot.items
        : []
      // Archived Sessions are hidden from every Workspace grouping surface and
      // cannot be opened, so the calendar leaves them out exactly as the sidebar does.
      const archived = new Set(
        (workspaceSnapshot !== undefined
          && workspaceSnapshot !== null
          && Array.isArray(workspaceSnapshot.archivedSessionIds))
          ? workspaceSnapshot.archivedSessionIds
          : [],
      )
      const byPath = new Map()
      const orderOf = new Map()
      for (let index = 0; index < workspaces.length; index += 1) {
        const workspace = workspaces[index]
        if (workspace === null || typeof workspace !== 'object') continue
        byPath.set(workspace.path, workspace)
        orderOf.set(workspace.workspaceId, index)
      }
      const days = new Map()
      for (const row of rows) {
        const info = sessions[row.id]
        // The sidebar hides subagent Sessions and never-used blanks; so does this.
        if (info !== undefined && info !== null) {
          if (info.origin === 'subagent') continue
          if (info.blank === true) continue
        }
        if (archived.has(row.id)) continue
        const cwd = (typeof row.cwd === 'string' && row.cwd !== '')
          ? row.cwd
          : (info !== undefined && info !== null && typeof info.cwd === 'string' ? info.cwd : '')
        const workspace = cwd === '' ? undefined : byPath.get(cwd)
        const groupKey = workspace !== undefined
          ? String(workspace.workspaceId)
          : cwd === '' ? '' : 'path:' + cwd
        const groupTitle = workspace !== undefined
          ? workspace.title
          : cwd === '' ? t('unknownWorkspace') : basenameOf(cwd)
        const groupOrder = workspace !== undefined
          ? (orderOf.get(workspace.workspaceId) === undefined ? 0 : orderOf.get(workspace.workspaceId))
          : workspaces.length + 1
        // The colour follows the Workspace's place in the registry, so it is
        // the same on every day; a directory that is not a Workspace has none.
        const colorIndex = workspace !== undefined
          ? (orderOf.get(workspace.workspaceId) === undefined ? -1 : orderOf.get(workspace.workspaceId))
          : -1
        const when = anchorOf(row, mode, info)
        const day = dayKeyOf(new Date(when))
        let bucket = days.get(day)
        if (bucket === undefined) {
          bucket = { count: 0, groups: new Map() }
          days.set(day, bucket)
        }
        let group = bucket.groups.get(groupKey)
        if (group === undefined) {
          group = { key: groupKey, title: groupTitle, order: groupOrder, colorIndex, items: [] }
          bucket.groups.set(groupKey, group)
        }
        const live = info !== undefined && info !== null && typeof info.title === 'string' ? info.title.trim() : ''
        const stored = typeof row.title === 'string' ? row.title.trim() : ''
        const fallback = info !== undefined && info !== null && typeof info.displayTitle === 'string'
          ? info.displayTitle.trim()
          : ''
        group.items.push({
          id: row.id,
          title: live !== '' ? live : stored !== '' ? stored : fallback !== '' ? fallback : t('untitled'),
          time: when,
        })
        bucket.count += 1
      }
      for (const bucket of days.values()) {
        bucket.list = []
        for (const group of bucket.groups.values()) {
          group.items.sort((left, right) => left.time - right.time)
          bucket.list.push(group)
        }
        bucket.list.sort((left, right) => (left.order - right.order) || left.title.localeCompare(right.title))
        bucket.groups = undefined
      }
      return days
    }

    // ---------------------------------------------------------------------
    // Sidebar row: the outermost `sidebar.session.action` layer.
    // ---------------------------------------------------------------------

    function CalendarAction(props) {
      const { wide, children } = props
      const t = copyOf(props.t)
      const isWide = wide !== false
      const sharedState = useShared()
      const look = useSettings().draft
      const buttonRef = React.useRef(null)

      const toggle = () => {
        if (sharedState.open) {
          closeShared()
          return
        }
        const element = buttonRef.current
        // Only the horizontal anchor is needed: the card centres itself
        // vertically in the frame.
        openWith({ right: element === null || element === undefined ? (isWide ? 268 : 56) : sidebarEdgeRight(element) }, element)
      }

      return h(
        'div',
        { className: isWide ? 'sc-stack' : 'sc-stack sc-stackRail' },
        children,
        h(
          'button',
          {
            ref: buttonRef,
            type: 'button',
            className: isWide ? 'sc-launch' : 'sc-launch sc-launchRail',
            style: lookStyle(look),
            'aria-label': t('open'),
            'aria-expanded': sharedState.open ? 'true' : 'false',
            'aria-haspopup': 'dialog',
            'aria-controls': 'session-calendar-card',
            title: isWide ? undefined : t('entry'),
            onClick: toggle,
          },
          h(CalendarGlyph, { size: isWide ? 14 : 18 }),
          isWide ? h('span', { className: 'sc-launchLabel' }, t('entry')) : null,
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Overlay entry: the month calendar window.
    // ---------------------------------------------------------------------

    function CalendarOverlay(props) {
      const sharedState = useShared()
      if (!sharedState.open) return null
      return h(CalendarPanel, {
        t: copyOf(props.t),
        anchor: sharedState.anchor,
        openSession: props.openSession,
        useSessions: typeof props.useSessions === 'function' ? props.useSessions : useNothing,
        useWorkspaces: typeof props.useWorkspaces === 'function' ? props.useWorkspaces : useNothing,
      })
    }

    function CalendarPanel({ t, anchor, openSession, useSessions, useWorkspaces }) {
      const sessionList = useSessions((snapshot) => snapshot)
      const workspaceSnapshot = useWorkspaces((snapshot) => snapshot)
      const created = useCreated()
      const cardRef = React.useRef(null)
      const sideRef = React.useRef(null)
      // Captured before the shared sheet clears its trigger on close.
      const triggerRef = React.useRef(shared.trigger)
      const todayKey = dayKeyOf(new Date())
      const [month, setMonth] = React.useState(() => monthStartOf(new Date()))
      const [selected, setSelected] = React.useState(() => todayKey)
      const [mode, setMode] = React.useState(lastMode)
      const changeMode = (next) => {
        lastMode = next
        setMode(next)
      }
      const [collapsed, setCollapsed] = React.useState(() => new Set(collapsedGroups))
      const toggleGroup = (key) => {
        const next = new Set(collapsed)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        collapsedGroups.clear()
        for (const value of next) collapsedGroups.add(value)
        setCollapsed(next)
      }

      const days = React.useMemo(
        () => indexDays(created.rows, sessionList, workspaceSnapshot, t, mode),
        [created.rows, sessionList, workspaceSnapshot, t, mode],
      )
      const workspaceCount = (workspaceSnapshot !== undefined
        && workspaceSnapshot !== null
        && Array.isArray(workspaceSnapshot.items))
        ? workspaceSnapshot.items.length
        : 0
      const settings = useSettings()
      const look = settings.draft
      const palette = React.useMemo(() => paletteFor(workspaceCount, look.palette), [workspaceCount, look.palette])
      const [settingsOpen, setSettingsOpen] = React.useState(settingsPinned)
      const [pinned, setPinned] = React.useState(settingsPinned)
      const togglePin = () => {
        const next = !pinned
        settingsPinned = next
        setPinned(next)
      }
      /** One Workspace's colour, or the quiet tertiary tone for an orphan group. */
      const colorOf = (colorIndex) => (colorIndex >= 0 && palette[colorIndex] !== undefined
        ? palette[colorIndex]
        : 'var(--dsw-alias-label-tertiary)')

      const geometry = React.useMemo(() => {
        const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth
        const viewportHeight = typeof window === 'undefined' ? 900 : window.innerHeight
        const width = Math.max(260, Math.min(CARD_WIDTH, viewportWidth - 24))
        // Horizontally the card hugs the sidebar's right edge; vertically the
        // stylesheet centres it in the frame with auto margins, so it never
        // hands off the bottom of a short window.
        const wantedLeft = anchor === null || anchor === undefined ? 268 : anchor.right
        const left = Math.max(12, Math.min(wantedLeft, viewportWidth - width - 12))
        // The height is fixed: switching to a day with more or fewer sessions
        // must not resize the card, or the grid would slide under the pointer.
        const height = Math.max(260, Math.min(720, viewportHeight - 24))
        return { left, width, height }
      }, [anchor])

      React.useEffect(() => {
        const card = cardRef.current
        if (card !== null && card !== undefined && typeof card.focus === 'function') {
          card.focus({ preventScroll: true })
        }
        // Closing returns focus to the sidebar row.
        return () => {
          const trigger = triggerRef.current
          if (trigger === null || trigger === undefined || trigger.isConnected !== true) return
          try {
            trigger.focus({ preventScroll: true })
          } catch {
            // Focus restore is best-effort.
          }
        }
      }, [])

      /**
       * Header hover, driven by the pointer's own position.
       *
       * A quick pass over these controls could end with a `:hover`
       * recalculation one frame behind, so the highlight never showed. Asking
       * the document what is really under the pointer on every move is
       * idempotent: whichever control the pointer is over carries the class,
       * and a missed enter/leave cannot leave it stuck.
       */
      React.useEffect(() => {
        const card = cardRef.current
        if (card === null || card === undefined) return
        const selector = '.sc-navBtn, .sc-today, .sc-seg, .sc-gearBtn'
        let current = null
        const clear = () => {
          if (current === null) return
          current.classList.remove('sc-hot')
          current = null
        }
        const onMove = (event) => {
          const top = document.elementFromPoint(event.clientX, event.clientY)
          const hit = top !== null && typeof top.closest === 'function' ? top.closest(selector) : null
          const next = hit !== null && card.contains(hit) ? hit : null
          if (next === current) return
          clear()
          if (next !== null) {
            next.classList.add('sc-hot')
            current = next
          }
        }
        document.addEventListener('pointermove', onMove, true)
        return () => {
          document.removeEventListener('pointermove', onMove, true)
          clear()
        }
      }, [])

      React.useEffect(() => {
        const onPointerDown = (event) => {
          const card = cardRef.current
          const side = sideRef.current
          const target = event.target
          if (card !== null && card !== undefined && target instanceof Node && card.contains(target)) return
          if (side !== null && side !== undefined && target instanceof Node && side.contains(target)) return
          const trigger = shared.trigger
          if (trigger !== null && trigger !== undefined && target instanceof Node && trigger.contains(target)) return
          closeShared()
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          if (settingsOpen) {
            event.preventDefault()
            setSettingsOpen(false)
            return
          }
          // Focus starts on the card, so a focused Escape belongs to it. When
          // focus wandered outside, the page's own Escape handling stays intact.
          const card = cardRef.current
          if (card !== null && card !== undefined && event.target instanceof Node && card.contains(event.target)) {
            event.stopPropagation()
          }
          closeShared()
        }
        const onResize = () => { closeShared() }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('resize', onResize)
        }
      }, [settingsOpen])

      /**
       * Arrow keys walk the selection: left/right by a day, up/down by a week.
       * When the new date falls outside the shown month the month follows, so
       * the keyboard never gets stuck at a month boundary. Keys are only taken
       * while focus sits inside the card, so the conversation's own editor keeps
       * its arrow keys.
       */
      React.useEffect(() => {
        const onArrow = (event) => {
          if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
          const card = cardRef.current
          if (card === null || card === undefined) return
          const active = document.activeElement
          const side = sideRef.current
          const inCard = active !== null && (active === card || card.contains(active) || (side !== null && side !== undefined && side.contains(active)))
          if (!inCard) return
          if (active instanceof HTMLElement
            && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return
          const step = event.key === 'ArrowLeft' ? -1
            : event.key === 'ArrowRight' ? 1
              : event.key === 'ArrowUp' ? -7
                : event.key === 'ArrowDown' ? 7
                  : 0
          if (step === 0) return
          event.preventDefault()
          const parts = selected.split('-')
          const next = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + step)
          setSelected(dayKeyOf(next))
          if (!sameMonth(month, next)) {
            setMonth(monthStartOf(next))
            // The focused date button belongs to the month being replaced, so it
            // is unmounted and focus would fall back to the document body — the
            // next arrow key would then look like it came from outside the card.
            // Move focus to the card itself before the grid re-renders.
            card.focus({ preventScroll: true })
          }
        }
        document.addEventListener('keydown', onArrow)
        return () => { document.removeEventListener('keydown', onArrow) }
      }, [selected, month])

      const cells = React.useMemo(() => buildGrid(month), [month])
      const bucket = days.get(selected)
      const groups = bucket === undefined ? [] : bucket.list
      const total = bucket === undefined ? 0 : bucket.count
      const selectedDate = new Date(selected + 'T00:00:00')
      const goToday = () => {
        const now = new Date()
        setMonth(monthStartOf(now))
        setSelected(dayKeyOf(now))
      }
      // A month step lands on that month's first day with sessions, so paging
      // never leaves the list pointing at a day outside the rendered grid.
      const goMonth = (delta) => {
        const next = shiftMonth(month, delta)
        setMonth(next)
        setSelected(firstDayWithSessions(next, days) || dayKeyOf(next))
      }
      // Opening a session leaves the calendar where it is: the window is a
      // browsing surface, so the reader can keep picking sessions from it.
      // Dismissing stays on the explicit paths (the row again, a click
      // outside, Escape, or a window resize).
      const openFromList = (sessionId) => {
        if (typeof openSession === 'function') openSession(sessionId)
      }

      const monthLabel = t('monthLabel', {
        year: month.getFullYear(),
        month: month.getMonth() + 1,
        monthName: t('month.' + month.getMonth()),
      })
      const dayLabel = t('dayLabel', {
        month: selectedDate.getMonth() + 1,
        day: selectedDate.getDate(),
        monthName: t('month.' + selectedDate.getMonth()),
        weekday: t('weekday.' + selectedDate.getDay()),
      })

      // The look the reader picked: a plain colour wash or a local photo layered
      // under the card's own surface, plus the colour family below.
      const background = look.background
      // Zoom scales the layer, and the extra overflow is panned with a
      // translation: `background-position` alone can only move the photo along
      // the axis that `cover` actually crops, so a landscape photo in the tall
      // window could never be moved up or down.
      const zoomFactor = background.imageZoom / 100
      const panOf = (value) => panPercent(value, zoomFactor)
      // Photo mode keeps the same colour wash underneath, so the photo is
      // blended with the colour/opacity chosen in colour mode instead of the
      // theme surface (and dropping the wash altogether looked washed out).
      const washStyle = { background: 'color-mix(in srgb, ' + background.color + ' ' + background.alpha + '%, transparent)' }
      const backgroundStyle = background.mode === 'color'
        ? washStyle
        : {
          ...washStyle,
          '--sc-bg-image': background.image === '' ? 'none' : 'url("' + background.image + '")',
          '--sc-bg-alpha': String(background.imageAlpha / 100),
          '--sc-bg-x': background.imageX + '%',
          '--sc-bg-y': background.imageY + '%',
          '--sc-bg-zoom': String(zoomFactor),
          '--sc-bg-tx': panOf(background.imageX) + '%',
          '--sc-bg-ty': panOf(background.imageY) + '%',
        }

      // The calendar and its look editor share one surface: the shell owns the
      // position, the background and the outer radius, so the two read as one
      // shape with a membrane in between rather than two cards side by side.
      const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth
      const PANEL_WIDTH = 300
      let panelWidth = 0
      let panelOnRight = true
      let shellLeft = geometry.left
      if (settingsOpen) {
        const roomRight = viewportWidth - (geometry.left + geometry.width) - 8
        const roomLeft = geometry.left - 8
        if (roomRight >= PANEL_WIDTH) {
          panelWidth = PANEL_WIDTH
        } else if (roomLeft >= PANEL_WIDTH) {
          panelWidth = PANEL_WIDTH
          panelOnRight = false
          shellLeft = geometry.left - PANEL_WIDTH
        } else {
          // Too narrow for a clean fusion: the editor overlays the seam with the
          // widest width that still fits, shrinking down to a usable minimum.
          panelWidth = Math.max(200, roomRight)
          panelOnRight = true
        }
      }
      const shellStyle = {
        left: shellLeft + 'px',
        width: (geometry.width + panelWidth) + 'px',
        height: geometry.height + 'px',
        ...backgroundStyle,
        ...lookStyle(look),
      }

      return h(
        'div',
        {
          className: 'sc-shell',
          'data-bg': background.mode,
          style: shellStyle,
        },
        panelOnRight
          ? null
          : h(SettingsPanel, {
            t,
            panelWidth,
            onRight: false,
            pinned,
            onTogglePin: togglePin,
            settings,
            panelRef: sideRef,
          }),
        h(
        'div',
        {
          ref: cardRef,
          id: 'session-calendar-card',
          className: 'sc-card',
          role: 'dialog',
          'data-mode': mode,
          'data-bg': background.mode,
          'aria-label': t('panel') + ' · ' + t('mode.' + mode),
          tabIndex: -1,
        },
        h(
          'div',
          { className: 'sc-titleRow' },
          h('span', { className: 'sc-titleSpacer' }),
          h('span', { className: 'sc-title' }, monthLabel),
          h('span', { className: 'sc-titleSpacer' }),
        ),
        h(
          'header',
          { className: 'sc-head' },
          h(
            'button',
            {
              type: 'button',
              className: 'sc-navBtn',
              'aria-label': t('prevMonth'),
              title: t('prevMonth'),
              onClick: () => { goMonth(-1) },
            },
            h(ChevronGlyph, { direction: 'left' }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'sc-navBtn',
              'aria-label': t('nextMonth'),
              title: t('nextMonth'),
              onClick: () => { goMonth(1) },
            },
            h(ChevronGlyph, { direction: 'right' }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'sc-today',
              onClick: goToday,
            },
            t('today'),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'sc-navBtn',
              'aria-label': t('close'),
              title: t('close'),
              onClick: closeShared,
            },
            h(CloseGlyph),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'sc-gearBtn',
              'aria-label': t('settings'),
              'aria-expanded': settingsOpen ? 'true' : 'false',
              title: t('settings'),
              onClick: () => { setSettingsOpen(!settingsOpen) },
            },
            h(GearGlyph, { size: 14 }),
          ),
        ),
        h(
          'div',
          { className: 'sc-modes', role: 'group', 'aria-label': t('mode.switch') },
          ['first', 'last'].map((value) => h(
            'button',
            {
              key: value,
              type: 'button',
              className: 'sc-seg',
              'aria-pressed': mode === value ? 'true' : 'false',
              onClick: () => { changeMode(value) },
            },
            t('mode.' + value),
          )),
        ),
        h(
          'div',
          { className: 'sc-weekRow' },
          [0, 1, 2, 3, 4, 5, 6].map((index) => h('span', { key: index, className: 'sc-weekday' }, t('weekday.' + index))),
        ),
        h(
          'div',
          { className: 'sc-grid' },
          cells.map((date, index) => {
            if (date === null) return h('span', { key: 'blank-' + index, className: 'sc-cell sc-cellBlank' })
            const key = dayKeyOf(date)
            const entry = days.get(key)
            const count = entry === undefined ? 0 : entry.count
            const dotIndexes = entry === undefined ? [] : dayColorIndexes(entry.list)
            const dayColors = dotIndexes.map((index) => colorOf(index))
            const ring = dayRing(dayColors)
            const fill = key === selected ? dayFill(dayColors) : undefined
            const style = {}
            if (ring !== undefined) style['--sc-ring'] = ring
            if (fill !== undefined) style.background = fill
            const classes = ['sc-cell']
            if (count > 0) classes.push('sc-cellFilled')
            // Today and the picked day are independent marks, so a picked
            // today keeps both.
            if (key === todayKey) classes.push('sc-cellToday')
            if (key === selected) classes.push('sc-cellSelected')
            return h(
              'button',
              {
                key,
                type: 'button',
                className: classes.join(' '),
                'aria-pressed': key === selected ? 'true' : 'false',
                'aria-label': count > 0
                  ? t('dayWithCount.' + mode, {
                    month: date.getMonth() + 1,
                    day: date.getDate(),
                    count,
                  })
                  : undefined,
                // The hover text names the Workspaces the coloured dots stand
                // for, so the colour is readable before the day is opened.
                title: entry === undefined
                  ? undefined
                  : entry.list.map((group) => group.title + ' · ' + group.items.length).join('\n'),
                style: Object.keys(style).length === 0 ? undefined : style,
                onClick: () => { setSelected(key) },
              },
              h('span', { className: 'sc-dayNum' }, String(date.getDate())),
              dotIndexes.length > 0
                ? h(
                  'span',
                  { className: 'sc-dots' },
                  dotIndexes.map((index) => h('span', {
                    key: index,
                    className: 'sc-dot',
                    style: { '--sc-dot': colorOf(index) },
                  })),
                )
                : null,
            )
          }),
        ),
        h('div', { className: 'sc-divider' }),
        created.status === 'error'
          ? h(
            'div',
            { className: 'sc-note', role: 'alert' },
            h('strong', null, t('errorTitle')),
            h('span', null, t('errorBody')),
            h('div', null, h('button', { type: 'button', className: 'sc-retry', onClick: created.retry }, t('retry'))),
          )
          : created.status !== 'ready'
            ? h('div', { className: 'sc-note', role: 'status' }, h('span', null, t('loading')))
            : h(
              React.Fragment,
              null,
              h(
                'div',
                { className: 'sc-dayHead' },
                h('span', { className: 'sc-dayLabel' }, dayLabel),
                total > 0 ? h('span', { className: 'sc-dayCount' }, t('dayCount', { count: total })) : null,
              ),
              h(
                'div',
                { className: 'sc-list' },
                groups.length === 0
                  ? h('div', { className: 'sc-note' }, h('span', null, t('emptyDay.' + mode)))
                  : groups.map((group) => {
                    const groupKey = group.key === '' ? '__none__' : group.key
                    const folded = collapsed.has(groupKey)
                    return h(
                    'section',
                    {
                      key: groupKey,
                      // The Workspace's own colour drives the group glyph and
                      // the hairline around each of its rows, so the day list
                      // and the calendar dots speak one colour language.
                      className: 'sc-group',
                      style: { '--sc-accent': colorOf(group.colorIndex) },
                    },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'sc-groupHead',
                        'aria-expanded': folded ? 'false' : 'true',
                        title: group.title,
                        onClick: () => { toggleGroup(groupKey) },
                      },
                      h(
                        'span',
                        { className: folded ? 'sc-groupChevron sc-groupChevronFolded' : 'sc-groupChevron' },
                        h(ChevronGlyph, { size: 12, direction: 'right' }),
                      ),
                      h(FolderGlyph, { size: 13 }),
                      h('span', { className: 'sc-groupTitle' }, group.title),
                      h('span', { className: 'sc-groupCount' }, String(group.items.length)),
                    ),
                    folded
                      ? null
                      : group.items.map((item) => h(
                        'button',
                        {
                          key: item.id,
                          type: 'button',
                          className: 'sc-row',
                          title: item.title,
                          onClick: () => { openFromList(item.id) },
                        },
                        h('span', { className: 'sc-rowTitle' }, item.title),
                        h('span', { className: 'sc-rowTime' }, clockOf(item.time)),
                      )),
                    )
                  }),
              ),
            ),
        ),
        panelOnRight && settingsOpen
          ? h(SettingsPanel, {
            t,
            panelWidth,
            onRight: true,
            pinned,
            onTogglePin: togglePin,
            settings,
            panelRef: sideRef,
          })
          : null,
      )
    }

    /**
     * The look editor, attached flush to the calendar's side.
     *
     * Two sections — the card's background (default surface, a colour wash or a
     * local photo, each with its own opacity) and the colour family every
     * Workspace colour is derived from — plus named profiles the reader can keep
     * and switch between. Edits apply live and persist as the working draft.
     */
    function SettingsPanel(props) {
      const { t, settings, panelRef, panelWidth, onRight, pinned, onTogglePin } = props
      const look = settings.draft
      const background = look.background
      const zoomFactor = background.imageZoom / 100
      const [nameDraft, setNameDraft] = React.useState('')

      const patchBackground = (patch) => updateSettings((state) => ({
        ...state,
        draft: { ...state.draft, background: { ...state.draft.background, ...patch } },
      }))
      const patchPalette = (palette) => updateSettings((state) => ({
        ...state,
        draft: { ...state.draft, palette },
      }))
      const patchLook = (patch) => updateSettings((state) => ({
        ...state,
        draft: { ...state.draft, ...patch },
      }))
      // The swatch the reader last touched: "−" removes that one, so a middle
      // colour can be dropped without touching the ends.
      const [picked, setPicked] = React.useState(null)
      const padHoverRef = React.useRef(false)
      // Arrow keys work while the pointer is over the pad, not only when it has
      // focus; capture phase so the calendar's date keys never see them.
      React.useEffect(() => {
        const onKeyDown = (event) => {
          if (!padHoverRef.current) return
          if (event.altKey || event.ctrlKey || event.metaKey) return
          const delta = event.key === 'ArrowLeft' ? [1, 0]
            : event.key === 'ArrowRight' ? [-1, 0]
              : event.key === 'ArrowUp' ? [0, 1]
                : event.key === 'ArrowDown' ? [0, -1]
                  : null
          if (delta === null) return
          event.preventDefault()
          event.stopPropagation()
          patchBackground({
            imageX: Math.max(0, Math.min(100, background.imageX + delta[0] * 2)),
            imageY: Math.max(0, Math.min(100, background.imageY + delta[1] * 2)),
          })
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => { document.removeEventListener('keydown', onKeyDown, true) }
      }, [background.imageX, background.imageY, background.mode])

      // The wheel has to be non-passive to keep the panel from scrolling, so it
      // is bound natively rather than through React's passive onWheel.
      React.useEffect(() => {
        const panel = panelRef.current
        if (panel === null || panel === undefined) return
        const onWheel = (event) => {
          const target = event.target
          if (!(target instanceof Element) || target.closest('.sc-pad') === null) return
          event.preventDefault()
          const step = event.deltaY < 0 ? 5 : -5
          const next = Math.max(100, Math.min(300, background.imageZoom + step))
          if (next !== background.imageZoom) patchBackground({ imageZoom: next })
        }
        panel.addEventListener('wheel', onWheel, { passive: false })
        return () => { panel.removeEventListener('wheel', onWheel) }
      }, [background.imageZoom, background.mode])
      // One compact slot: a label that resets the value, with the colour under it.
      /**
       * One compact slot: the caption, then the colour button with its own 默认
       * button beside it. The caption never resets anything — every colour has an
       * explicit control. `gradient` paints the caption with the colour family.
       */
      const swatchCell = (labelKey, field, fallback, reset, gradient) => h(
        'div',
        { className: 'sc-tripleCell' },
        h('span', {
          className: 'sc-tripleLabel' + (gradient ? ' sc-tripleLabelGradient' : ''),
          style: gradient
            ? {
              backgroundImage: 'linear-gradient(90deg, ' + look.palette.join(', ') + ')',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              WebkitTextFillColor: 'transparent',
            }
            : undefined,
        }, t(labelKey)),
        h(
          'div',
          { className: 'sc-tripleRow' },
          h('input', {
            type: 'color',
            className: 'sc-colorInput sc-swatch sc-swatchSmall',
            value: look[field] === '' ? fallback : look[field],
            style: { background: look[field] === '' ? fallback : look[field] },
            onChange: (event) => { patchLook({ [field]: event.target.value.toUpperCase() }) },
          }),
          h('button', {
            type: 'button',
            className: 'sc-btn sc-btnTiny',
            title: t('resetValue'),
            onClick: () => { patchLook({ [field]: reset }) },
          }, t('bgDefault')),
        ),
      )

      const movePicked = (delta) => {
        if (picked === null) return
        const to = picked + delta
        if (to < 0 || to >= look.palette.length) return
        const next = look.palette.slice()
        const moved = next.splice(picked, 1)[0]
        next.splice(to, 0, moved)
        patchPalette(next)
        setPicked(to)
      }
      const addPaletteColor = () => {
        if (look.palette.length >= 12) return
        patchPalette([...look.palette, look.palette[look.palette.length - 1]])
        setPicked(look.palette.length)
      }
      const removePaletteColor = () => {
        if (look.palette.length <= 2) return
        const at = picked !== null && picked >= 0 && picked < look.palette.length
          ? picked
          : look.palette.length - 1
        patchPalette(look.palette.filter((_, index) => index !== at))
        setPicked(null)
      }
      /** Colour mode starts from the surface in effect, never from black. */
      const switchToColor = () => {
        if (background.mode === 'color') return
        let color = background.color
        let alpha = background.alpha
        if (background.mode === 'default') {
          const panel = panelRef.current
          const shell = panel === null || panel === undefined || typeof panel.closest !== 'function'
            ? null
            : panel.closest('.sc-shell')
          const resolved = shell === null ? '' : window.getComputedStyle(shell).backgroundColor
          const parsed = parseCssColor(resolved)
          if (parsed !== null) {
            color = parsed.color
            alpha = parsed.alpha
          }
        }
        patchBackground({ mode: 'color', color, alpha })
      }

      const pickImage = (event) => {
        const file = event.target.files !== null && event.target.files !== undefined ? event.target.files[0] : undefined
        if (file === undefined || file === null) return
        const reader = new FileReader()
        reader.onload = () => {
          const image = new Image()
          image.onload = () => {
            // Cap the stored photo rather than downscale it hard: the card is
            // 360 CSS px wide, but at 2x density and 300% zoom it can show about
            // 2160 device pixels, so 2400 keeps it sharp. WebP keeps that size
            // affordable in localStorage.
            const scale = Math.min(1, 2400 / Math.max(image.width, image.height))
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(1, Math.round(image.width * scale))
            canvas.height = Math.max(1, Math.round(image.height * scale))
            const context = canvas.getContext('2d')
            if (context !== null) context.drawImage(image, 0, 0, canvas.width, canvas.height)
            const lossy = canvas.toDataURL('image/webp', 0.92)
            // Engines without WebP encoding silently return PNG; fall back to a
            // high-quality JPEG rather than storing a huge PNG.
            patchBackground({
              mode: 'image',
              image: lossy.startsWith('data:image/webp') ? lossy : canvas.toDataURL('image/jpeg', 0.9),
            })
          }
          image.src = String(reader.result)
        }
        reader.readAsDataURL(file)
      }

      const saveProfile = () => updateSettings((state) => ({
        ...state,
        profiles: { ...state.profiles, [state.active]: cloneLook(state.draft) },
      }))
      const saveAsProfile = () => {
        updateSettings((state) => {
          const name = nameDraft.trim() === '' ? t('untitledProfile') : nameDraft.trim()
          return { ...state, active: name, profiles: { ...state.profiles, [name]: cloneLook(state.draft) } }
        })
        setNameDraft('')
      }
      // Rename the profile in effect: the name field is the new name, and the
      // built-in default has no name of its own to change.
      const renameProfile = () => {
        const name = nameDraft.trim()
        if (name === '') return
        updateSettings((state) => {
          // The built-in look has no saved entry of its own, so renaming it
          // stores the current draft under the new name instead.
          const value = state.profiles[state.active] !== undefined
            ? cloneLook(state.profiles[state.active])
            : cloneLook(state.draft)
          const profiles = { ...state.profiles }
          delete profiles[state.active]
          profiles[name] = value
          return { ...state, active: name, profiles }
        })
        setNameDraft('')
      }
      const removeProfile = () => updateSettings((state) => {
        const profiles = { ...state.profiles }
        delete profiles[state.active]
        return { ...state, active: '默认', profiles }
      })
      const switchProfile = (event) => {
        const name = event.target.value
        updateSettings((state) => ({
          ...state,
          active: name,
          draft: name === '默认'
            ? defaultSettings()
            : cloneLook(state.profiles[name] !== undefined ? state.profiles[name] : defaultSettings()),
        }))
      }

      const profileNames = ['默认', ...Object.keys(settings.profiles).filter((name) => name !== '默认')]

      return h(
        'aside',
        {
          ref: panelRef,
          className: onRight ? 'sc-side' : 'sc-side sc-sideLeft',
          role: 'dialog',
          'aria-label': t('settings'),
          'data-bg': background.mode,
          style: { width: panelWidth + 'px' },
        },
        h(
          'div',
          { className: 'sc-sideHead' },
          h('span', { className: 'sc-sideTitle' }, t('settings')),
          h('button', {
            type: 'button',
            className: 'sc-pinBtn',
            'aria-pressed': pinned ? 'true' : 'false',
            'aria-label': pinned ? t('unpin') : t('pin'),
            title: pinned ? t('unpin') : t('pin'),
            onClick: onTogglePin,
          }, h(PinGlyph, { size: 13 })),
        ),
        h(
          'div',
          { className: 'sc-sideBody' },
          // ---- the sidebar entry, first because it sits outside the calendar ----
          h('section', { className: 'sc-section' },
            h('div', { className: 'sc-sectionTitle' }, t('pluginButton')),
            h('div', { className: 'sc-triple sc-triple2' },
              swatchCell('launchIcon', 'launchIcon', '#4D6BFE', ''),
              swatchCell('launchText', 'launchText', '#808080', ''),
              swatchCell('launchBorder', 'launchBorder', '#808080', ''),
              swatchCell('launchBg', 'launchBg', '#808080', ''),
            ),
          ),
          // ---- background ----
          h('section', { className: 'sc-section' },
            h('div', { className: 'sc-sectionTitle' }, t('background')),
            h(
              'div',
              { className: 'sc-tabs' },
              [['color', t('bgColor')], ['image', t('bgImage')]].map(([value, label]) => h(
                'button',
                {
                  key: value,
                  type: 'button',
                  className: 'sc-tab',
                  'aria-pressed': background.mode === value ? 'true' : 'false',
                  onClick: () => { if (value === 'color') switchToColor(); else { patchBackground({ mode: value }) } },
                },
                label,
              )),
            ),
            background.mode === 'color'
              ? h(
                React.Fragment,
                null,
                h('div', { className: 'sc-field' },
                  h('span', { className: 'sc-label' }, t('color')),
                  h('input', {
                    type: 'color',
                    className: 'sc-colorInput',
                    value: background.color,
                    style: { background: background.color },
                    onChange: (event) => { patchBackground({ color: event.target.value.toUpperCase() }) },
                  }),
                  h('button', {
                    type: 'button',
                    className: 'sc-btn sc-btnTiny',
                    title: t('bgDefault'),
                    onClick: () => { patchBackground({ mode: 'default' }) },
                  }, t('bgDefault')),
                ),
                h('label', { className: 'sc-field' },
                  h('span', { className: 'sc-label' }, t('opacity')),
                  h('input', {
                    type: 'range',
                    className: 'sc-range',
                    min: 0,
                    max: 100,
                    value: background.alpha,
                    onChange: (event) => { patchBackground({ alpha: Number(event.target.value) }) },
                  }),
                  h('span', { className: 'sc-value' }, background.alpha + '%'),
                ),
              )
              : null,
            background.mode === 'image'
              ? h(
                React.Fragment,
                null,
                background.image === ''
                  ? h('label', { className: 'sc-filePick' },
                    h('span', null, t('pickImage')),
                    h('input', { type: 'file', accept: 'image/*', className: 'sc-fileHidden', onChange: pickImage }),
                  )
                  : h(
                    React.Fragment,
                    null,
                    h('div', { className: 'sc-photoRow' },
                      h('label', {
                        className: 'sc-photo',
                        title: t('replaceImage'),
                        style: { backgroundImage: 'url("' + background.image + '")' },
                      },
                      h('input', { type: 'file', accept: 'image/*', className: 'sc-fileHidden', onChange: pickImage }),
                      ),
                      h('div', {
                        className: 'sc-pad',
                        title: t('photoPositionHint'),
                        'aria-label': t('photoPositionHint'),
                        tabIndex: 0,
                        onPointerEnter: () => { padHoverRef.current = true },
                        onPointerLeave: () => { padHoverRef.current = false },
                        onKeyDown: (event) => {
                          // `background-position` runs opposite to the visual
                          // direction, so left/up add and right/down subtract.
                          const delta = event.key === 'ArrowLeft' ? [1, 0]
                            : event.key === 'ArrowRight' ? [-1, 0]
                              : event.key === 'ArrowUp' ? [0, 1]
                                : event.key === 'ArrowDown' ? [0, -1]
                                  : null
                          if (delta === null) return
                          event.preventDefault()
                          event.stopPropagation()
                          patchBackground({
                            imageX: Math.max(0, Math.min(100, background.imageX + delta[0] * 2)),
                            imageY: Math.max(0, Math.min(100, background.imageY + delta[1] * 2)),
                          })
                        },
                        onPointerDown: (event) => {
                          event.preventDefault()
                          const pad = event.currentTarget
                          if (typeof pad.setPointerCapture === 'function') {
                            try { pad.setPointerCapture(event.pointerId) } catch { /* best effort */ }
                          }
                          const rect = pad.getBoundingClientRect()
                          const startX = event.clientX
                          const startY = event.clientY
                          const fromX = background.imageX
                          const fromY = background.imageY
                          const clamp = (value) => Math.max(0, Math.min(100, value))
                          // Relative drag: the photo moves with the pointer from
                          // wherever it is; a plain click leaves it alone. The
                          // values are mirrored because `background-position`
                          // moves the photo the other way round.
                          let dragging = false
                          const onMove = (moveEvent) => {
                            const dx = moveEvent.clientX - startX
                            const dy = moveEvent.clientY - startY
                            if (!dragging && Math.abs(dx) < 2 && Math.abs(dy) < 2) return
                            dragging = true
                            patchBackground({
                              imageX: Math.round(clamp(fromX - (dx / rect.width) * 100)),
                              imageY: Math.round(clamp(fromY - (dy / rect.height) * 100)),
                            })
                          }
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove)
                            window.removeEventListener('pointerup', onUp)
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        },
                      },
                      h('span', {
                        className: 'sc-padLayer',
                        style: {
                          backgroundImage: 'url("' + background.image + '")',
                          backgroundPosition: background.imageX + '% ' + background.imageY + '%',
                          transform: 'translate(' + panPercent(background.imageX, zoomFactor) + '%, ' + panPercent(background.imageY, zoomFactor) + '%) scale(' + zoomFactor + ')',
                        },
                      }),
                      h('button', {
                        type: 'button',
                        className: 'sc-padReset',
                        title: t('resetPosition'),
                        'aria-label': t('resetPosition'),
                        onPointerDown: (event) => { event.stopPropagation() },
                        onClick: (event) => {
                          event.stopPropagation()
                          patchBackground({ imageX: 50, imageY: 50 })
                        },
                      }, '↺'),
                      ),
                    ),
                    h('label', { className: 'sc-field' },
                      h('span', { className: 'sc-label' }, t('zoom')),
                      h('input', {
                        type: 'range',
                        className: 'sc-range',
                        min: 100,
                        max: 300,
                        step: 5,
                        value: background.imageZoom,
                        onChange: (event) => { patchBackground({ imageZoom: Number(event.target.value) }) },
                      }),
                      h('span', { className: 'sc-value' }, background.imageZoom + '%'),
                    ),
                    h('label', { className: 'sc-field' },
                      h('span', { className: 'sc-label' }, t('opacity')),
                      h('input', {
                        type: 'range',
                        className: 'sc-range',
                        min: 0,
                        max: 100,
                        value: background.imageAlpha,
                        onChange: (event) => { patchBackground({ imageAlpha: Number(event.target.value) }) },
                      }),
                      h('span', { className: 'sc-value' }, background.imageAlpha + '%'),
                    ),
                    h('button', {
                      type: 'button',
                      className: 'sc-btn',
                      // Drop only the photo: the reader stays in photo mode and
                      // can pick another one straight away.
                      onClick: () => { patchBackground({ image: '' }) },
                    }, t('removeImage')),
                  ),
              )
              : null,
          ),
          // ---- theme colours: the three colours share one row ----------
          h('section', { className: 'sc-section' },
            h('div', { className: 'sc-sectionTitle' }, t('theme')),
            h('div', { className: 'sc-triple' },
              swatchCell('textColor', 'text', '#808080', '', true),
              swatchCell('borderColor', 'border', '#808080', ''),
              swatchCell('accentColor', 'accent', '#4D6BFE', DEFAULT_ACCENT),
            ),
            h('div', { className: 'sc-cell2 sc-cell2Wide' },
              h(FontPicker, {
                t,
                value: look.font,
                weight: look.fontWeight,
                recent: look.fontRecent,
                onPick: (family, pickedWeight) => {
                  if (family === '') {
                    patchLook({ font: '', fontWeight: '' })
                    return
                  }
                  const id = family + '|' + pickedWeight
                  const nextRecent = [id, ...look.fontRecent.filter((entry) => entry !== id)].slice(0, 3)
                  patchLook({ font: family, fontWeight: String(pickedWeight), fontRecent: nextRecent })
                },
              }),
            ),
          ),
          // ---- colour family ----
          h('section', { className: 'sc-section sc-sectionPalette' },
            h(
              'div',
              { className: 'sc-sectionHead' },
              h('span', { className: 'sc-sectionTitle' }, t('palette')),
              h('button', {
                type: 'button',
                className: 'sc-iconBtn sc-iconBtnAdd',
                'aria-label': t('addColor'),
                title: t('addColor'),
                disabled: look.palette.length >= 12,
                onClick: addPaletteColor,
              }, '+'),
              h('button', {
                type: 'button',
                className: 'sc-iconBtn',
                'aria-label': t('removeColor'),
                title: t('removeColor'),
                disabled: look.palette.length <= 2,
                onClick: removePaletteColor,
              }, '−'),
              h('button', {
                type: 'button',
                className: 'sc-iconBtn',
                'aria-label': t('moveLeft'),
                title: t('moveLeft'),
                disabled: picked === null || picked <= 0,
                onClick: () => { movePicked(-1) },
              }, h(ChevronGlyph, { size: 12, direction: 'left' })),
              h('button', {
                type: 'button',
                className: 'sc-iconBtn',
                'aria-label': t('moveRight'),
                title: t('moveRight'),
                disabled: picked === null || picked >= look.palette.length - 1,
                onClick: () => { movePicked(1) },
              }, h(ChevronGlyph, { size: 12, direction: 'right' })),
            ),
            h('div', { className: 'sc-paletteLine' },
            h('div', { className: 'sc-palette' }, look.palette.map((color, index) => h(
              'div',
              // The key must not contain the colour: a changing key remounts the
              // row and macOS closes the colour panel the drag is happening in.
              {
                key: index,
                className: 'sc-paletteRow' + (picked === index ? ' sc-paletteRowPicked' : ''),
                onPointerDown: () => { setPicked(index) },
              },
              h('input', {
                type: 'color',
                className: 'sc-colorInput sc-swatch',
                value: color,
                title: color,
                style: { background: color },
                onChange: (event) => {
                  const next = look.palette.slice()
                  next[index] = event.target.value.toUpperCase()
                  patchPalette(next)
                },
              }),
            ))),
            h('button', {
              type: 'button',
              className: 'sc-btn sc-btnTiny sc-paletteReset',
              title: t('resetPalette'),
              onClick: () => { patchPalette(PALETTE.slice()); setPicked(null) },
            }, t('resetPalette')),
            ),
          ),
          // ---- profiles ----
          h('section', { className: 'sc-section' },
            h('div', { className: 'sc-sectionTitle' }, t('profiles')),
            h('select', { className: 'sc-select', value: settings.active, onChange: switchProfile },
              profileNames.map((name) => h('option', { key: name, value: name }, name))),
            h('div', { className: 'sc-panelRow' },
              h('input', {
                type: 'text',
                className: 'sc-textInput',
                placeholder: t('profileName'),
                value: nameDraft,
                onChange: (event) => { setNameDraft(event.target.value) },
              }),
              h('button', {
                type: 'button',
                className: 'sc-btn',
                disabled: look === undefined,
                onClick: saveAsProfile,
              }, t('saveAsProfile')),
            ),
            h('div', { className: 'sc-panelRow' },
              h('button', {
                type: 'button',
                className: 'sc-btn',
                onClick: saveProfile,
              }, t('saveProfile')),
              h('button', {
                type: 'button',
                className: 'sc-btn',
                disabled: nameDraft.trim() === '',
                title: t('renameProfile'),
                onClick: renameProfile,
              }, t('renameProfile')),
              h('button', {
                type: 'button',
                className: 'sc-btn',
                disabled: settings.active === '默认',
                onClick: removeProfile,
              }, t('deleteProfile')),
            ),
          ),
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Styles. The row deliberately does NOT copy the two filled conversation
    // buttons above it: it is a browsing tool, so it stays outlined and takes
    // the calendar's accent instead of a raised fill. The card and the grid
    // copy the host's floating-card and date-picker recipes, so both themes,
    // the elevation hairline, and the backdrop material come from the page
    // instead of from literals.
    // ---------------------------------------------------------------------

    const styles = `
      /* Text should sit in the same place whichever family is chosen. Every
         font puts a different amount of space above the cap height and below
         the baseline, and a centred box then pushes the glyphs up or down.
         Trimming the line box to cap-height/baseline makes that space zero, so
         centring becomes family-independent. Engines without the property
         simply ignore it. */
      .sc-shell,
      .sc-shell *,
      .sc-stack button {
        text-box-trim: trim-both;
        text-box-edge: cap alphabetic;
      }
      /* The font list previews keep their natural leading: trimming squeezed
         the rows on top of each other. */
      .sc-fontPicker,
      .sc-fontPicker *,
      .sc-fontMenu,
      .sc-fontMenu * {
        text-box-trim: none;
        text-box-edge: auto;
      }
      /* Single-line labels clip themselves for the ellipsis, and a trimmed
         line box is shorter than a CJK glyph, so the top and bottom of the
         characters were being cut off. These keep their natural box; a
         sub-pixel drift per family is invisible at this size. */
      .sc-tripleLabel,
      .sc-cell2Label,
      .sc-launchLabel,
      .sc-title,
      .sc-dayLabel,
      .sc-groupTitle,
      .sc-rowTitle,
      .sc-sectionTitle,
      .sc-fontBtnLabel {
        text-box-trim: none;
        text-box-edge: auto;
      }
      .sc-fontItem {
        line-height: 1.6;
      }
      /* The brand blue from DSH's own mark, at the owner's explicit request for
         a brighter accent; it is one hue in both themes. Each seat's container
         can override it inline when the reader picks another colour. */
      .sc-stack {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .sc-stackRail {
        flex: none;
        width: 36px;
        gap: 4px;
      }
      /* Unlike the two filled conversation buttons above it, this row is a
         tool: outlined, unfilled, and accented with the calendar's own colour,
         so its different purpose reads before its label does. */
      /* Closed, the entry keeps the hairline outline of a button but stays
         unfilled; open, it takes a light wash of the brand blue, so the colour
         means "this calendar is showing" rather than decorating the row. */
      .sc-launch {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        height: 38px;
        padding: 8px 12px;
        margin: 0;
        box-sizing: border-box;
        border: 1px solid var(--sc-launch-border, var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12))));
        border-radius: var(--dsw-radius-md, 10px);
        background: var(--sc-launch-bg, transparent);
        color: var(--sc-launch-text, var(--sc-text-strong, var(--dsw-alias-label-primary)));
        font: inherit;
        font-size: 14px;
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
        overflow: hidden;
      }
      .sc-launch svg {
        flex: none;
        color: var(--sc-launch-icon, var(--sc-calendar-accent));
      }
      .sc-launch[aria-expanded='true'] {
        border-color: var(--sc-launch-border, color-mix(in srgb, var(--sc-calendar-accent) 45%, transparent));
        background: var(--sc-launch-bg, color-mix(in srgb, var(--sc-calendar-accent) 15%, transparent));
      }
      .sc-launch:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--sc-calendar-accent));
        outline-offset: 1px;
      }
      @media (hover: hover) {
        .sc-launch:not([aria-expanded='true']):hover,
        .sc-launchRail:not([aria-expanded='true']):hover {
          background: var(--dsw-alias-interactive-bg-hover);
        }
      }
      .sc-launchRail {
        width: 36px;
        height: 36px;
        padding: 0;
      }
      /* The look editor: a second column of the same surface, divided from the
         calendar by a hairline membrane. */
      .sc-side {
        position: relative;
        z-index: 0;
        flex: none;
        display: flex;
        flex-direction: column;
        height: 100%;
        box-sizing: border-box;
        border-left: 0.5px solid var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
        background: transparent;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-size: 12.5px;
        overflow: hidden;
      }
      .sc-sideLeft {
        border-left: 0;
        border-right: 0.5px solid var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
      }
      .sc-sideHead {
        flex: none;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-bottom: 0.5px solid var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
      }
      .sc-sideTitle {
        flex: 1 1 auto;
        font-size: 13px;
        font-weight: 600;
      }
      .sc-pinBtn {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text-dim, var(--dsw-alias-label-tertiary));
        cursor: pointer;
      }
      .sc-pinBtn:hover {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-pinBtn[aria-pressed='true'] {
        background: color-mix(in srgb, var(--sc-calendar-accent) 16%, transparent);
        color: var(--sc-calendar-accent);
      }
      .sc-sideBody {
        flex: 1 1 auto;
        min-height: 0;
        /* The editor never shows a scrollbar, but the wheel still reaches the
           last section on a short window instead of clipping it. */
        overflow-y: auto;
        scrollbar-width: none;
        padding: 2px 10px 8px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .sc-sideBody::-webkit-scrollbar {
        width: 0;
        height: 0;
      }
      /* The colour list scrolls sideways, not the editor: it keeps its own
         height like every other section. */
      .sc-sectionPalette {
        flex: none;
      }
      .sc-section {
        display: flex;
        flex-direction: column;
        gap: 5px;
        padding-top: 6px;
        border-top: 0.5px solid var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
      }
      .sc-section:first-child {
        border-top: 0;
        padding-top: 2px;
      }
      .sc-sectionHead {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .sc-sectionHead .sc-sectionTitle {
        flex: 1 1 auto;
      }
      .sc-sectionHead .sc-iconBtn {
        width: 20px;
        height: 20px;
        font-size: 14px;
      }
      .sc-sectionTitle {
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.01em;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        text-transform: none;
      }
      .sc-tabs {
        display: flex;
        gap: 2px;
        padding: 2px;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 5%, transparent);
      }
      .sc-tab {
        flex: 1 1 0;
        min-height: 24px;
        padding: 0 6px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .sc-tab[aria-pressed='true'] {
        background: color-mix(in srgb, var(--sc-calendar-accent) 16%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-weight: 600;
      }
      .sc-field .sc-colorInput {
        width: 34px;
        height: 24px;
      }
      .sc-field {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .sc-label {
        flex: none;
        min-width: 52px;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
      }
      .sc-value {
        flex: none;
        min-width: 38px;
        text-align: right;
        font-variant-numeric: tabular-nums;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
      }
      /* Every colour control is framed: the swatch still fills the inside. */
      .sc-colorInput {
        flex: none;
        width: 30px;
        height: 24px;
        padding: 0;
        box-sizing: border-box;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 7px;
        background: none;
        cursor: pointer;
        -webkit-appearance: none;
        appearance: none;
      }
      .sc-colorInput:hover {
        border-color: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 35%, transparent);
      }
      .sc-colorInput::-webkit-color-swatch-wrapper {
        padding: 0;
      }
      /* The colour is drawn as the input's own background, so it fills exactly
         the border's shape; the native swatch is only the click target. */
      .sc-colorInput::-webkit-color-swatch {
        border: 0;
        border-radius: inherit;
        opacity: 0;
      }
      /* Same box as the 默认 button beside it: height, radius and frame match. */
      .sc-swatch {
        width: 26px;
        height: 24px;
        border-radius: 7px;
      }
      .sc-textInput {
        flex: 1 1 auto;
        min-width: 0;
        height: 24px;
        padding: 0 8px;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 6px;
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 4%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11.5px;
      }
      .sc-range {
        flex: 1 1 auto;
        min-width: 0;
        accent-color: var(--sc-calendar-accent);
      }
      /* The picker is our own button; the native control stays off-screen, so
         its "no file chosen" line never shows. */
      .sc-filePick {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-height: 26px;
        padding: 3px 10px;
        box-sizing: border-box;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)));
        border-radius: 7px;
        background: transparent;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-size: 12px;
        cursor: pointer;
      }
      .sc-filePick:hover {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 8%, transparent);
      }
      .sc-fileHidden {
        display: none;
      }
      .sc-photoRow {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .sc-photo {
        position: relative;
        flex: 1 1 auto;
        display: block;
        height: 84px;
        box-sizing: border-box;
        overflow: hidden;
        cursor: pointer;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        /* The thumbnail is a still frame: filled and centred, never panned. */
        background-size: cover;
        background-position: center;
        background-repeat: no-repeat;
      }
      /* Drag pad: the same photo, smaller; the dot is where the photo is
         anchored inside the frame. */
      .sc-pad {
        position: relative;
        flex: none;
        width: 84px;
        height: 84px;
        box-sizing: border-box;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        overflow: hidden;
        background-size: cover;
        background-position: center;
        cursor: grab;
        touch-action: none;
      }
      .sc-padReset {
        position: absolute;
        top: 3px;
        right: 3px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: color-mix(in srgb, #000 45%, transparent);
        color: #fff;
        font-size: 11px;
        line-height: 1;
        cursor: pointer;
      }
      .sc-padReset:hover {
        background: color-mix(in srgb, #000 65%, transparent);
      }
      .sc-pad:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--sc-calendar-accent));
        outline-offset: -2px;
      }
      /* The pad previews the photo with the framing in effect, so dragging shows
         the result directly. */
      .sc-padLayer {
        position: absolute;
        inset: 0;
        background-size: cover;
        background-position: center;
        pointer-events: none;
      }
      .sc-btn {
        flex: none;
        min-height: 26px;
        padding: 3px 10px;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)));
        border-radius: 7px;
        background: transparent;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .sc-btn:hover:enabled {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 8%, transparent);
      }
      .sc-btn:active:enabled {
        background: color-mix(in srgb, var(--sc-calendar-accent) 22%, transparent);
        border-color: color-mix(in srgb, var(--sc-calendar-accent) 55%, transparent);
      }
      .sc-btn[aria-pressed='true'] {
        border-color: color-mix(in srgb, var(--sc-calendar-accent) 55%, transparent);
        background: color-mix(in srgb, var(--sc-calendar-accent) 14%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-btn:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .sc-btnWide {
        width: 100%;
      }
      .sc-iconBtn {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font: inherit;
        font-size: 14px;
        line-height: 1;
        cursor: pointer;
      }
      .sc-iconBtn:hover {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-fontPicker {
        position: relative;
        flex: 1 1 auto;
        min-width: 0;
      }
      .sc-fontBtn {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        width: 100%;
        height: 26px;
        padding: 0 8px;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 7px;
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 4%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .sc-fontBtnLabel {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: left;
      }
      .sc-fontCaret {
        flex: none;
        color: var(--sc-text-dim, var(--dsw-alias-label-tertiary));
        font-size: 10px;
      }
      .sc-fontSearch {
        position: sticky;
        top: -4px;
        z-index: 1;
        padding: 2px 2px 6px;
        background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)));
      }
      .sc-fontSearchInput {
        width: 100%;
        box-sizing: border-box;
        font-family: inherit;
      }
      .sc-fontEmpty {
        padding: 6px 8px;
        color: var(--sc-text-dim, var(--dsw-alias-label-tertiary));
        font-size: 12px;
      }
      .sc-fontMenu {
        position: fixed;
        z-index: 4;
        overflow-y: auto;
        padding: 4px;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)));
        box-shadow: var(--dsw-elevation-prominent);
      }
      .sc-fontItem {
        display: block;
        width: 100%;
        padding: 4px 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-size: 13px;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
      }
      .sc-fontItem:hover {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
      }
      .sc-fontItemAuto {
        color: var(--sc-text, var(--dsw-alias-label-secondary));
      }
      .sc-fontSep {
        height: 1px;
        margin: 4px 2px;
        background: var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
      }
      .sc-paletteLine {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .sc-paletteReset {
        flex: none;
        width: auto;
        padding: 0 8px;
        white-space: nowrap;
      }
      .sc-palette {
        flex: 1 1 auto;
        /* Never shorter than a swatch: a squeezed row clipped their tops. */
        min-height: 32px;
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        overflow-y: hidden;
        padding: 4px 2px 6px;
        box-sizing: border-box;
      }
      .sc-paletteRow {
        flex: none;
        display: flex;
        align-items: center;
        gap: 2px;
      }
      .sc-paletteRowPicked .sc-swatch {
        box-shadow: 0 0 0 2px var(--sc-calendar-accent);
      }
      /* Paired controls: two columns keep the editor short. */
      .sc-triple {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
      }
      .sc-triple2 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .sc-tripleCell {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }
      .sc-tripleRow {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }
      .sc-tripleLabel {
        max-width: 100%;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font: inherit;
        font-size: 11px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
      }
      .sc-tripleLabel {
        cursor: default;
      }
      .sc-tripleLabelGradient:hover {
        filter: brightness(1.12) saturate(1.1);
      }
      .sc-grid2 {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .sc-cell2 {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
      }
      .sc-cell2Span {
        grid-column: 1 / -1;
      }
      .sc-cell2Label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font-size: 11px;
      }
      .sc-cell2Row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      /* Exactly the same box as the colour button it sits beside. */
      .sc-btnTiny {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 24px;
        padding: 0;
        box-sizing: border-box;
        font-size: 11px;
        border-radius: 7px;
      }
      .sc-swatchSmall {
        width: 34px;
        height: 24px;
      }
      .sc-paletteRow .sc-iconBtn {
        width: 16px;
        height: 22px;
        font-size: 12px;
      }
      .sc-panelRow {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .sc-select {
        width: 100%;
        height: 26px;
        padding: 0 6px;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)));
        border-radius: 7px;
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 4%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-size: 12px;
      }
      /* The editor must not paint the platform's focus ring: clicking a field or
         a button used to leave a dark outline behind. Keyboard focus gets a soft
         accent ring instead, and mouse focus shows nothing extra. */
      .sc-side button:focus,
      .sc-side select:focus,
      .sc-side input:focus {
        outline: none;
      }
      .sc-side button:focus-visible,
      .sc-side select:focus-visible,
      .sc-side input:focus-visible {
        outline: none;
        box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--sc-calendar-accent) 55%, transparent);
      }
      .sc-launchLabel {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      @media (hover: hover) {
        .sc-launch:hover {
          border-color: color-mix(in srgb, var(--sc-calendar-accent) 68%, transparent);
          background: color-mix(in srgb, var(--sc-calendar-accent) 10%, transparent);
          color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        }
        .sc-launchRail:hover {
          border-color: color-mix(in srgb, var(--sc-calendar-accent) 55%, transparent);
          background: color-mix(in srgb, var(--sc-calendar-accent) 10%, transparent);
        }
      }

      /* One surface for the calendar and its look editor: the shell owns the
         position, the background and the outer radius, so the two columns read
         as a single shape — a cell dividing, not two cards side by side. */
      .sc-shell {
        position: fixed;
        /* Vertical centring without a transform: auto margins split the free
           space, which keeps the backdrop blur sampling correctly. */
        top: 0;
        bottom: 0;
        margin-top: auto;
        margin-bottom: auto;
        z-index: 1;
        display: flex;
        flex-direction: row;
        align-items: stretch;
        max-height: calc(100vh - 24px);
        box-sizing: border-box;
        border-radius: 16px;
        /* No backdrop-filter here: it promotes the surface to its own composited
           layer, and a quick hover's background change can then miss the frame
           that paints before the pointer leaves — the control looks inert when
           the pointer moves fast. The menu token is already 94% opaque, so the
           blur bought nothing visible. */
        background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)));
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        box-shadow: var(--dsw-elevation-prominent);
        --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
        --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
        --sc-calendar-accent: #4D6BFE;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-size: 13px;
        line-height: normal;
        overflow: hidden;
      }
      /* A local photo sits above the surface at the chosen opacity and spans the
         whole shape, so it continues across the seam between the columns. */
      /* Each column carries the photo so it is centred on that column — the
         calendar first of all — instead of on the fused shape. */
      .sc-card[data-bg='image']::before,
      .sc-side[data-bg='image']::before {
        content: '';
        position: absolute;
        inset: 0;
        /* Above the surface, behind every label and control: without this the
           positioned layer painted over the in-flow content. */
        z-index: -1;
        background-image: var(--sc-bg-image, none);
        background-size: cover;
        background-position: var(--sc-bg-x, 50%) var(--sc-bg-y, 50%);
        /* Zoom scales the whole layer; the pan then moves the extra overflow. */
        transform: translate(var(--sc-bg-tx, 0%), var(--sc-bg-ty, 0%)) scale(var(--sc-bg-zoom, 1));
        opacity: var(--sc-bg-alpha, 0.6);
        pointer-events: none;
      }
      .sc-card {
        position: relative;
        z-index: 0;
        flex: 1 1 auto;
        min-width: 0;
        height: 100%;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
        background: transparent;
        overflow: hidden;
        outline: none;
      }
      /* The month is a heading; the four controls below split the row evenly,
         so there is no dead stretch between them to miss. */
      .sc-titleRow {
        flex: none;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px 8px 2px;
      }
      .sc-titleSpacer {
        flex: none;
        width: 24px;
      }
      .sc-title {
        flex: 1 1 auto;
        min-width: 0;
        text-align: center;
        font-size: 14px;
        font-weight: 600;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sc-gearBtn {
        flex: 0 0 30px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: auto;
        min-height: 26px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        cursor: pointer;
      }
      .sc-gearBtn:hover,
      .sc-gearBtn.sc-hot {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-gearBtn[aria-expanded='true'] {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 12%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-gearBtn:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--sc-calendar-accent));
        outline-offset: -2px;
      }
      /* The month row is dressed exactly like the rule switch below it: one
         outlined track holding two-pixel-apart segments. */
      .sc-head {
        flex: none;
        display: flex;
        align-items: stretch;
        gap: 2px;
        margin: 0 10px 4px;
        padding: 2px;
        min-height: 30px;
        box-sizing: border-box;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 5%, transparent);
        user-select: none;
      }
      .sc-navBtn {
        flex: 1 1 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: auto;
        min-height: 26px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        cursor: pointer;
      }
      .sc-navBtn:focus-visible,
      .sc-today:focus-visible,
      .sc-cell:focus-visible,
      .sc-row:focus-visible,
      .sc-retry:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: -2px;
      }
      @media (hover: hover) {
        .sc-navBtn:hover,
        .sc-today:hover {
          background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
          color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        }
        /* Both segments react to the pointer: the resting one lifts, the
           pressed one deepens, so a click never reads as "nothing happened". */
        .sc-seg:not([aria-pressed='true']):hover {
          background: var(--dsw-alias-interactive-bg-hover);
          color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        }
        .sc-seg[aria-pressed='true']:hover {
          background: color-mix(in srgb, var(--sc-calendar-accent) 22%, transparent);
        }
        .sc-cell:hover {
          background: color-mix(in srgb, var(--sc-calendar-accent) 10%, transparent);
        }
        .sc-row:hover {
          background: color-mix(in srgb, var(--sc-accent, currentColor) 12%, transparent);
        }
        .sc-retry:hover {
          background: var(--dsw-alias-interactive-bg-hover);
        }
      }
      /* Pointer-driven twins of the header hover rules: a class change is a
         guaranteed repaint, so the controls answer on every entry. */
      .sc-navBtn.sc-hot {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-today.sc-hot {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      /* The grouping switch gets its own full-width row: two big segments,
         impossible to miss with the pointer. */
      .sc-modes {
        flex: none;
        display: flex;
        gap: 2px;
        margin: 0 10px 6px;
        padding: 2px;
        box-sizing: border-box;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 5%, transparent);
      }
      .sc-seg {
        flex: 1 1 0;
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: 0;
        height: 26px;
        padding: 0 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font: inherit;
        font-size: 12px;
        line-height: normal;
        cursor: pointer;
      }
      .sc-seg[aria-pressed='true'] {
        background: color-mix(in srgb, var(--sc-calendar-accent) 16%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-weight: 600;
      }
      .sc-seg:active {
        background: color-mix(in srgb, var(--sc-calendar-accent) 26%, transparent);
      }
      .sc-seg:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--sc-calendar-accent));
        outline-offset: -1px;
      }
      .sc-navBtn.sc-hot,
      .sc-today.sc-hot {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-seg.sc-hot {
        background: color-mix(in srgb, var(--sc-text-strong, var(--dsw-alias-label-primary)) 9%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-seg[aria-pressed='true'].sc-hot {
        background: color-mix(in srgb, var(--sc-calendar-accent) 22%, transparent);
      }
      .sc-today {
        flex: 1 1 0;
        display: flex;
        align-items: center;
        justify-content: center;
        height: auto;
        min-height: 26px;
        padding: 0 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font: inherit;
        font-size: 12px;
        line-height: normal;
        cursor: pointer;
      }
      .sc-weekRow {
        flex: none;
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 2px;
        margin-top: 4px;
        padding: 0 10px;
      }
      .sc-weekday {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 24px;
        color: var(--sc-text-dim, var(--dsw-alias-label-tertiary));
        font-size: 12px;
      }
      .sc-grid {
        flex: none;
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 3px;
        padding: 0 10px 8px;
      }
      .sc-cell {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 5px;
        height: 38px;
        padding: 0;
        box-sizing: border-box;
        border: 1.5px solid var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
        /* The neutral frame is a faint ink by default; a custom border colour
           overrides it like every other outline. */
        border-color: var(--sc-border, color-mix(in srgb, var(--dsw-alias-label-secondary) 15%, transparent));
        border-radius: 10px;
        background: transparent;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-size: 14px;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        outline: none;
      }
      .sc-cellBlank {
        cursor: default;
        visibility: hidden;
      }
      /* A day with sessions paints its frame in the Workspace colours: one
         solid colour, or a gradient through every Workspace that created
         sessions that day. The frame is a masked ring so the rounded corners
         survive, and the cell's own border steps aside for it. */
      .sc-cell {
        position: relative;
      }
      .sc-cellFilled {
        border-color: transparent;
      }
      .sc-cellFilled::before {
        content: '';
        position: absolute;
        inset: -1.5px;
        border-radius: inherit;
        padding: 1.5px;
        background: var(--sc-ring, var(--sc-border, var(--dsw-alias-border-l3)));
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        mask-composite: exclude;
        pointer-events: none;
      }
      .sc-cellToday:not(.sc-cellFilled) {
        border-color: color-mix(in srgb, var(--sc-calendar-accent) 62%, transparent);
      }
      /* Today's number stays plain text — white in the dark theme, ink in the
         light one — because the brand blue on the card was hard to read. The
         underline carries the "today" mark instead. */
      .sc-cellToday .sc-dayNum {
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-weight: 700;
        text-decoration: underline;
        text-decoration-color: color-mix(in srgb, var(--sc-calendar-accent) 70%, transparent);
        text-decoration-thickness: 1.5px;
        text-underline-offset: 2px;
      }
      .sc-cellSelected {
        background: color-mix(in srgb, var(--sc-calendar-accent) 16%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-weight: 600;
      }
      .sc-cellSelected:not(.sc-cellFilled) {
        border-color: var(--sc-calendar-accent);
      }
      .sc-dayNum {
      }
      /* One dot per Workspace present that day; a row holds five, then wraps. */
      .sc-dots {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 3px;
        max-width: 38px;
        max-height: 13px;
        overflow: hidden;
      }
      .sc-dot {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--sc-dot, var(--sc-text-dim, var(--dsw-alias-label-tertiary)));
      }
      .sc-divider {
        flex: none;
        height: 1px;
        margin: 0 10px;
        background: var(--sc-border, var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06)));
      }
      .sc-dayHead {
        flex: none;
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        padding: 9px 14px 3px;
      }
      .sc-dayLabel {
        font-size: 12.5px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sc-dayCount {
        flex: none;
        font-size: 11.5px;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
      }
      .sc-list {
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        padding: 3px 8px 10px;
      }
      .sc-group {
        flex: none;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .sc-group + .sc-group {
        margin-top: 8px;
      }
      /* --sc-accent arrives inline from the Workspace palette: one colour per
         Workspace, used by the group glyph and its rows' hairlines. */
      /* The Workspace heading stays pinned while its own rows scroll past, so
         a busy day never loses track of which group you are reading. */
      /* The heading folds its group, like a workspace row in the sidebar. */
      .sc-groupHead {
        position: sticky;
        top: 0;
        z-index: 1;
        display: flex;
        align-items: center;
        gap: 5px;
        width: 100%;
        padding: 6px 7px 3px;
        border: 0;
        border-radius: 6px;
        /* Same wash as the session rows, so the group title sits on the list
           instead of on a solid band. */
        background: color-mix(in srgb, var(--sc-accent, currentColor) 5%, transparent);
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        text-align: left;
        cursor: pointer;
      }
      .sc-groupHead:hover {
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
      }
      .sc-groupHead:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--sc-calendar-accent));
        outline-offset: -2px;
      }
      .sc-groupChevron {
        flex: none;
        display: inline-flex;
        color: var(--sc-text-dim, var(--dsw-alias-label-tertiary));
        transform: rotate(90deg);
        transition: transform 120ms ease;
      }
      .sc-groupChevronFolded {
        transform: rotate(0deg);
      }
      .sc-groupHead svg {
        color: var(--sc-accent, currentColor);
      }
      .sc-groupTitle {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sc-groupCount {
        margin-left: auto;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }
      .sc-row {
        display: flex;
        align-items: center;
        gap: 9px;
        width: 100%;
        padding: 4px 8px;
        box-sizing: border-box;
        border: 1px solid var(--sc-border, var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12)));
        border-color: color-mix(in srgb, var(--sc-accent, currentColor) 42%, transparent);
        border-radius: 9px;
        background: color-mix(in srgb, var(--sc-accent, currentColor) 5%, transparent);
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-size: 13.5px;
        text-align: left;
        cursor: pointer;
      }
      .sc-rowTitle {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sc-rowTime {
        flex: none;
        font-size: 11px;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font-variant-numeric: tabular-nums;
      }
      .sc-note {
        flex: none;
        /* Auto vertical margins centre the note in whatever space is left, so
           a fixed-height card never leaves it stranded at the top. */
        margin: auto 0;
        padding: 18px 16px 20px;
        text-align: center;
        color: var(--sc-text, var(--dsw-alias-label-secondary));
        font-size: 12.5px;
      }
      .sc-note strong {
        display: block;
        margin-bottom: 4px;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font-weight: 600;
      }
      .sc-retry {
        margin-top: 10px;
        height: 28px;
        padding: 0 12px;
        border: 0.5px solid var(--sc-border, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1)));
        border-radius: 8px;
        background: transparent;
        color: var(--sc-text-strong, var(--dsw-alias-label-primary));
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }

      /* A window too short for the grid plus a list scrolls the whole card
         instead of squeezing the list out of existence. */
      @media (max-height: 560px) {
        .sc-cell {
          height: 32px;
        }
      }
      /* Below this the fixed layout cannot fit at all, so the card itself
         becomes the scroller instead of clipping the grid. */
      @media (max-height: 420px) {
        .sc-card {
          overflow-y: auto;
        }
        .sc-list {
          flex: 0 0 auto;
          overflow: visible;
        }
        .sc-note {
          margin: 0;
        }
      }
    `

    // ---------------------------------------------------------------------
    // Registration.
    // ---------------------------------------------------------------------

    /** Mount both seats and their resources. */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-calendar: dictionaries')

      // Paint from the local cache immediately, then swap in the durable file
      // once the Host answers (it survives restarts; the cache cannot).
      readSettings()
      void syncSettingsWithHost()

      // The sidebar row renders while the card is closed, so the shared
      // stylesheet lives beside both seats and is removed on dispose.
      ctx.effect(() => {
        const element = document.createElement('style')
        element.setAttribute('data-session-calendar', '')
        element.textContent = styles
        document.head.appendChild(element)
        return () => { element.remove() }
      }, 'session-calendar: styles')

      /**
       * Open one Session without dismissing the card: the calendar stays up so
       * the reader can keep picking from the same day. Dismissing remains the
       * explicit paths (the row, a click outside, Escape, a resize).
       */
      const openSession = (sessionId) => {
        try {
          ctx.uiWorkspace.openSession(sessionId)
        } catch (error) {
          console.error('session-calendar: could not open session', sessionId, error)
        }
      }

      // Outermost layer (`order: -1`): the decorated New-session row renders
      // unchanged, and this row is appended beneath it.
      ctx.effect(
        () => ctx.slots.inject('sidebar.session.action', () => ctx.slots.register({
          name: 'sidebar.session.action',
          id: 'session-calendar',
          order: -1,
          locale: NS,
        }, CalendarAction)),
        'session-calendar: sidebar action',
      )

      // The window lives in the frame-wide floating layer, so no column clips it.
      ctx.effect(
        () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-calendar',
          order: 40,
          locale: NS,
          inject: () => ({ openSession }),
        }, CalendarOverlay)),
        'session-calendar: calendar window',
      )

      // A plugin unload must not leave the shared sheet open over the page.
      ctx.effect(() => closeShared, 'session-calendar: close on dispose')
    }

    return { inject: ['slots', 'locale', 'uiWorkspace'], apply }
  },
})
