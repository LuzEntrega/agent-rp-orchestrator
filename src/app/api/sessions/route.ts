import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

/** Список всех сессий (для менеджера сессий). */
export async function GET() {
  const sessions = await db.gameSession.findMany({
    orderBy: { updatedAt: 'desc' },
    include: { _count: { select: { messages: true } } },
  })
  return NextResponse.json({
    sessions: sessions.map(s => ({
      id: s.id,
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      messageCount: s._count.messages,
    })),
  })
}

/** Создать новую сессию. */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { title?: string }
  const count = await db.gameSession.count()
  const session = await db.gameSession.create({
    data: { title: body.title?.trim() || `Агентурная РП — сессия ${count + 1}` },
  })
  return NextResponse.json({ session, messages: [] })
}
