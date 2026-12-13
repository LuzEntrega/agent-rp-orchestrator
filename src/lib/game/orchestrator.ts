import { db } from '@/lib/db'
import type { Message, GameSession } from '@prisma/client'
import { getSettings, type GameSettings, type WorldProvider } from './config'
import { buildWorldSystemPrompt, buildAgentsSystemPrompt } from './prompts'
import { callGlm, callOpenAiCompatible, type LlmResult } from './llm'

export type TurnMode = 'both' | 'world_only' | 'agents_only' | 'gathering'

export interface TurnEvent {
  type: 'stage' | 'message' | 'error' | 'done'
  stage?: 'world' | 'agents'
  status?: 'start' | 'done'
  sender?: string
  id?: string
  content?: string
  mode?: TurnMode
  worldProvider?: string
  message?: string
}

const SOLO_AGENT_RE =
  /^\/(участник_1|участник_2|участник_3|участник_4|участник_5|нпц_1|нпц_2|нпц_3|нпц_4|нпц_5|нпц_6|отец|нпц|структура)(?=[\s.,!?]|$)/i
const MULTI_RE = /^\/(сцена(?=:)|мульти)(?=[\s,]|$)/i
const GATHERING_RE = /^\/сходка(?=[\s.,!?]|$)/i
const WORLD_ONLY_RE =
  /^\/(гм|gm|оос|миграция|выгрузить|событие|эскалация|фон|толпа|сцена)(?=[\s.,!?]|$)/i
const START_RE = /(^|\s)(\/старт|СТАРТ)(?=[\s.,!?]|$)/i

export function parseCommand(input: string): {
  mode: TurnMode
  isStart: boolean
} {
  const isStart = START_RE.test(input)
  if (MULTI_RE.test(input)) return { mode: 'both', isStart: false }
  if (SOLO_AGENT_RE.test(input)) return { mode: 'agents_only', isStart: false }
  if (GATHERING_RE.test(input)) return { mode: 'gathering', isStart: false }
  if (WORLD_ONLY_RE.test(input)) return { mode: 'world_only', isStart: false }
  if (isStart) return { mode: 'both', isStart: true }
  return { mode: 'both', isStart: false }
}

const SENDER_LABELS: Record<string, string> = {
  user: '[ИГРОК]',
  world: '[ГМ — МИР]',
  agents: '[АГЕНТЫ]',
  system: '[СИСТЕМА]',
}

function buildTranscript(messages: Message[]): string {
  if (messages.length === 0) return '(сцена ещё не началась, это первый ход)'
  return messages
    .map(m => `${SENDER_LABELS[m.sender] ?? '[?]' }\n${m.content}`)
    .join('\n\n---\n\n')
}

interface Directive {
  clean: string
  agents: string[]
  instruction: string
}

function parseDirective(worldPost: string): Directive {
  let agents: string[] = []
  let instruction = ''
  const m = worldPost.match(/<agents_directive>([\s\S]*?)<\/agents_directive>/)
  if (m) {
    try {
      const parsed = JSON.parse(m[1].trim()) as {
        agents?: unknown
        instruction?: unknown
      }
      if (Array.isArray(parsed.agents)) {
        agents = parsed.agents.map(String).filter(Boolean)
      }
      if (typeof parsed.instruction === 'string') instruction = parsed.instruction
    } catch {
      // некорректный JSON — игнорируем, но блок всё равно вырезаем
    }
  }
  const clean = worldPost
    .replace(/<agents_directive>[\s\S]*?<\/agents_directive>/g, '')
    .trim()
  return { clean, agents, instruction }
}

export async function callWorldModel(
  settings: GameSettings,
  system: string,
  userContent: string
): Promise<LlmResult> {
  const provider: WorldProvider = settings.worldProvider
  if (provider === 'deepseek') {
    if (!settings.deepseekApiKey) {
      throw new Error(
        'Не задан API-ключ DeepSeek. Откройте настройки и укажите ключ (или переключите мир на встроенную GLM).'
      )
    }
    return callOpenAiCompatible({
      baseUrl: settings.deepseekBaseUrl,
      apiKey: settings.deepseekApiKey,
      model: settings.deepseekModel,
      system,
      userContent,
      temperature: 0.9,
      maxTokens: 4000,
    })
  }
  return callGlm(system, userContent, {
    temperature: 0.9,
    own: { baseUrl: settings.glmBaseUrl, apiKey: settings.glmApiKey, model: settings.glmModel },
  })
}

async function callAgentsModel(
  settings: GameSettings,
  system: string,
  userContent: string
): Promise<LlmResult> {
  return callGlm(system, userContent, {
    temperature: 0.95,
    own: { baseUrl: settings.glmBaseUrl, apiKey: settings.glmApiKey, model: settings.glmModel },
  })
}

