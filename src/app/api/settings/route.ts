import { NextRequest, NextResponse } from 'next/server'
import { getSettings, saveSettings } from '@/lib/game/config'

export async function GET(req: NextRequest) {
  const settings = await getSettings()
  const lite = req.nextUrl.searchParams.get('lite') === '1'
  return NextResponse.json({
    worldProvider: settings.worldProvider,
    deepseekBaseUrl: settings.deepseekBaseUrl,
    deepseekModel: settings.deepseekModel,
    hasDeepseekKey: settings.deepseekApiKey.length > 0,
    glmBaseUrl: settings.glmBaseUrl,
    glmModel: settings.glmModel,
    hasGlmKey: settings.glmApiKey.length > 0,
    historyLimit: settings.historyLimit,
    worldYaml: lite ? '' : settings.worldYaml,
    agentsYaml: lite ? '' : settings.agentsYaml,
    worldYamlChars: settings.worldYaml.length,
    agentsYamlChars: settings.agentsYaml.length,
  })
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Record<string, unknown>
  await saveSettings(body)
  return NextResponse.json({ ok: true })
}
