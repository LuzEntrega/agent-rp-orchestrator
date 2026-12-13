import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

/** Получить активную сессию (создать, если нет) вместе с сообщениями. */
export async function GET() {
  let session = await db.gameSession.findFirst({
    orderBy: { updatedAt: 'desc' },
  })
  if (!session) {
    session = await db.gameSession.create({
      data: { title: 'Агентурная РП — сессия 1' },
    })
  }
  const messages = await db.message.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json({ session, messages })
}

/** Сброс: деактивировать старые сессии, создать новую. */
export async function POST() {
  const count = await db.gameSession.count()
  const session = await db.gameSession.create({
    data: { title: `Агентурная РП — сессия ${count + 1}` },
  })
  return NextResponse.json({ session, messages: [] })
}
