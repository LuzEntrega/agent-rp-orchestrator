import { NextRequest } from 'next/server'
import { db } from '@/lib/db'

const LABELS: Record<string, string> = {
  user: 'ИГРОК',
  world: 'ГМ — МИР',
  agents: 'АГЕНТЫ',
  system: 'СИСТЕМА',
}

/** Экспорт сессии в текстовый файл (для сохранения и переноса игры). */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await db.gameSession.findUnique({ where: { id } })
  if (!session) {
    return new Response(JSON.stringify({ error: 'Сессия не найдена' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const messages = await db.message.findMany({
    where: { sessionId: id },
    orderBy: { createdAt: 'asc' },
  })

  const fmtDate = (d: Date) =>
    d.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

  const lines = [
    'АГЕНТУРНАЯ РП — ДВОЙНОЙ ГМ',
    `Сессия: ${session.title}`,
    `Создана: ${fmtDate(session.createdAt)} · Обновлена: ${fmtDate(session.updatedAt)}`,
    `Сообщений: ${messages.length}`,
    `Мир: ${'DeepSeek/GLM'} · Агенты: GLM`,
    ''.padEnd(60, '='),
    '',
  ]

  for (const m of messages) {
    lines.push(`[${LABELS[m.sender] ?? m.sender}] · ${fmtDate(m.createdAt)}`)
    lines.push(m.content)
    lines.push(''.padEnd(60, '-'))
    lines.push('')
  }

  const text = lines.join('\n')
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="game-export.txt"; filename*=UTF-8''${encodeURIComponent(
        `game-${session.title}.txt`
      )}`,
    },
  })
}
