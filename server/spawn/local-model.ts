// Modelo local para o "Novo agente": um servidor compatível com a API da Anthropic (ex.: Strata no PC, pela Tailscale).
// Configurado só no computador que roda o `claude`, em ~/.habblaud/local-model.json:
//   { "name": "Strata", "url": "http://100.64.0.1:8080", "key": "...", "context": 65536 }
// O endereço e a chave nunca passam pela página. A sessão recebe os dois por um arquivo de `--settings` (0600), que
// vale só para ela: a chave não aparece na lista de processos e o login do Claude não vai para o servidor local.
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { LocalModelInfo } from '../../shared/spawn-models';

export const PROBE_EVERY_MS = 15_000;
const PROBE_TIMEOUT_MS = 4_000;

export interface LocalModelConfig {
  name: string;
  url: string;
  key: string;
  context?: number;
}

export function localModelFile(home = homedir()): string {
  return join(home, '.habblaud', 'local-model.json');
}

const positive = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined);

/** Lê a configuração; ausente ou inválida = sem modelo local. */
export function readLocalModel(file = localModelFile()): LocalModelConfig | undefined {
  try {
    const d = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const url = new URL(String(d.url ?? ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    const context = positive(d.context);
    return {
      name: typeof d.name === 'string' && d.name.trim() ? d.name.trim() : 'Local',
      url: url.href.replace(/\/+$/, ''),
      key: typeof d.key === 'string' && d.key ? d.key : 'local',
      ...(context ? { context } : {}),
    };
  } catch {
    return undefined;
  }
}

/** Contexto que o servidor anuncia para o modelo carregado (GET /v1/models). */
export function announcedContext(raw: unknown): number | undefined {
  const m = (raw as { data?: Array<Record<string, unknown>> } | null)?.data?.[0];
  return m && (positive(m.max_model_len) ?? positive(m.context_length) ?? positive(m.max_context_length));
}

/** O `--settings` da sessão. */
export function localSettings(cfg: LocalModelConfig, context?: number): { env: Record<string, string> } {
  const ctx = cfg.context ?? context;
  return {
    env: {
      ANTHROPIC_BASE_URL: cfg.url,
      ANTHROPIC_AUTH_TOKEN: cfg.key,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      ...(ctx ? { CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(ctx) } : {}),
    },
  };
}

/** Acompanha o servidor local: `info()` para a tela e `settings()` para abrir a sessão. */
export class LocalModel {
  private online = false;
  private context?: number;
  private probedAt = -Infinity;
  private probing?: Promise<void>;

  constructor(
    private readonly file = localModelFile(),
    private readonly get: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** Estado conhecido; confere de novo em segundo plano (a rodada do auxiliar não espera o PC responder). */
  info(): LocalModelInfo | undefined {
    const cfg = readLocalModel(this.file);
    if (!cfg) return undefined;
    if (this.now() - this.probedAt >= PROBE_EVERY_MS) void this.probe();
    return { name: cfg.name, online: this.online };
  }

  probe(): Promise<void> {
    this.probedAt = this.now();
    this.probing ??= this.check().finally(() => (this.probing = undefined));
    return this.probing;
  }

  private async check(): Promise<void> {
    const cfg = readLocalModel(this.file);
    if (!cfg) return void (this.online = false);
    try {
      const res = await this.get(`${cfg.url}/v1/models`, {
        headers: { Authorization: `Bearer ${cfg.key}` },
        redirect: 'error',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      this.online = res.ok;
      if (res.ok) this.context = announcedContext(await res.json().catch(() => null));
    } catch {
      this.online = false;
    }
  }

  /** Grava o arquivo de `--settings` e devolve o caminho; undefined = sem configuração. */
  settings(): string | undefined {
    const cfg = readLocalModel(this.file);
    if (!cfg) return undefined;
    const out = this.file.replace(/\.json$/, '.settings.json');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(localSettings(cfg, this.context), null, 2), { mode: 0o600 });
    chmodSync(out, 0o600);
    return out;
  }
}
