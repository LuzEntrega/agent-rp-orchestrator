import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { runTurn } from '@/lib/game/orchestrator'
import type { TurnEvent } from '@/lib/game/orchestrator'
import { writeBackup } from '@/lib/game/backup'

export const maxDuration = 300

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { message?: string; sessionId?: string }
  const message = (body.message ?? '').trim()
  if (!message) {
    return new Response(JSON.stringify({ error: 'Пустое сообщение' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  let session = body.sessionId
    ? await db.gameSession.findUnique({ where: { id: body.sessionId } })
    : await db.gameSession.findFirst({ orderBy: { updatedAt: 'desc' } })
  if (!session) {
    session = await db.gameSession.create({ data: { title: 'Агентурная РП — сессия 1' } })
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: TurnEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      }
      try {
        for await (const event of runTurn(session, message)) {
          send(event)
        }
      } catch (err) {
        send({
          type: 'error',
          message: err instanceof Error ? err.message : 'Неизвестная ошибка',
        })
      } finally {
        await db.gameSession
          .update({ where: { id: session.id }, data: { updatedAt: new Date() } })
          .catch(() => undefined)
        // Автоматическая резервная копия после каждого хода — независимо от результата.
        await writeBackup(session.id, 'auto').catch(() => undefined)
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
