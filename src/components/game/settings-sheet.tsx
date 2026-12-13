'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Settings, Upload, Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

interface SettingsData {
  worldProvider: 'deepseek' | 'glm'
  deepseekBaseUrl: string
  deepseekModel: string
  hasDeepseekKey: boolean
  glmBaseUrl: string
  glmModel: string
  hasGlmKey: boolean
  historyLimit: number
  worldYaml: string
  agentsYaml: string
  worldYamlChars: number
  agentsYamlChars: number
}

export function SettingsSheet({ onSaved }: { onSaved?: (data: SettingsData) => void }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [data, setData] = useState<SettingsData | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [glmKey, setGlmKey] = useState('')
  const { toast } = useToast()
  const worldFileRef = useRef<HTMLInputElement>(null)
  const agentsFileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open && !data) void load()
  }, [open])

  async function load() {
    setLoading(true)
    try {
      const res = await fetch('/api/settings')
      const json = (await res.json()) as SettingsData
      setData(json)
      onSaved?.(json)
    } finally {
      setLoading(false)
    }
  }

  function readFile(file: File, target: 'world' | 'agents') {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result ?? '')
      setData(prev => (prev ? { ...prev, [target === 'world' ? 'worldYaml' : 'agentsYaml']: text } : prev))
      toast({ title: 'Файл загружен', description: `${file.name} — ${text.length.toLocaleString('ru-RU')} символов` })
    }
    reader.readAsText(file)
  }

  async function save() {
    if (!data) return
    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        worldProvider: data.worldProvider,
        deepseekBaseUrl: data.deepseekBaseUrl,
        deepseekModel: data.deepseekModel,
        glmBaseUrl: data.glmBaseUrl,
        glmModel: data.glmModel,
        historyLimit: data.historyLimit,
        worldYaml: data.worldYaml,
        agentsYaml: data.agentsYaml,
      }
      if (apiKey.trim()) payload.deepseekApiKey = apiKey.trim()
      if (glmKey.trim()) payload.glmApiKey = glmKey.trim()
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Не удалось сохранить')
      toast({ title: 'Настройки сохранены' })
      await load()
      setApiKey('')
      setGlmKey('')
    } catch (e) {
      toast({ title: 'Ошибка', description: e instanceof Error ? e.message : '—', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Настройки">
          <Settings className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Настройки двойного ГМ</SheetTitle>
          <SheetDescription>
            Модель агентов — встроенная GLM (бесплатно). Модель мира — DeepSeek (ваш ключ) или та же GLM.
          </SheetDescription>
        </SheetHeader>

        {loading && (
          <div className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Загрузка…
          </div>
        )}

        {data && (
          <div className="mt-4 space-y-5 pb-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="provider">Модель мира (ГМ)</Label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {data.worldProvider === 'deepseek' ? 'DeepSeek' : 'GLM'}
                  </span>
                  <Switch
                    id="provider"
                    checked={data.worldProvider === 'deepseek'}
                    onCheckedChange={v =>
                      setData({ ...data, worldProvider: v ? 'deepseek' : 'glm' })
                    }
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Включено — DeepSeek по API-ключу. Выключено — встроенная GLM (бесплатно, без ключа).
              </p>
            </div>

            <Separator />

            <div className="space-y-3">
              <Label className="text-sm font-semibold">GLM (агенты, опционально и мир)</Label>
              <p className="text-xs text-muted-foreground">
                В песочнице GLM встроен и работает без ключа. На своём компьютере укажите ключ Z.ai
                (international: https://api.z.ai/api/paas/v4, Китай: https://open.bigmodel.cn/api/paas/v4).
              </p>
              <div className="space-y-1">
                <Label htmlFor="glmBaseUrl" className="text-xs">Base URL</Label>
                <Input
                  id="glmBaseUrl"
                  value={data.glmBaseUrl}
                  onChange={e => setData({ ...data, glmBaseUrl: e.target.value })}
                  placeholder="https://api.z.ai/api/paas/v4"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="glmModel" className="text-xs">Модель</Label>
                <Input
                  id="glmModel"
                  value={data.glmModel}
                  onChange={e => setData({ ...data, glmModel: e.target.value })}
                  placeholder="glm-4.6"
                />
                <p className="text-xs text-muted-foreground">
                  Дешевле: glm-4.5-air · Бесплатно на open.bigmodel.cn: glm-4-flash
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="glmKey" className="text-xs">
                  API-ключ {data.hasGlmKey && <span className="text-emerald-600">(сохранён)</span>}
                </Label>
                <Input
                  id="glmKey"
                  type="password"
                  value={glmKey}
                  onChange={e => setGlmKey(e.target.value)}
                  placeholder={data.hasGlmKey ? 'Введите новый ключ для замены' : 'Ключ Z.ai — оставить пустым в песочнице'}
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <Label className="text-sm font-semibold">DeepSeek / OpenAI-совместимый провайдер (мир)</Label>
              <div className="space-y-1">
                <Label htmlFor="baseUrl" className="text-xs">Base URL</Label>
                <Input
                  id="baseUrl"
                  value={data.deepseekBaseUrl}
                  onChange={e => setData({ ...data, deepseekBaseUrl: e.target.value })}
                  placeholder="https://api.deepseek.com/v1"
                />
                <p className="text-xs text-muted-foreground">
                  Официальный: https://api.deepseek.com/v1 · OpenRouter: https://openrouter.ai/api/v1
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="model" className="text-xs">Модель</Label>
                <Input
                  id="model"
                  value={data.deepseekModel}
                  onChange={e => setData({ ...data, deepseekModel: e.target.value })}
                  placeholder="deepseek-chat"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="apiKey" className="text-xs">
                  API-ключ {data.hasDeepseekKey && <span className="text-emerald-600">(сохранён)</span>}
                </Label>
                <Input
                  id="apiKey"
                  type="password"
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  placeholder={data.hasDeepseekKey ? 'Введите новый ключ для замены' : 'sk-...'}
                />
                <p className="text-xs text-muted-foreground">
                  Ключ хранится на сервере и не попадает в браузер.
                </p>
              </div>
            </div>

            <Separator />

            <div className="space-y-1">
              <Label htmlFor="history" className="text-sm font-semibold">Ходов истории в контексте: {data.historyLimit}</Label>
              <input
                id="history"
                type="range"
                min={4}
                max={30}
                value={data.historyLimit}
                onChange={e => setData({ ...data, historyLimit: Number(e.target.value) })}
                className="w-full accent-amber-600"
              />
              <p className="text-xs text-muted-foreground">
                Мир весит ~50 тыс. токенов. Для DeepSeek (64K контекста) держите 6–12, для GLM можно больше.
              </p>
            </div>

            <Separator />

            <Accordion type="multiple" className="w-full">
              <AccordionItem value="world">
                <AccordionTrigger>
                  Файл мира (State.yaml) — {data.worldYamlChars.toLocaleString('ru-RU')} симв.
                </AccordionTrigger>
                <AccordionContent className="space-y-2">
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => worldFileRef.current?.click()}>
                      <Upload className="h-3.5 w-3.5 mr-1" /> Загрузить файл
                    </Button>
                    <input
                      ref={worldFileRef}
                      type="file"
                      accept=".yaml,.yml,.txt"
                      className="hidden"
                      onChange={e => e.target.files?.[0] && readFile(e.target.files[0], 'world')}
                    />
                  </div>
                  <Textarea
                    value={data.worldYaml}
                    onChange={e => setData({ ...data, worldYaml: e.target.value })}
                    className="font-mono text-xs min-h-64 max-h-96 overflow-y-auto"
                  />
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="agents">
                <AccordionTrigger>
                  Файл агентов (Agents_v4.yaml) — {data.agentsYamlChars.toLocaleString('ru-RU')} симв.
                </AccordionTrigger>
                <AccordionContent className="space-y-2">
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => agentsFileRef.current?.click()}>
                      <Upload className="h-3.5 w-3.5 mr-1" /> Загрузить файл
                    </Button>
                    <input
                      ref={agentsFileRef}
                      type="file"
                      accept=".yaml,.yml,.txt"
                      className="hidden"
                      onChange={e => e.target.files?.[0] && readFile(e.target.files[0], 'agents')}
                    />
                  </div>
                  <Textarea
                    value={data.agentsYaml}
                    onChange={e => setData({ ...data, agentsYaml: e.target.value })}
                    className="font-mono text-xs min-h-64 max-h-96 overflow-y-auto"
                  />
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            <Button onClick={save} disabled={saving} className="w-full">
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Сохранить настройки
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
