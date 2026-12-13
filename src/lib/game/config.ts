import { db } from '@/lib/db'
import fs from 'fs'
import path from 'path'

export type WorldProvider = 'deepseek' | 'glm'

export interface GameSettings {
  worldProvider: WorldProvider
  deepseekBaseUrl: string
  deepseekApiKey: string
  deepseekModel: string
  glmBaseUrl: string
  glmApiKey: string
  glmModel: string
  historyLimit: number
  worldYaml: string
  agentsYaml: string
}

function readDefaultFile(name: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), 'data', name), 'utf8')
  } catch {
    return ''
  }
}

const DEFAULTS = {
  worldProvider: 'glm' as WorldProvider,
  deepseekBaseUrl: 'https://api.deepseek.com/v1',
  deepseekApiKey: '',
  deepseekModel: 'deepseek-chat',
  glmBaseUrl: 'https://api.z.ai/api/paas/v4',
  glmApiKey: '',
  glmModel: 'glm-4.6',
  historyLimit: 10,
  worldYaml: readDefaultFile('state-world.yaml'),
  agentsYaml: readDefaultFile('agents-v4.yaml'),
}

export async function getSettings(): Promise<GameSettings> {
  const rows = await db.setting.findMany()
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]))
  return {
    worldProvider:
      map.worldProvider === 'deepseek' || map.worldProvider === 'glm'
        ? (map.worldProvider as WorldProvider)
        : DEFAULTS.worldProvider,
    deepseekBaseUrl: map.deepseekBaseUrl || DEFAULTS.deepseekBaseUrl,
    deepseekApiKey: map.deepseekApiKey || DEFAULTS.deepseekApiKey,
    deepseekModel: map.deepseekModel || DEFAULTS.deepseekModel,
    glmBaseUrl: map.glmBaseUrl || DEFAULTS.glmBaseUrl,
    glmApiKey: map.glmApiKey || DEFAULTS.glmApiKey,
    glmModel: map.glmModel || DEFAULTS.glmModel,
    historyLimit: Number(map.historyLimit) || DEFAULTS.historyLimit,
    worldYaml: map.worldYaml || DEFAULTS.worldYaml,
    agentsYaml: map.agentsYaml || DEFAULTS.agentsYaml,
  }
}

export async function saveSettings(partial: Record<string, unknown>) {
  const allowed: (keyof GameSettings)[] = [
    'worldProvider',
    'deepseekBaseUrl',
    'deepseekApiKey',
    'deepseekModel',
    'glmBaseUrl',
    'glmApiKey',
    'glmModel',
    'historyLimit',
    'worldYaml',
    'agentsYaml',
  ]
  for (const key of allowed) {
    if (partial[key] !== undefined && partial[key] !== null) {
      await db.setting.upsert({
        where: { key },
        update: { value: String(partial[key]) },
        create: { key, value: String(partial[key]) },
      })
    }
  }
}
