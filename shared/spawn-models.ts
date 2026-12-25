// Modelos que o "Novo agente" oferece: apelidos do `claude --model` (sempre a versão mais nova de cada um) e `local`,
// o modelo do próprio usuário servido em outro endereço (server/spawn/local-model.ts). Vazio = o padrão do Claude Code.
export const CLAUDE_MODELS = ['fable', 'opus', 'sonnet', 'haiku'] as const;
export const LOCAL_MODEL = 'local';

export type SpawnModel = (typeof CLAUDE_MODELS)[number] | typeof LOCAL_MODEL;

export function isSpawnModel(v: unknown): v is SpawnModel {
  return v === LOCAL_MODEL || (CLAUDE_MODELS as readonly unknown[]).includes(v);
}

/** Estado do modelo local, contado pelo auxiliar do host. Nunca leva endereço nem chave para a página. */
export interface LocalModelInfo {
  name: string;
  online: boolean;
}

export function parseLocalInfo(raw: unknown): LocalModelInfo | undefined {
  const l = raw && typeof raw === 'object' ? ((raw as { local?: unknown }).local as Record<string, unknown> | undefined) : undefined;
  if (!l || typeof l !== 'object' || typeof l.name !== 'string' || !l.name.trim()) return undefined;
  return { name: l.name.trim().slice(0, 60), online: l.online === true };
}
