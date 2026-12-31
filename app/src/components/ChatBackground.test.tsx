// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RecentChats, type OpenedChat } from '../components/RecentChats'
import { visibleChatContent, visibleChatTitle } from '../lib/chatBackground'

vi.mock('../lib/supabase', () => ({ supabase: {}, SUPABASE_URL: 'https://example.test', SUPABASE_ANON: 'test' }))

const background = [
  '[Background for this answer only. Follow it.]',
  'Answer only about yoga poses and what the pose colors mean.',
  'What this person sees on the Poses screen right now (pose name -> status):',
  'Meets reference: Mountain',
  '[End of background. The question follows.]',
].join('\n')
const wrapped = background + '\n\nWhat is Mountain?'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
let host: HTMLDivElement | undefined
afterEach(() => {
  if (root) act(() => root!.unmount())
  host?.remove()
  root = undefined
  vi.unstubAllGlobals()
})

describe('hidden +Yoga chat background', () => {
  it('keeps the question and leaves ordinary messages unchanged', () => {
    expect(visibleChatContent(wrapped)).toBe('What is Mountain?')
    expect(visibleChatContent('Hello\nthere')).toBe('Hello\nthere')
    const quoted = 'What does this mean? ' + wrapped
    expect(visibleChatContent(quoted)).toBe(quoted)
    expect(visibleChatTitle(wrapped.slice(0, 60))).toBe('')
    expect(visibleChatTitle('My chat')).toBe('My chat')
    expect(visibleChatTitle(null)).toBe('')
  })

  it('never returns background when there is no question or no end marker', () => {
    const start = '[Background for this answer only. Follow it.]'
    expect(visibleChatContent(background)).toBe('')
    expect(visibleChatContent(background + '\n\n')).toBe('')
    expect(visibleChatContent(background + ' \n\t ')).toBe('')
    expect(visibleChatContent(background.slice(0, 80))).toBe('')
    expect(visibleChatContent(start)).toBe('')
    expect(visibleChatContent(start + ' truncated background')).toBe('')
    expect(visibleChatContent(background + 'What is Mountain?')).toBe('What is Mountain?')
    expect(visibleChatContent(background + '\n\nWhat is Mountain?')).toBe('What is Mountain?')
    expect(visibleChatContent('  An ordinary message\n')).toBe('  An ordinary message\n')
    expect(visibleChatContent('')).toBe('')
  })

  it('hides old background in recent chat titles and opened messages', async () => {
    const opened: OpenedChat[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      const data = body.action === 'list'
        ? { conversations: [
            { id: 'a', title: wrapped.slice(0, 60), updated_at: '2026-12-28T12:00:00Z' },
            { id: 'b', title: 'Normal chat', updated_at: '2026-12-28T12:00:00Z' },
          ] }
        : { messages: [
            { role: 'user', content: wrapped },
            { role: 'assistant', content: 'An answer.' },
            { role: 'user', content: background },
            { role: 'assistant', content: 'Answer without a question.' },
            { role: 'user', content: background.slice(0, 80) },
            { role: 'assistant', content: 'Answer to truncated background.' },
            { role: 'user', content: '' },
            { role: 'assistant', content: 'Answer to saved empty message.' },
            { role: 'user', content: 'Another question' },
          ] }
      return new Response(JSON.stringify(data), { status: 200 })
    }))
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root!.render(createElement(RecentChats, { accessToken: 'test', onOpen: (c: OpenedChat) => { opened.push(c) } }))
    })
    await act(async () => {
      (host!.querySelector('[data-testid="recent-chats-button"]') as HTMLButtonElement).click()
    })
    expect(host.textContent).not.toContain('Background for this answer only')
    expect(host.textContent).toContain('Normal chat')
    const buttons = host.querySelectorAll('[data-testid="recent-chats-list"] button')
    expect(buttons.length).toBe(2)
    await act(async () => { (buttons[0] as HTMLButtonElement).click() })
    expect(opened).toHaveLength(1)
    expect(opened[0].messages.map(m => m.content)).toEqual([
      'What is Mountain?', 'An answer.', 'Answer without a question.',
      'Answer to truncated background.', 'Answer to saved empty message.', 'Another question',
    ])
  })
})
