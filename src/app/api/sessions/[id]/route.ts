import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

/** Сообщения конкретной сессии. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await db.gameSession.findUnique({ where: { id } })
  if (!session) {
    return NextResponse.json({ error: 'Сессия не найдена' }, { status: 404 })
  }
  const messages = await db.message.findMany({
    where: { sessionId: id },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json({ session, messages })
}

/** Переименовать сессию. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = (await req.json()) as { title?: string }
  const title = body.title?.trim()
  if (!title) {
    return NextResponse.json({ error: 'Пустое название' }, { status: 400 })
  }
  const session = await db.gameSession.update({ where: { id }, data: { title } })
  return NextResponse.json({ session })
}

/** Удалить сессию вместе с сообщениями. */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  await db.gameSession.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
