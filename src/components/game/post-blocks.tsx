'use client'

import { Globe, Users, Bot, Info } from 'lucide-react'

export interface PostBlock {
  header: string
  text: string
}

/**
 * Разбивает пост на блоки по заголовкам вида [Имя] в начале строки.
 * Всё, что до первого заголовка, — блок без заголовка.
 */
export function splitPostBlocks(content: string): PostBlock[] {
  const lines = content.split('\n')
  const blocks: PostBlock[] = []
  let current: PostBlock | null = null
  for (const line of lines) {
    const trimmed = line.trimStart()
    const m = trimmed.match(/^\[([^\[\]]{1,80})]\s*(.*)$/)
    if (m && trimmed.startsWith('[')) {
      if (current) blocks.push(current)
      current = { header: m[1].trim(), text: m[2] ?? '' }
    } else {
      if (!current) current = { header: '', text: '' }
      current.text += (current.text ? '\n' : '') + line
    }
  }
  if (current) blocks.push(current)
  return blocks
}

const WORLD_HEADERS = ['ГМ', 'SCENE', 'ООС', 'АРХИВАРИУС', 'СИСТЕМА', 'СЦЕНА']

function isWorldHeader(header: string): boolean {
  const upper = header.toUpperCase()
  return WORLD_HEADERS.some(h => upper.startsWith(h))
}

function isServiceHeader(header: string): boolean {
  const upper = header.toUpperCase()
  return (
    upper.startsWith('СХОДКА') ||
    upper.startsWith('ТОЛПА') ||
    upper.startsWith('ФОН') ||
    upper.startsWith('СЕМЬЯ')
  )
}

function headerTone(header: string): 'world' | 'agents' | 'service' {
  if (!header) return 'world'
  if (isWorldHeader(header)) return 'world'
  if (isServiceHeader(header)) return 'service'
  return 'agents'
}

const TONE_CLASSES = {
  world: {
    bar: 'border-l-amber-500',
    text: 'text-amber-700 dark:text-amber-400',
    icon: Globe,
  },
  agents: {
    bar: 'border-l-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: Users,
  },
  service: {
    bar: 'border-l-stone-400',
    text: 'text-stone-600 dark:text-stone-300',
    icon: Bot,
  },
} as const

export function PostBlocks({ content }: { content: string }) {
  const blocks = splitPostBlocks(content)
  return (
    <div className="space-y-3">
      {blocks.map((b, i) => {
        const tone = headerTone(b.header)
        const cls = TONE_CLASSES[tone]
        const Icon = b.header ? cls.icon : Info
        if (!b.header && !b.text.trim()) return null
        return (
          <div key={i} className={`border-l-2 pl-3 ${cls.bar}`}>
            {b.header && (
              <div className={`text-[11px] font-bold uppercase tracking-wide mb-1 flex items-center gap-1.5 ${cls.text}`}>
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono">[{b.header}]</span>
              </div>
            )}
            <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{b.text.trim()}</div>
          </div>
        )
      })}
    </div>
  )
}
