'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  Archive,
  Download,
  RotateCcw,
  Plus,
  FileText,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

interface BackupInfo {
  file: string
  kind: 'auto' | 'manual'
  createdAt: string
  sizeKb: number
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ru-RU', { timeZone: 'Asia/Yekaterinburg' })
  } catch {
    return iso
  }
}

export function BackupsSheet({
  sessionId,
  onRestored,
  disabled,
}: {
  sessionId: string
  onRestored?: () => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<BackupInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [restoring, setRestoring] = useState<string | null>(null)
  const { toast } = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/sessions/${sessionId}/backups`)
      const json = (await res.json()) as { backups: BackupInfo[] }
      setItems(json.backups ?? [])
    } catch {
      toast({ title: 'Не удалось получить список копий', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [sessionId, toast])

  useEffect(() => {
    if (open) void load()
  }, [open, load])

  async function createBackup() {
    setCreating(true)
    try {
      const res = await fetch(`/api/sessions/${sessionId}/backups`, { method: 'POST' })
      const json = (await res.json()) as { ok?: boolean; backups?: BackupInfo[]; error?: string }
      if (!json.ok) throw new Error(json.error ?? 'Ошибка')
      setItems(json.backups ?? [])
      toast({ title: 'Копия создана', description: 'Файлы .md и .json записаны в backups/' })
    } catch (e) {
      toast({
        title: 'Ошибка',
        description: e instanceof Error ? e.message : '—',
        variant: 'destructive',
      })
    } finally {
      setCreating(false)
    }
  }

  async function restore(file: string) {
    setRestoring(file)
    try {
      const res = await fetch(`/api/sessions/${sessionId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file }),
      })
      const json = (await res.json()) as { ok?: boolean; restored?: number; error?: string }
      if (!json.ok) throw new Error(json.error ?? 'Ошибка')
      toast({
        title: 'Сессия восстановлена',
        description: `Загружено сообщений: ${json.restored}`,
      })
      onRestored?.()
    } catch (e) {
      toast({
        title: 'Ошибка восстановления',
        description: e instanceof Error ? e.message : '—',
        variant: 'destructive',
      })
    } finally {
      setRestoring(null)
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Резервные копии"
          title="Резервные копии сессии"
          disabled={disabled}
        >
          <Archive className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Резервные копии</SheetTitle>
          <SheetDescription>
            Автоматическая копия создаётся после каждого хода. Последние 20 копий хранятся в
            папке backups/ рядом с программой.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-4 pb-6">
          <Button onClick={createBackup} disabled={creating} className="w-full">
            {creating ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Plus className="h-4 w-4 mr-2" />
            )}
            Сделать копию сейчас
          </Button>

          {loading && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Загрузка…
            </div>
          )}

          {!loading && items.length === 0 && (
            <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground space-y-1.5">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Пока пусто
              </div>
              Копии появятся сами после первого хода. Прогресс игры не теряется: сообщения
              сохраняются в базу данных сразу.
            </div>
          )}

          <div className="space-y-2">
            {items.map(item => (
              <div
                key={item.file}
                className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{fmtDate(item.createdAt)}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.kind === 'auto' ? 'Авто · после хода' : 'Ручная копия'} · {item.sizeKb} КБ
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Скачать копию ${fmtDate(item.createdAt)}`}
                    title="Скачать .md файл копии"
                    asChild
                  >
                    <a href={`/api/sessions/${sessionId}/backups?file=${item.file}`} download>
                      <Download className="h-4 w-4" />
                    </a>
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Восстановить из копии ${fmtDate(item.createdAt)}`}
                        title="Восстановить сессию из этой копии"
                        disabled={disabled || restoring !== null}
                      >
                        {restoring === item.file ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Восстановить сессию из копии?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Текущие сообщения сессии будут заменены сообщениями из копии от{' '}
                          {fmtDate(item.createdAt)}. Это действие нельзя отменить.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={() => void restore(item.file)}>
                          Восстановить
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t">
            <Button variant="outline" className="w-full" asChild>
              <a href="/PLAN.md" download>
                <FileText className="h-4 w-4 mr-2" />
                Скачать план проекта (.md)
              </a>
            </Button>
            <p className="text-xs text-muted-foreground mt-2 px-1">
              План-паспорт проекта: архитектура, статус, что осталось — файл PLAN.md.
            </p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
