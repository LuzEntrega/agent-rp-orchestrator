'use client'

import { useEffect, useState } from 'react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { FolderOpen, Plus, Trash2, Loader2, Pencil, Check } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

export interface SessionInfo {
  id: string
  title: string
  updatedAt: string
  messageCount: number
}

interface SessionsSheetProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  activeId: string | null
  onSwitch: (id: string) => void
  onCreate: (title?: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => void
  refreshKey: number
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return iso
  }
}

export function SessionsSheet({
  open,
  onOpenChange,
  activeId,
  onSwitch,
  onCreate,
  onDelete,
  onRename,
  refreshKey,
}: SessionsSheetProps) {
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const { toast } = useToast()

  useEffect(() => {
    if (!open) return
    void (async () => {
      setLoading(true)
      try {
        const res = await fetch('/api/sessions')
        const json = (await res.json()) as { sessions: SessionInfo[] }
        setSessions(json.sessions)
      } finally {
        setLoading(false)
      }
    })()
  }, [open, refreshKey])

  async function saveTitle() {
    if (!editId || !editTitle.trim()) return
    try {
      const res = await fetch(`/api/sessions/${editId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editTitle.trim() }),
      })
      if (!res.ok) throw new Error()
      setSessions(prev => prev.map(s => (s.id === editId ? { ...s, title: editTitle.trim() } : s)))
      onRename(editId, editTitle.trim())
      setEditId(null)
      toast({ title: 'Название обновлено' })
    } catch {
      toast({ title: 'Не удалось переименовать', variant: 'destructive' })
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Сессии">
          <FolderOpen className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Сессии игры</SheetTitle>
          <SheetDescription>
            Каждая сессия — отдельная игра со своей историей. Контекст моделей собирается заново из
            файлов и последних ходов, поэтому лимитов чата здесь нет.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-3 pb-6">
          <Button
            className="w-full"
            disabled={creating}
            onClick={() => {
              setCreating(true)
              onCreate()
              setTimeout(() => setCreating(false), 800)
            }}
          >
            {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
            Новая сессия
          </Button>

          {loading && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Загрузка…
            </div>
          )}

          {!loading && sessions.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">Сессий пока нет.</p>
          )}

          <div className="space-y-2">
            {sessions.map(s => (
              <div
                key={s.id}
                className={`rounded-lg border p-3 transition-colors ${
                  s.id === activeId ? 'border-amber-500/60 bg-amber-500/5' : 'hover:bg-accent'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  {editId === s.id ? (
                    <div className="flex-1 flex items-center gap-1.5">
                      <Input
                        value={editTitle}
                        onChange={e => setEditTitle(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') void saveTitle()
                        }}
                        className="h-8 text-sm"
                        autoFocus
                      />
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => void saveTitle()} aria-label="Сохранить название">
                        <Check className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <button
                      className="flex-1 text-left min-w-0"
                      onClick={() => {
                        onSwitch(s.id)
                        onOpenChange(false)
                      }}
                    >
                      <div className="text-sm font-medium truncate">{s.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.messageCount} сообщ. · {fmtDate(s.updatedAt)}
                      </div>
                    </button>
                  )}
                  {editId !== s.id && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="Переименовать"
                        onClick={() => {
                          setEditId(s.id)
                          setEditTitle(s.title)
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        aria-label="Удалить"
                        onClick={() => setDeleteId(s.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <AlertDialog open={deleteId !== null} onOpenChange={v => !v && setDeleteId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Удалить сессию?</AlertDialogTitle>
              <AlertDialogDescription>
                Сессия и вся её история будут удалены безвозвратно. Перед удалением можно сохранить
                её кнопкой экспорта в шапке.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Отмена</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (deleteId) onDelete(deleteId)
                  setDeleteId(null)
                }}
              >
                Удалить
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  )
}
