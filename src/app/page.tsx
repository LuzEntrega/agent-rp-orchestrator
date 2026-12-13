'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SettingsSheet } from '@/components/game/settings-sheet'
import { SessionsSheet } from '@/components/game/sessions-sheet'
import { BackupsSheet } from '@/components/game/backups-sheet'
import { PostBlocks } from '@/components/game/post-blocks'
import { useToast } from '@/hooks/use-toast'
import {
  Globe,
  Users,
  Send,
  HelpCircle,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  Download,
} from 'lucide-react'

type Sender = 'user' | 'world' | 'agents' | 'system'

interface ChatMessage {
  id: string
  sender: Sender
  content: string
}

interface TurnEvent {
  type: 'stage' | 'message' | 'error' | 'done'
  stage?: 'world' | 'agents'
  status?: 'start' | 'done'
  sender?: string
  id?: string
  content?: string
  message?: string
  worldProvider?: string
}

const COMMANDS: { cmd: string; desc: string; insert: string }[] = [
  { cmd: 'СТАРТ', desc: 'Начать сцену из точки входа', insert: 'СТАРТ' },
  { cmd: '/гм', desc: 'Полный ГМ: мир ведёт всё', insert: '/гм ' },
  { cmd: '/участник_1', desc: 'Соло-агент Участник_1', insert: '/участник_1 ' },
  { cmd: '/участник_2', desc: 'Соло-агент Участник_2', insert: '/участник_2 ' },
  { cmd: '/сцена:участник_1,гм', desc: 'Мульти-сцена: агент + мир', insert: '/сцена:участник_1,гм ' },
  { cmd: '/сходка', desc: 'Вектора всех участников, затем сцена', insert: '/сходка ' },
  { cmd: '/нпц', desc: 'Временный персонаж: имя, роль, тон', insert: '/нпц ' },
  { cmd: '/оос', desc: 'Вопрос вне игры (факты, правила, статус)', insert: '/оос ' },
  { cmd: '/фон', desc: 'Фон мира: атмосфера, детали', insert: '/фон ' },
  { cmd: '/миграция', desc: 'Админ-режим: выгрузка YAML-блоков', insert: '/миграция' },
  { cmd: '/событие', desc: 'Вброс события мира', insert: '/событие ' },
]

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [generating, setGenerating] = useState(false)
  const [stage, setStage] = useState<'world' | 'agents' | null>(null)
  const [worldProvider, setWorldProvider] = useState<'deepseek' | 'glm'>('glm')
  const [loaded, setLoaded] = useState(false)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [sessionTitle, setSessionTitle] = useState('')
  const [sessionsOpen, setSessionsOpen] = useState(false)
  const [sessionsKey, setSessionsKey] = useState(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const { toast } = useToast()

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, stage])

  const loadSession = useCallback(async (id: string) => {
    const res = await fetch(`/api/sessions/${id}`)
    if (!res.ok) throw new Error('Сессия недоступна')
    const json = (await res.json()) as {
      session: { id: string; title: string }
      messages: ChatMessage[]
    }
    setActiveSessionId(json.session.id)
    setSessionTitle(json.session.title)
    setMessages(json.messages.map(m => ({ id: m.id, sender: m.sender, content: m.content })))
  }, [])

  const createSession = useCallback(
    async (title?: string) => {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      const json = (await res.json()) as { session: { id: string; title: string } }
      setActiveSessionId(json.session.id)
      setSessionTitle(json.session.title)
      setMessages([])
      setSessionsKey(k => k + 1)
      toast({ title: 'Сессия создана', description: json.session.title })
    },
    [toast]
  )

  const deleteSession = useCallback(
    async (id: string) => {
      await fetch(`/api/sessions/${id}`, { method: 'DELETE' })
      setSessionsKey(k => k + 1)
      if (id === activeSessionId) {
        const res = await fetch('/api/sessions')
        const json = (await res.json()) as {
          sessions: { id: string; updatedAt: string }[]
        }
        if (json.sessions.length > 0) {
          await loadSession(json.sessions[0].id)
        } else {
          await createSession()
        }
      }
      toast({ title: 'Сессия удалена' })
    },
    [activeSessionId, loadSession, createSession, toast]
  )

  useEffect(() => {
    void (async () => {
      try {
        const [sessionsRes, settingsRes] = await Promise.all([
          fetch('/api/sessions'),
          fetch('/api/settings?lite=1'),
        ])
        const sessionsJson = (await sessionsRes.json()) as {
          sessions: { id: string }[]
        }
        const settingsJson = (await settingsRes.json()) as { worldProvider: 'deepseek' | 'glm' }
        setWorldProvider(settingsJson.worldProvider)
        if (sessionsJson.sessions.length > 0) {
          await loadSession(sessionsJson.sessions[0].id)
        } else {
          await createSession()
        }
      } catch {
        toast({ title: 'Не удалось загрузить сессии', variant: 'destructive' })
      } finally {
        setLoaded(true)
      }
    })()
  }, [])

  const send = useCallback(
    async (override?: string) => {
      const content = (override ?? input).trim()
      if (!content || generating) return
      if (override === undefined) setInput('')
      setMessages(prev => [...prev, { id: `local-${Date.now()}`, sender: 'user', content }])
      setGenerating(true)
      setStage('world')
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: content, sessionId: activeSessionId }),
        })
        if (!res.ok || !res.body) throw new Error('Сервер недоступен')

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split('\n\n')
          buffer = parts.pop() ?? ''
          for (const part of parts) {
            const line = part.trim()
            if (!line.startsWith('data:')) continue
            let event: TurnEvent
            try {
              event = JSON.parse(line.slice(5).trim()) as TurnEvent
            } catch {
              continue
            }
            if (event.type === 'stage' && event.status === 'start') {
              setStage(event.stage ?? 'world')
            } else if (event.type === 'message' && event.content) {
              setMessages(prev => [
                ...prev,
                {
                  id: event.id ?? `srv-${Date.now()}`,
                  sender: (event.sender as Sender) ?? 'system',
                  content: event.content!,
                },
              ])
            } else if (event.type === 'error') {
              toast({ title: 'Ошибка модели', description: event.message, variant: 'destructive' })
              setMessages(prev => [
                ...prev,
                { id: `err-${Date.now()}`, sender: 'system', content: `Ошибка: ${event.message}` },
              ])
            }
          }
        }
      } catch (e) {
        toast({
          title: 'Ошибка соединения',
          description: e instanceof Error ? e.message : '—',
          variant: 'destructive',
        })
        setMessages(prev => [
          ...prev,
          { id: `err-${Date.now()}`, sender: 'system', content: 'Ход не завершён из-за ошибки соединения.' },
        ])
      } finally {
        setGenerating(false)
        setStage(null)
        setSessionsKey(k => k + 1)
      }
    },
    [generating, input, toast, activeSessionId]
  )

  const worldLabel = worldProvider === 'deepseek' ? 'МИР · DeepSeek' : 'МИР · GLM'

  return (
    <div className="h-dvh flex flex-col bg-background overflow-hidden">
      <header className="border-b bg-card/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold truncate">
              Агентурная РП — двойной ГМ
            </h1>
            <p className="text-xs text-muted-foreground truncate max-w-[280px] sm:max-w-none">
              {sessionTitle ? `${sessionTitle} · ` : ''}
              мир ведёт {worldProvider === 'deepseek' ? 'DeepSeek' : 'GLM'}, агенты — GLM
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5">
              <Badge variant="outline" className="border-amber-500/60 text-amber-700 gap-1">
                <Globe className="h-3 w-3" /> Мир
              </Badge>
              <Badge variant="outline" className="border-emerald-500/60 text-emerald-700 gap-1">
                <Users className="h-3 w-3" /> Агенты
              </Badge>
            </div>
            {activeSessionId && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Экспорт сессии"
                title="Скачать сессию текстом"
                onClick={() => {
                  window.location.href = `/api/sessions/${activeSessionId}/export`
                }}
              >
                <Download className="h-4 w-4" />
              </Button>
            )}
            <SessionsSheet
              open={sessionsOpen}
              onOpenChange={setSessionsOpen}
              activeId={activeSessionId}
              refreshKey={sessionsKey}
              onSwitch={id => void loadSession(id)}
              onCreate={title => void createSession(title)}
              onDelete={id => void deleteSession(id)}
              onRename={(_id, title) => setSessionTitle(title)}
            />
            {activeSessionId && (
              <BackupsSheet
                sessionId={activeSessionId}
                onRestored={() => void loadSession(activeSessionId)}
                disabled={generating}
              />
            )}
            <SettingsSheet onSaved={d => setWorldProvider(d.worldProvider)} />
          </div>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto chat-scroll" aria-label="Игровой чат">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
          {loaded && messages.length === 0 && (
            <div className="rounded-xl border bg-card p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <h2 className="font-semibold">Файлы игры загружены</h2>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Мир (State.yaml) и агенты (Agents_v4.yaml) уже в контексте моделей. Мир ведёт{' '}
                <span className="text-amber-700 font-medium">
                  {worldProvider === 'deepseek' ? 'DeepSeek' : 'GLM'}
                </span>
                , персонажей озвучивает <span className="text-emerald-700 font-medium">GLM</span> —
                каждый по своей карточке: голос, знания, запреты.
              </p>
              <div className="flex flex-wrap gap-2">
                {['СТАРТ', '/гм', '/участник_1', '/сцена:участник_1,гм', '/оос'].map(c => (
                  <button
                    key={c}
                    onClick={() => send(c)}
                    disabled={generating}
                    className="text-xs rounded-md border px-2.5 py-1.5 hover:bg-accent transition-colors min-h-[36px]"
                  >
                    <span className="font-mono">{c}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                По контракту старта модели не открывают сцену до команды СТАРТ. Нажмите «СТАРТ»,
                чтобы получить точку входа, заданную в YAML-файле мира (раздел «Время и сцена»).
              </p>
            </div>
          )}

          {messages.map(m => {
            if (m.sender === 'user') {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary text-primary-foreground px-4 py-2.5 whitespace-pre-wrap text-[15px] leading-relaxed">
                    {m.content}
                  </div>
                </div>
              )
            }
            if (m.sender === 'system') {
              return (
                <div key={m.id} className="flex justify-center">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted rounded-full px-3 py-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {m.content}
                  </div>
                </div>
              )
            }
            const isWorld = m.sender === 'world'
            return (
              <div key={m.id} className="flex justify-start">
                <div
                  className={`max-w-[92%] rounded-2xl rounded-bl-sm border bg-card px-4 py-3 ${
                    isWorld
                      ? 'border-amber-500/40 border-l-4 border-l-amber-500'
                      : 'border-emerald-500/40 border-l-4 border-l-emerald-500'
                  }`}
                >
                  <div
                    className={`text-[11px] font-semibold uppercase tracking-wide mb-1.5 flex items-center gap-1.5 ${
                      isWorld ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {isWorld ? <Globe className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
                    {isWorld ? worldLabel : 'АГЕНТЫ · GLM'}
                  </div>
                  <PostBlocks content={m.content} />
                </div>
              </div>
            )
          })}

          {generating && (
            <div className="flex justify-start">
              <div className="rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {stage === 'agents'
                  ? 'Агенты (GLM) озвучивают персонажей…'
                  : worldProvider === 'deepseek'
                    ? 'Мир (DeepSeek) обдумывает пост…'
                    : 'Мир (GLM) обдумывает пост…'}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="border-t bg-card/95 backdrop-blur mt-auto pb-[max(0px,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto px-4 py-3 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground">
                  <HelpCircle className="h-3.5 w-3.5 mr-1" /> Команды
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 max-h-96 overflow-y-auto">
                <div className="space-y-2">
                  {COMMANDS.map(c => (
                    <button
                      key={c.cmd}
                      onClick={() => setInput(prev => prev + c.insert)}
                      className="w-full text-left rounded-md border px-3 py-2 hover:bg-accent transition-colors"
                    >
                      <div className="font-mono text-xs font-semibold">{c.cmd}</div>
                      <div className="text-xs text-muted-foreground">{c.desc}</div>
                    </button>
                  ))}
                  <p className="text-xs text-muted-foreground px-1">
                    Клик — вставить в поле ввода. Обычный текст считается действием Игрока.
                  </p>
                </div>
              </PopoverContent>
            </Popover>
            <span className="text-xs text-muted-foreground hidden sm:inline">
              Enter — отправить · Shift+Enter — перенос строки
            </span>
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              placeholder="Действие или реплика Игрока. Например: «Киваю Участник_2: доклады жду через час» или команда /участник_1"
              className="min-h-[52px] max-h-40 resize-none"
              disabled={generating}
              aria-label="Сообщение"
            />
            <Button
              onClick={() => void send()}
              disabled={generating || !input.trim()}
              size="icon"
              className="h-[52px] w-[52px] shrink-0"
              aria-label="Отправить"
            >
              {generating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            </Button>
          </div>
        </div>
      </footer>
    </div>
  )
}
