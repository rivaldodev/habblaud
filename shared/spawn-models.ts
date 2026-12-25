// Modelos que o "Novo agente" oferece: apelidos do `claude --model` (sempre a versão mais nova de cada um), as versões
// específicas e `local`, o modelo do próprio usuário servido em outro endereço (server/spawn/local-model.ts). Vazio = o
// padrão do Claude Code.
export const CLAUDE_MODELS = ['fable', 'opus', 'sonnet', 'haiku'] as const;
export const LOCAL_MODEL = 'local';

/** Versões de cada família, da mais nova para a mais antiga. Saiu uma nova: acrescente aqui. */
const VERSIONS: Record<(typeof CLAUDE_MODELS)[number], readonly string[]> = {
  fable: ['5.2', '5.1', '5'],
  opus: ['5.6', '5.5', '5', '4.8', '4.7', '4.6', '4.5'],
  sonnet: ['5.6', '5.5', '5', '4.6'],
  haiku: ['5.5', '4.5'],
};

const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Versões específicas: `id` é o que o `claude --model` recebe. */
export const MODEL_VERSIONS: ReadonlyArray<{ id: string; label: string }> = CLAUDE_MODELS.flatMap((family) =>
  VERSIONS[family].map((v) => ({ id: `claude-${family}-${v.replace('.', '-')}`, label: `${capital(family)} ${v}` })),
);

/** Apelidos: abrem sempre a versão mais nova da família. */
export const MODEL_ALIASES: ReadonlyArray<{ id: string; label: string }> = CLAUDE_MODELS.map((family) => ({ id: family, label: capital(family) }));

/** Um dos ids acima (conferido por isSpawnModel). */
export type SpawnModel = string;

export function isSpawnModel(v: unknown): v is SpawnModel {
  return v === LOCAL_MODEL || [...MODEL_ALIASES, ...MODEL_VERSIONS].some((m) => m.id === v);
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
