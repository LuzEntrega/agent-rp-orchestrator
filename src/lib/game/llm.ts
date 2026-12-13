import ZAI from 'z-ai-web-dev-sdk'

export interface LlmResult {
  content: string
  provider: string
}

/** Вызов GLM: сначала свой ключ (OpenAI-совместимый эндпоинт), иначе встроенный SDK песочницы. Только на сервере. */
export async function callGlm(
  system: string,
  userContent: string,
  opts?: {
    temperature?: number
    own?: { baseUrl: string; apiKey: string; model: string }
  }
): Promise<LlmResult> {
  if (opts?.own?.apiKey && opts.own.baseUrl && opts.own.model) {
    return callOpenAiCompatible({
      baseUrl: opts.own.baseUrl,
      apiKey: opts.own.apiKey,
      model: opts.own.model,
      system,
      userContent,
      temperature: opts.temperature ?? 0.9,
      maxTokens: 4000,
    })
  }
  const zai = await ZAI.create()
  const completion = await zai.chat.completions.create({
    messages: [
      { role: 'assistant', content: system },
      { role: 'user', content: userContent },
    ],
    thinking: { type: 'disabled' },
    ...(opts?.temperature !== undefined ? { temperature: opts.temperature } : {}),
  })
  const content = completion.choices[0]?.message?.content ?? ''
  if (!content.trim()) throw new Error('GLM вернул пустой ответ')
  return { content, provider: 'glm' }
}

/** Вызов любой OpenAI-совместимой API (DeepSeek, OpenRouter и т.п.). Только на сервере. */
export async function callOpenAiCompatible(opts: {
  baseUrl: string
  apiKey: string
  model: string
  system: string
  userContent: string
  temperature?: number
  maxTokens?: number
}): Promise<LlmResult> {
  const base = opts.baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify({
      model: opts.model,
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.userContent },
      ],
      temperature: opts.temperature ?? 0.9,
      max_tokens: opts.maxTokens ?? 4000,
      stream: false,
    }),
    signal: AbortSignal.timeout(240_000),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(
      `Ошибка провайдера (${res.status}): ${text.slice(0, 300) || res.statusText}`
    )
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  const content = data.choices?.[0]?.message?.content ?? ''
  if (!content.trim()) throw new Error('Провайдер вернул пустой ответ')
  return { content, provider: opts.model }
}
