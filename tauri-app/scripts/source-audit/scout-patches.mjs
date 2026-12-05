// Explicit host-only extensions to the designated source; no worker/orchestrator rewrites.
function replace(text,from,to){if(!text.includes(from)||text.indexOf(from)!==text.lastIndexOf(from))throw Error('Designated source changed; review adapter patch: '+from.slice(0,100));return text.replace(from,to)}
export function adapt(file,text){
 if(file==='domain.ts')text=replace(text,'export type ResourceType = "115" |','export type ResourceType = "aliyun" | "pikpak" | "115" |')
 if(file==='storage-brands.ts'){
  text=replace(text,'export type StorageProvider = "pan115" |','export type StorageProvider = "aliyun" | "pikpak" | "cloud123" | "pan115" |')
  text=replace(text,'export type ResourceProviderKind =\n','export type ResourceProviderKind =\n  | "pansou-aliyun"\n  | "pansou-pikpak"\n')
  text=replace(text,'  if (out.size === 0) {','  // Host-registered BoxPlayer storage brands; all original cases stay unchanged.\n  if (kinds.includes("pansou-aliyun")) out.add("aliyun");\n  if (kinds.includes("pansou-pikpak")) out.add("pikpak");\n  if (out.size === 0) {')
 }
 if(file==='acquisition-v2/skill.ts'){
  text=replace(text,'export function getStorageSkill(provider: string): string {','// Host-only brand extensions; the upstream six storage skills remain unchanged.\nconst hostSkills = new Map<string, string>();\nexport function registerHostStorageSkill(provider: string, text: string): void {\n  if (["pan115", "quark", "uc", "guangya", "tianyi", "pan123"].includes(provider)) throw new Error("Cannot replace an upstream storage skill");\n  hostSkills.set(provider, text);\n}\nexport function getStorageSkill(provider: string): string {\n  const hostSkill = hostSkills.get(provider);\n  if (hostSkill !== undefined) return hostSkill;')
 }
 if(file==='pansou-provider.ts'){
  text=replace(text,'export function normalizeResourceType(_rawType: string, url: string): ResourceType | null {','const hostClassifiers: Array<(url: string) => ResourceType | null> = [];\nexport function registerHostResourceClassifier(classify: (url: string) => ResourceType | null): void { hostClassifiers.push(classify); }\nexport function normalizeResourceType(_rawType: string, url: string): ResourceType | null {')
  text=replace(text,'  return null;\n}\n\nfunction createSnapshotId','  for (const classify of hostClassifiers) {\n    const type = classify(url);\n    if (type !== null) return type;\n  }\n  return null;\n}\n\nfunction createSnapshotId')
 }
 if(file==='agent-model.ts'){
  text=replace(text,'  return async (input, init) => {','  const wrapped = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {')
  text=replace(text,'  };\n}\n\n/**\n * Agnostic','  };\n  return Object.assign(wrapped, "preconnect" in baseFetch && typeof baseFetch.preconnect === "function" ? { preconnect: baseFetch.preconnect.bind(baseFetch) } : {}) as typeof fetch;\n}\n\n/**\n * Agnostic')
 }
 if(file==='notify.ts'){
  text=replace(
   text,
   '/** Server酱 Turbo — lands in personal WeChat, zero app install. */\nexport function createServerChanChannel(options: {\n  sendKey: string;\n  fetchImpl?: NotifyFetch;\n}): NotifyChannel {\n  const fetchImpl = options.fetchImpl ?? defaultFetch;\n  return {\n    id: "serverchan",\n    async send(message) {\n      const body = new URLSearchParams({\n        title: message.title,\n        desp: message.markdown ?? message.text,\n      });\n      const result = await fetchImpl(`https://sctapi.ftqq.com/${options.sendKey}.send`, {',
   'const SERVERCHAN_MAX_KEY_RE = /^scx-([1-9][0-9]{0,19})-(.+)$/;\nconst SERVERCHAN_SC3_KEY_RE = /^sctp(\\d+)t/;\n\n/** Resolve Server酱 endpoint for Max (`scx-`), SC3 (`sctp`), or Turbo (`SCT...`). */\nexport function resolveServerChanUrl(sendKey: string): string {\n  const key = sendKey.trim();\n  if (!key) {\n    throw new Error("Invalid ServerChan sendKey: sendKey must not be empty");\n  }\n  if (key.startsWith("scx-")) {\n    const match = SERVERCHAN_MAX_KEY_RE.exec(key);\n    if (!match) {\n      throw new Error("Invalid ServerChan Max sendKey format");\n    }\n    return `https://${match[1]}.max.ft07.com/${key}.send`;\n  }\n  if (key.startsWith("sctp")) {\n    const match = SERVERCHAN_SC3_KEY_RE.exec(key);\n    if (!match) {\n      throw new Error("Invalid ServerChan3 sendKey format");\n    }\n    return `https://${match[1]}.push.ft07.com/send/${key}.send`;\n  }\n  return `https://sctapi.ftqq.com/${key}.send`;\n}\n\n/** Server酱 (Turbo / SC3 / Max) — routes by sendKey prefix. */\nexport function createServerChanChannel(options: {\n  sendKey: string;\n  fetchImpl?: NotifyFetch;\n}): NotifyChannel {\n  const fetchImpl = options.fetchImpl ?? defaultFetch;\n  return {\n    id: "serverchan",\n    async send(message) {\n      const url = resolveServerChanUrl(options.sendKey);\n      const body = new URLSearchParams({\n        title: message.title,\n        desp: message.markdown ?? message.text,\n      });\n      const result = await fetchImpl(url, {'
  )
 }
 return text
}
