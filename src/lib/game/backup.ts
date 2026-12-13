import { db } from '@/lib/db'
import fs from 'fs'
import path from 'path'

/**
 * Резервные копии сессий: markdown для чтения + JSON для восстановления.
 * Папка backups/<sessionId>/ рядом с проектом (на локальном ПК — там же).
 */

const BACKUP_ROOT = path.join(process.cwd(), 'backups')
const KEEP_PER_SESSION = 20

const SENDER_LABELS: Record<string, string> = {
  user: '[ИГРОК]',
  world: '[ГМ — МИР]',
  agents: '[АГЕНТЫ]',
  system: '[СИСТЕМА]',
}

function assertName(file: string) {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(file)) {
    throw new Error('Некорректное имя файла копии')
  }
}

function stamp(): string {
  return new Date().toISOString().replace(/T/, '-').replace(/[:.]/g, '-').slice(0, 19)
}

function sessionDir(sessionId: string): string {
  return path.join(BACKUP_ROOT, sessionId)
}

/** Удаляет старые копии сверх лимита. */
function prune(sessionId: string) {
  const dir = sessionDir(sessionId)
  const mds = fs
    .readdirSync(dir)
    .filter(n => n.endsWith('.md'))
    .sort()
    .reverse()
  for (const n of mds.slice(KEEP_PER_SESSION)) {
    fs.rmSync(path.join(dir, n), { force: true })
    fs.rmSync(path.join(dir, `${n.slice(0, -3)}.json`), { force: true })
  }
}

/** Пишет копию сессии (md + json). Возвращает имя файла без расширения. */
export async function writeBackup(
  sessionId: string,
  kind: 'auto' | 'manual' = 'auto'
): Promise<{ file: string }> {
  const session = await db.gameSession.findUnique({ where: { id: sessionId } })
  if (!session) throw new Error('Сессия не найдена')
  const messages = await db.message.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'asc' },
  })

  const dir = sessionDir(sessionId)
  fs.mkdirSync(dir, { recursive: true })
  const base = `${stamp()}-${kind}`

  const json = JSON.stringify(
    {
      session: { id: session.id, title: session.title },
      savedAt: new Date().toISOString(),
      kind,
      messages: messages.map(m => ({
        sender: m.sender,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      })),
    },
    null,
    2
  )
  fs.writeFileSync(path.join(dir, `${base}.json`), json, 'utf8')

  const header = [
    `# Резервная копия сессии — «${session.title}»`,
    '',
    `- Сохранено: ${new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Yekaterinburg' })}`,
    `- Тип копии: ${kind === 'auto' ? 'автоматическая (после хода)' : 'ручная'}`,
    `- Сообщений: ${messages.length}`,
    '',
    '---',
    '',
  ].join('\n')
  const body = messages
    .map(
      m =>
        `${SENDER_LABELS[m.sender] ?? '[?]'} · ${m.createdAt.toLocaleString('ru-RU', { timeZone: 'Asia/Yekaterinburg' })}\n\n${m.content}`
    )
    .join('\n\n---\n\n')
  fs.writeFileSync(path.join(dir, `${base}.md`), header + body, 'utf8')

  prune(sessionId)
  return { file: base }
}

export interface BackupInfo {
  file: string
  kind: 'auto' | 'manual'
  createdAt: string
  sizeKb: number
}

/** Список копий сессии, новые сверху. */
export function listBackups(sessionId: string): BackupInfo[] {
  const dir = sessionDir(sessionId)
  if (!fs.existsSync(dir)) return []
  const names = fs
    .readdirSync(dir)
    .filter(n => n.endsWith('.md'))
    .sort()
    .reverse()
  return names.map(n => {
    const base = n.slice(0, -3)
    const st = fs.statSync(path.join(dir, n))
    return {
      file: base,
      kind: base.endsWith('-manual') ? 'manual' : 'auto',
      createdAt: st.mtime.toISOString(),
      sizeKb: Math.round((st.size / 1024) * 10) / 10,
    }
  })
}

/** Читает копию для скачивания. ext: md | json. */
export function readBackup(
  sessionId: string,
  file: string,
  ext: 'md' | 'json'
): { content: string } {
  assertName(file)
  return { content: fs.readFileSync(path.join(sessionDir(sessionId), `${file}.${ext}`), 'utf8') }
}

/** Восстановление сессии из JSON-копии: текущие сообщения заменяются. */
export async function restoreBackup(sessionId: string, file: string): Promise<number> {
  assertName(file)
  const session = await db.gameSession.findUnique({ where: { id: sessionId } })
  if (!session) throw new Error('Сессия не найдена')

  const raw = fs.readFileSync(path.join(sessionDir(sessionId), `${file}.json`), 'utf8')
  const data = JSON.parse(raw) as {
    messages?: { sender?: unknown; role?: unknown; content?: unknown; createdAt?: unknown }[]
  }
  const msgs = (data.messages ?? []).filter(
    (m): m is { sender: string; role: string; content: string; createdAt?: string } =>
      typeof m.sender === 'string' &&
      typeof m.content === 'string' &&
      (m.content as string).length > 0
  )
  if (msgs.length === 0) throw new Error('В копии нет сообщений для восстановления')

  await db.$transaction([
    db.message.deleteMany({ where: { sessionId } }),
    ...msgs.map(m =>
      db.message.create({
        data: {
          sessionId,
          sender: m.sender,
          role: m.role || 'assistant',
          content: m.content,
          createdAt: m.createdAt ? new Date(m.createdAt) : new Date(),
        },
      })
    ),
  ])
  return msgs.length
}