function firstTurnInstruction(userMessage: string, isStart: boolean): string {
  if (isStart) {
    return `=== СИСТЕМНОЕ УКАЗАНИЕ ===
Получена команда СТАРТ. НЕ выдавай подтверждение приёма файлов — оно не нужно.
Немедленно открой сцену строго из точки входа (timeline.reference_point + scene из State.yaml).
Формат: [ГМ], где мы и кто рядом, что происходит или меняется, крючок.
В конце — директива агентам <agents_directive> по присутствующим в сцене.`
  }
  return `=== СИСТЕМНОЕ УКАЗАНИЕ ===
Это первый ход сессии. Файлы игры уже в твоём системном промпте.
Выполни mandatory_acknowledgment из anchors.start_contract (кратко): подтверждение приёма файлов,
точка входа (время, локация, кто рядом), активные фазы. НЕ начинай сцену. Жди СТАРТ.
Директива агентам: agents: [], instruction: "".
Сообщение игрока: «${userMessage}»`
}

async function* turnSteps(
  session: GameSession,
  userMessage: string,
  settings: GameSettings,
  historyBefore: Message[]
): AsyncGenerator<TurnEvent> {
  const worldSystem = buildWorldSystemPrompt(settings)
  const agentsSystem = buildAgentsSystemPrompt(settings)
  const { mode, isStart } = parseCommand(userMessage)
  const transcript = buildTranscript(historyBefore)
  const isFirstTurn = historyBefore.length === 0

  yield { type: 'stage', stage: 'world', status: 'start', mode, worldProvider: settings.worldProvider }

  let worldPost = ''
  let directive: Directive = { clean: '', agents: [], instruction: '' }

  if (mode === 'both' || mode === 'world_only') {
    const startNote = isStart
      ? isFirstTurn
        ? '\n\nКоманда СТАРТ получена: немедленно открой сцену из точки входа (timeline.reference_point + scene), без повторного подтверждения файлов.\n'
        : '\n\nКоманда СТАРТ получена в идущей сессии: сцену к точке входа НЕ откатывай — продолжай движение текущей сцены с последнего момента истории.\n'
      : ''
    let modeNote = ''
    if (/^\/оос(?=[\s.,!?]|$)/i.test(userMessage)) {
      modeNote = `

=== РЕЖИМ [ООС] ===
Игрок задал вопрос вне игры. Ответь строго по существу: факт, правило, статус, таймлайн, знание NPC, нестыковка. Формат: первая строка [ООС].
НЕ описывай мир, НЕ отыгрывай NPC, НЕ двигай сцену, никакого художественного текста.
forbidden_knowledge не раскрывать. Директиву агентам НЕ добавлять.`
    } else if (/^\/(миграция|выгрузить)/i.test(userMessage)) {
      modeNote = `

=== РЕЖИМ АРХИВАРИУСА ===
Действуй строго по карточке archivist: /миграция — «СТОП. АДМИН-РЕЖИМ» + рекомендация блоков по recommendation_table; /выгрузить <блок> — выгрузка по file_map в формате output_formats.full.
Без художественного текста и комментариев. Директиву агентам НЕ добавлять.`
    } else if (/^\/сцена\b(?!:)/i.test(userMessage)) {
      modeNote = `

=== РЕЖИМ [SCENE] ===
Собери короткий пакет текущей сцены по карточке scene: location, time, mood, npcs_nearby, active_facts, forbidden_for_npcs, current_choice. Первая строка [SCENE]. Директиву агентам НЕ добавлять.`
    }
    const instruction =
      isFirstTurn && mode === 'both'
        ? firstTurnInstruction(userMessage, isStart)
        : mode === 'gathering'
          ? ''
          : `=== ИСТОРИЯ СЦЕНЫ ===\n${transcript}\n\n=== ТЕКУЩИЙ ХОД ИГРОКА ===\n${userMessage}\n${startNote}${modeNote}\n\n${modeNote ? 'Следуй режиму выше, игнорируя обычный формат поста.' : 'Твой ответ — пост мира по правилам. Если игрок молчит о своей реплике в ситуации, где она обязательна — спроси через [ООС], не придумывай.'}`

    const worldResult = await callWorldModel(settings, worldSystem, instruction.trim())
    directive = parseDirective(worldResult.content)
    worldPost = directive.clean || worldResult.content.trim()
    if (isStart) {
      // модель любит прихватить подтверждение приёма файлов — срезаем всё до [ГМ]
      const gmIdx = worldPost.indexOf('[ГМ]')
      if (gmIdx > 0) worldPost = worldPost.slice(gmIdx).trim()
    }
    if (/^\/оос(?=[\s.,!?]|$)/i.test(userMessage)) {
      const oocIdx = worldPost.indexOf('[ООС]')
      if (oocIdx >= 0) worldPost = worldPost.slice(oocIdx).trim()
    }
    if (/^\/сцена(?=[\s.,!?]|$)/i.test(userMessage)) {
      const scIdx = worldPost.indexOf('[SCENE]')
      if (scIdx >= 0) worldPost = worldPost.slice(scIdx).trim()
    }

    const savedWorld = await db.message.create({
      data: { sessionId: session.id, sender: 'world', role: 'assistant', content: worldPost },
    })
    yield {
      type: 'message',
      sender: 'world',
      id: savedWorld.id,
      content: worldPost,
      stage: 'world',
      status: 'done',
    }
  }

  if (mode === 'agents_only' || mode === 'both') {
    yield { type: 'stage', stage: 'agents', status: 'start', mode }
    const soloAgent = mode === 'agents_only' ? (userMessage.match(/^\/([a-zа-яё_]+)/i)?.[1] ?? '') : ''
    const agentsInput =
      mode === 'agents_only'
        ? `=== ИСТОРИЯ СЦЕНЫ ===\n${transcript}\n\n=== КОМАНДА ИГРОКА ===\n${userMessage}\n\n=== РЕЖИМ ===\nСОЛО-АГЕНТ (команда /${soloAgent}). Отыграй только вызванного персонажа строго по его карточке. Заголовок — имя агента.`
        : `=== ИСТОРИЯ СЦЕНЫ ===\n${transcript}\n\n=== СВЕЖИЙ ПОСТ МИРА ===\n${worldPost || '(пусто)'}\n\n=== ДИРЕКТИВА МИРА ===\nАгенты к отыгрышу: ${directive.agents.length ? directive.agents.join(', ') : 'нет'}\nУказание мира: ${directive.instruction || '—'}\n\nТвой ответ — только блоки агентов. Если агентов нет — верни <no_agents>.`

    const agentsResult = await callAgentsModel(settings, agentsSystem, agentsInput)
    const agentsRaw = agentsResult.content.trim().replace(/^\[АГЕНТЫ\]\s*\n?/, '')

    if (agentsRaw && !/^<no_agents>$/i.test(agentsRaw)) {
      const savedAgents = await db.message.create({
        data: { sessionId: session.id, sender: 'agents', role: 'assistant', content: agentsRaw },
      })
      yield {
        type: 'message',
        sender: 'agents',
        id: savedAgents.id,
        content: agentsRaw,
        stage: 'agents',
        status: 'done',
      }
    }
  }

  if (mode === 'gathering') {
    // 1) агенты: короткие вектора [СХОДКА]
    yield { type: 'stage', stage: 'agents', status: 'start', mode }
    const gatheringInput = `=== ИСТОРИЯ СЦЕНЫ ===\n${transcript}\n\n=== КОМАНДА ИГРОКА ===\n${userMessage}\n\n=== РЕЖИМ ===\nСХОДКА: выдай короткие вектора всех участников сцены по protocols.gathering. Формат [СХОДКА].`
    const agentsResult = await callAgentsModel(settings, agentsSystem, gatheringInput)
    const vectors = agentsResult.content.trim()
    const savedVectors = await db.message.create({
      data: { sessionId: session.id, sender: 'agents', role: 'assistant', content: vectors },
    })
    yield {
      type: 'message',
      sender: 'agents',
      id: savedVectors.id,
      content: vectors,
      stage: 'agents',
      status: 'done',
    }

    // 2) мир: собирает сцену по векторам
    yield { type: 'stage', stage: 'world', status: 'start', mode }
    const worldInput = `=== ИСТОРИЯ СЦЕНЫ ===\n${transcript}\n\n=== КОМАНДА ИГРОКА ===\n${userMessage}\n\n=== ВЕКТОРА АГЕНТОВ (из /сходка) ===\n${vectors}\n\nТвой ответ — собери живую сцену по векторам (карточка ГМ, scene_principles). Директива агентам в конце.`
    const worldResult = await callWorldModel(settings, worldSystem, worldInput)
    directive = parseDirective(worldResult.content)
    worldPost = directive.clean || worldResult.content.trim()
    const savedWorld = await db.message.create({
      data: { sessionId: session.id, sender: 'world', role: 'assistant', content: worldPost },
    })
    yield {
      type: 'message',
      sender: 'world',
      id: savedWorld.id,
      content: worldPost,
      stage: 'world',
      status: 'done',
    }
  }

  yield { type: 'done' }
}

export async function* runTurn(
  session: GameSession,
  userMessage: string
): AsyncGenerator<TurnEvent> {
  const settings = await getSettings()
  const historyBefore = await db.message.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: 'asc' },
  })
  const limited = historyBefore.slice(-Math.max(settings.historyLimit, 2))

  await db.message.create({
    data: { sessionId: session.id, sender: 'user', role: 'user', content: userMessage },
  })

  try {
    for await (const event of turnSteps(session, userMessage, settings, limited)) {
      yield event
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Неизвестная ошибка'
    yield { type: 'error', message }
  }
}
