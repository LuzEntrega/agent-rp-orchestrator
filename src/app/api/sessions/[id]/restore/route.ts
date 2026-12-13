import { NextRequest, NextResponse } from 'next/server'
import { restoreBackup } from '@/lib/game/backup'

/** Восстановление сессии из копии: текущие сообщения заменяются копией. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = (await req.json().catch(() => ({}))) as { file?: string }
  if (!body.file) {
    return NextResponse.json({ error: 'Не указана копия' }, { status: 400 })
  }
  try {
    const restored = await restoreBackup(id, body.file)
    return NextResponse.json({ ok: true, restored })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Не удалось восстановить' },
      { status: 400 }
    )
  }
}
