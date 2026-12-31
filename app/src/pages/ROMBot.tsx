import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { RecentChats } from '../components/RecentChats'
import { visibleChatContent } from '../lib/chatBackground'
import { Send, Loader2, Trash2 } from 'lucide-react'
import { cn } from '../lib/cn'
import { supabase } from '../lib/supabase'
import { track } from '../lib/track'
import { CHECKIN_LOAD_ERROR, isCheckinUnread, loadLatestCheckin, markCheckinRead, type Checkin } from '../lib/rombotCheckin'
import { RombotCheckinButton } from '../components/RombotCheckin'
import { useFitToViewport } from '../hooks/useFitToViewport'

// Working shell for Phase 1: simple chat UI backed by the ai-chat edge
// function and ai_conversations table. Sport-specific game-plan handoffs
// (BJJ's flow generator, competition planner, etc.) are intentionally NOT
// ported here - they live in the BJJ sport add-on app.
const AI_CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-chat`

interface Message { role: 'user' | 'assistant'; content: string }

function formatLines(text: string) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .split('\n').filter(Boolean)
}

function AssistantMessage({ text }: { text: string }) {
  const lines = formatLines(text)
  const blocks: { kind: 'p' | 'ul' | 'ol'; items: string[]; start?: number }[] = []
  for (const line of lines) {
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/)
    if (bullet) {
      const last = blocks[blocks.length - 1]
      if (last?.kind === 'ul') last.items.push(bullet[1])
      else blocks.push({ kind: 'ul', items: [bullet[1]] })
    } else if (numbered) {
      const last = blocks[blocks.length - 1]
      if (last?.kind === 'ol') last.items.push(numbered[2])
      else blocks.push({ kind: 'ol', items: [numbered[2]], start: Number(numbered[1]) })
    } else {
      blocks.push({ kind: 'p', items: [line] })
    }
  }
  return <>{blocks.map((b, j) => {
    if (b.kind === 'ul') return <ul key={j} className="list-disc pl-5 my-2 space-y-1">{b.items.map((item, k) => <li key={k} dangerouslySetInnerHTML={{ __html: item }} />)}</ul>
    if (b.kind === 'ol') return <ol key={j} start={b.start} className="list-decimal pl-5 my-2 space-y-1">{b.items.map((item, k) => <li key={k} dangerouslySetInnerHTML={{ __html: item }} />)}</ol>
    return <p key={j} dangerouslySetInnerHTML={{ __html: b.items[0] }} className={j > 0 ? 'mt-1' : ''} />
  })}</>
}

export function ROMBot() {
  const { user, session } = useAuth()
  const { profile, loading: profileLoading } = useProfile(user?.id)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [convId, setConvId] = useState<string | undefined>()
  const [error, setError] = useState('')
  const [failedMessage, setFailedMessage] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const chatRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useFitToViewport(chatRef, !profileLoading)
  // FG-06/FG-38: reopen the last chat after a reload, one account-wide history shared with BJJ and BB (no new screen copy). Reads the user's own rows (RLS: user_id = auth.uid()).
  const [restoreDone, setRestoreDone] = useState(false)
  const freshKey = user ? `romrx_rombot_fresh_${user.id}` : ''
  // P1-17: the day 3 check-in (server note + its button). An unread note opens first; opening it marks it read.
  const [checkin, setCheckin] = useState<Checkin | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    ;(async () => {
      try {
        const ck = await loadLatestCheckin(user.id)
        const c = ck.ok ? ck.checkin : null
        const ckUnread = isCheckinUnread(user.id, c)
        if (!cancelled) setCheckin(c)
        const { data: latest } = c && ckUnread
          ? { data: null }
          : await supabase
            .from('ai_conversations')
            .select('id, updated_at')
            .eq('user_id', user.id)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        const convo = c && ckUnread ? { id: c.conversationId, updated_at: '' } : latest
        const clearedAt = Number(localStorage.getItem(freshKey) || 0)
        if (convo && (convo.id === c?.conversationId && ckUnread || new Date(convo.updated_at).getTime() > clearedAt)) {
          const { data: rows, error: rowsErr } = await supabase
            .from('ai_messages')
            .select('role, content, created_at')
            .eq('conversation_id', convo.id)
            .order('created_at', { ascending: false })
            .limit(50)
          if (!cancelled && rowsErr && c && convo.id === c.conversationId) setError(CHECKIN_LOAD_ERROR)
          if (!cancelled && rows && rows.length > 0) {
            setConvId(convo.id)
            setMessages(rows.reverse()
              .filter(r => r.role === 'user' || r.role === 'assistant')
              .map(r => ({ role: r.role as 'user' | 'assistant', content: r.role === 'user' ? visibleChatContent(r.content as string) : r.content as string }))
              .filter(r => !(r.role === 'user' && r.content === '')))
            if (c && ckUnread && convo.id === c.conversationId) {
              markCheckinRead(user.id, c.conversationId)
              track('rombot_checkin_opened', { branch: c.branch })
            }
          }
        }
      } catch { /* fall back to a fresh chat */ }
      if (!cancelled) setRestoreDone(true)
    })()
    return () => { cancelled = true }
  }, [user, freshKey])

  useEffect(() => {
    if (messages.length === 0 && user && !profileLoading && restoreDone) {
      const name = (profile?.full_name ?? 'there').split(' ')[0]
      setMessages([{
        role: 'assistant',
        content: `Hey ${name} - I'm ROMBot, your mobility intelligence assistant.\n\nI can see your ROM scores and protocol. Ask me anything:\n- "What's driving my lowest score?"\n- "What should I prioritize this week?"\n\nNote: ROMBot provides educational information only and is not medical advice. Consult a healthcare professional before changing your training if you have pain or injury.`,
      }])
    }
  }, [user, profile, profileLoading, messages.length, restoreDone])

  // Scroll only the messages list (scrollIntoView would also move the page, which must not scroll on this tab).
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTo?.({ top: list.scrollHeight, behavior: 'smooth' })
  }, [messages])

  const send = async () => {
    if (!input.trim() || busy || !session) return
    const msg = input.trim()
    setInput('')
    setMessages(p => [...p, { role: 'user', content: msg }])
    await deliver(msg)
  }
  const deliver = async (msg: string) => {
    if (!session) return
    setError(''); setFailedMessage(null)
    setBusy(true)
    try {
      const res = await fetch(AI_CHAT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ message: msg, conversation_id: convId, sport: 'base' }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setConvId(data.conversation_id)
      setMessages(p => [...p, { role: 'assistant', content: data.reply }])
    } catch {
      setError('Your message could not be sent. Please try again.')
      setFailedMessage(msg)
    } finally {
      setBusy(false)
    }
  }

  // P1-17: the button sits under the check-in note, only while that chat is open.
  const noteIdx = checkin && convId === checkin.conversationId
    ? messages.findIndex(m => m.role === 'assistant' && m.content === checkin.content)
    : -1

  if (profileLoading) return <Spinner />

  return (
    <div ref={chatRef} className="rombot-chat flex flex-col">
      <PageHeader
        title="ROMBot"
        subtitle="Ask about your results and plan."
        action={
          <div className="flex gap-1">
            <RecentChats accessToken={session?.access_token} onOpen={c => { setConvId(c.id); setMessages(c.messages) }} />
            <button onClick={() => { setMessages([]); setConvId(undefined); if (freshKey) localStorage.setItem(freshKey, String(Date.now())) }}
              className="inline-flex h-11 w-11 items-center justify-center rounded-card hover:bg-red-50 text-slate-500 hover:text-red-700 transition-colors" title="Clear chat" aria-label="Clear chat">
              <Trash2 size={15} />
            </button>
          </div>
        }
      />

      {/* Disclaimer banner */}
      <div className="flex items-start gap-2 bg-surface border border-cobalt/10 rounded-card px-3 py-2 mb-2">
        <span className="text-xs text-slate-500 leading-relaxed">
          <span className="font-semibold text-cobalt-ink">Educational use only.</span> ROMBot is not medical advice - consult a healthcare professional for pain or injury.
        </span>
      </div>

      {/* Messages */}
      <div ref={listRef} data-testid="rombot-messages" role="log" aria-label="ROMBot messages" tabIndex={0} className="flex-1 overflow-y-auto overscroll-contain space-y-3 pb-6 min-h-0 rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt">
        {messages.map((m, i) => (
          <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn(
              'max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed',
              m.role === 'user'
                ? 'bg-cobalt text-white rounded-br-sm'
                : 'bg-white border border-cobalt/10 text-cobalt-ink rounded-bl-sm'
            )}>
              {m.role === 'assistant'
                ? <AssistantMessage text={m.content} />
                : formatLines(m.content).map((line, j) => (
                  <p key={j} dangerouslySetInnerHTML={{ __html: line }} className={j > 0 ? 'mt-1' : ''} />
                ))}
              {i === noteIdx && checkin && user && (
                <RombotCheckinButton checkin={checkin} onRead={() => markCheckinRead(user.id, checkin.conversationId)} />
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex justify-start">
            <div className="bg-white border border-cobalt/10 rounded-2xl rounded-bl-sm px-4 py-3">
              <div className="flex gap-1.5">
                {[0, 160, 320].map(d => (
                  <div key={d} className="w-2 h-2 bg-cobalt rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />
                ))}
              </div>
            </div>
          </div>
        )}
        {error && (
          <div className="text-sm text-center text-red-700 bg-red-50 rounded-xl px-3 py-2" role="alert">
            <p>{error}</p>
            {failedMessage && (
              <button type="button" disabled={busy} onClick={() => { void deliver(failedMessage) }}
                className="mt-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-3 font-semibold underline underline-offset-4">Retry</button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div data-testid="rombot-input" className="shrink-0 pt-3 pb-3 border-t border-cobalt/10 mt-2">
        <div className="flex gap-2">
          <textarea
            aria-label="Message ROMBot"
            value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
            placeholder="Ask about your plan or a move"
            rows={1} className="flex-1 px-4 py-2.5 rounded-card border border-cobalt/10 bg-surface text-base resize-none focus:outline-none focus:border-cobalt focus:bg-white transition-colors"
            style={{ minHeight: 44, maxHeight: 120 }}
          />
          <button type="button" onClick={send} aria-label="Send message" disabled={busy || !input.trim()} className="btn-primary min-h-[44px] min-w-[44px] px-4 flex items-center gap-1.5 shrink-0">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>
      </div>
    </div>
  )
}
