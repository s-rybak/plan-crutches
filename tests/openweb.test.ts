import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { isBrowserPaneHidden, showsBrowserPane } from '../hooks/web'

const PANE = {
  component: 'Pane' as const,
  requestId: 'plan-review',
  props: {
    title: 'Plan Review',
    isFocused: true,
    bodyColumns: 100,
    placement: 'dock' as const,
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
}

const PAGE = 'http://127.0.0.1:4817/?t=tok'
const OPTIONS = { nodePath: '/usr/bin/node', openIn: 'auto' }

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }], isError: false })
const SHOWN = text('Showing the preview pane.\n{"views":[{"placement":"primary"}],"open_panes":["preview"],"transcript_view":"normal"}')
const NOT_ON_SCREEN = text('This session is not open in any window.\n{"views":[],"open_panes":[],"transcript_view":"normal"}')
const TABS = '{\n  "browserOpen": true,\n  "tabs": [{ "tabId": "seed", "origin": "http://127.0.0.1:4817", "isActive": true }]\n}\n'

/** What the desktop app answers the mod's calls with; `undefined` means the app has no such tool. */
type App = { navigate?: ReturnType<typeof text>; showPane?: ReturnType<typeof text>; tabsContext?: ReturnType<typeof text> }

/**
 * The world beneath the mod: a page server that reports its port and exits,
 * the desktop app's browser and view tools as `app` answers them, and a system
 * opener. Returns the calls the mod made, in order.
 */
function beneath(on: On, app: App): { mcp: string[]; opened: string[] } {
  mock.clock(on)
  mock.env(on, { HOME: '/tmp/plan-crutches-test-home' })
  const mcp: string[] = []
  const opened: string[] = []
  on('session.cwd', async () => ({ value: '/work/app' }))
  on('ui.toast', async () => ({ value: undefined }))
  on('ui.log', async () => ({ value: undefined }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: '' } }))
  on('process.spawn', async function* () {
    yield { stream: 'stdout' as const, text: '{"type":"listening","port":4817,"token":"tok","url":"http://127.0.0.1:4817"}\n' }
    return { value: { code: 0, signal: null } }
  })
  on('process.run', async (_$, e) => {
    if (e.argv[0] === 'open') opened.push(e.argv.slice(1).join(' '))
    return { value: { exitCode: e.argv[0] === 'open' ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('mcp.call', async (_$, e) => {
    mcp.push(`${e.server}.${e.tool} ${JSON.stringify(e.args)}`)
    const answer =
      e.server === 'Claude_Browser' && e.tool === 'navigate'
        ? app.navigate
        : e.server === 'ccd_view' && e.tool === 'show_pane'
          ? app.showPane
          : e.server === 'Claude_Browser' && e.tool === 'tabs_context'
            ? app.tabsContext
            : undefined
    return answer ? { value: answer } : { deny: `no tool ${e.tool} on ${e.server}` }
  })
  return { mcp, opened }
}

describe('browser pane answers', () => {
  test('reads from the app answers whether the pane is in view', async () => {
    expect(showsBrowserPane(SHOWN.content)).toBe(true)
    expect(showsBrowserPane(NOT_ON_SCREEN.content)).toBe(false)
    expect(showsBrowserPane(text('{"open_panes":["diff","preview"]}').content)).toBe(true)
    expect(showsBrowserPane(text('{"open_panes":["diff"],"popped_out_panes":["preview"]}').content)).toBe(false)
    expect(showsBrowserPane([])).toBe(false)
    expect(isBrowserPaneHidden(text(`${TABS}The Browser pane is currently hidden.`).content)).toBe(true)
    expect(isBrowserPaneHidden(text(`${TABS}The Browser pane is currently displayed.`).content)).toBe(false)
    expect(isBrowserPaneHidden(text(TABS).content)).toBe(false)
    expect(isBrowserPaneHidden([{ type: 'image', data: '' }])).toBe(false)
  })
})

describe('the Open in browser button', () => {
  test('loads the page in the browser pane and brings the pane into view', { options: OPTIONS }, async ($, on) => {
    const { mcp, opened } = beneath(on, { navigate: text(`navigated to ${PAGE}`), showPane: SHOWN })
    const ui = await $.ui.mount({ plugin: 'plan-crutches', surface: 'desktop', ...PANE })
    await ui.press({ key: 'open-web' })
    await ui.unmount()
    expect(mcp).toEqual([`Claude_Browser.navigate {"url":"${PAGE}"}`, 'ccd_view.show_pane {"pane":"preview"}'])
    expect(opened).toEqual([])
  })

  test('opens the system browser when the pane holds the page but stays hidden', { options: OPTIONS }, async ($, on) => {
    const { mcp, opened } = beneath(on, { navigate: text(`navigated to ${PAGE}`), tabsContext: text(`${TABS}The Browser pane is currently hidden.`) })
    const ui = await $.ui.mount({ plugin: 'plan-crutches', surface: 'desktop', ...PANE })
    await ui.press({ key: 'open-web' })
    await ui.unmount()
    expect(mcp.map(call => call.split(' ')[0])).toEqual(['Claude_Browser.navigate', 'ccd_view.show_pane', 'Claude_Browser.tabs_context'])
    expect(opened).toEqual([PAGE])
  })

  test('opens the system browser when the session is on no screen', { options: OPTIONS }, async ($, on) => {
    const { opened } = beneath(on, { navigate: text(`navigated to ${PAGE}`), showPane: NOT_ON_SCREEN, tabsContext: text(`${TABS}The Browser pane is currently hidden.`) })
    const ui = await $.ui.mount({ plugin: 'plan-crutches', surface: 'desktop', ...PANE })
    await ui.press({ key: 'open-web' })
    await ui.unmount()
    expect(opened).toEqual([PAGE])
  })

  test('keeps to the pane when the app cannot say that it is hidden', { options: OPTIONS }, async ($, on) => {
    const { opened } = beneath(on, { navigate: text(`navigated to ${PAGE}`), tabsContext: text(`${TABS}The Browser pane is currently displayed.`) })
    const ui = await $.ui.mount({ plugin: 'plan-crutches', surface: 'desktop', ...PANE })
    await ui.press({ key: 'open-web' })
    await ui.unmount()
    expect(opened).toEqual([])
  })

  test('opens the system browser where there is no browser pane', { options: OPTIONS }, async ($, on) => {
    const { mcp, opened } = beneath(on, {})
    const ui = await $.ui.mount({ plugin: 'plan-crutches', surface: 'terminal', ...PANE })
    await ui.press({ key: 'open-web' })
    await ui.unmount()
    expect(mcp.map(call => call.split(' ')[0])).toEqual(['Claude_Browser.navigate'])
    expect(opened).toEqual([PAGE])
  })

  test('the system option never asks the browser pane', { options: { ...OPTIONS, openIn: 'system' } }, async ($, on) => {
    const { mcp, opened } = beneath(on, { navigate: text(`navigated to ${PAGE}`), showPane: SHOWN })
    const ui = await $.ui.mount({ plugin: 'plan-crutches', surface: 'desktop', ...PANE })
    await ui.press({ key: 'open-web' })
    await ui.unmount()
    expect(mcp).toEqual([])
    expect(opened).toEqual([PAGE])
  })
})
