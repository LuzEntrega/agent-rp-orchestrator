import { NextRequest, NextResponse } from 'next/server'
import { listBackups, readBackup, writeBackup } from '@/lib/game/backup'

/** Список копий или скачивание конкретной: ?file=<имя>&ext=md|json */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const url = new URL(req.url)
  const file = url.searchParams.get('file')

  if (file) {
    const ext = url.searchParams.get('ext') === 'json' ? 'json' : 'md'
    try {
      const { content } = readBackup(id, file, ext)
      return new Response(content, {
        headers: {
          'Content-Type':
            ext === 'json'
              ? 'application/json; charset=utf-8'
              : 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="${file}.${ext}"`,
        },
      })
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : 'Копия не найдена' },
        { status: 404 }
      )
    }
  }

  return NextResponse.json({ backups: listBackups(id) })
}

/** Ручная копия «прямо сейчас». */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { file } = await writeBackup(id, 'manual')
    return NextResponse.json({ ok: true, file, backups: listBackups(id) })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Не удалось создать копию' },
      { status: 400 }
    )
  }
}
