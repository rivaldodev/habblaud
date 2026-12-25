import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { announcedContext, LocalModel, readLocalModel } from './local-model';
import { cliArgs, createCliRunner, launch, parseSpawn, SpawnService } from './spawn';

describe('modelo do novo agente', () => {
  it('parseSpawn aceita só os modelos conhecidos', () => {
    expect(parseSpawn({ folder: '/a', model: 'opus' })).toEqual({ folder: '/a', prompt: '', model: 'opus' });
    expect(parseSpawn({ folder: '/a', model: '' })).toEqual({ folder: '/a', prompt: '' });
    for (const model of ['--x', 'gpt', 3, null]) expect(parseSpawn({ folder: '/a', model })).toHaveProperty('error');
  });

  it('cliArgs passa o modelo antes do pedido; o local vai pelo --settings', () => {
    expect(cliArgs({ folder: '/p', prompt: 'oi', model: 'haiku' })).toEqual(['--bg', '-n', 'Habblaud: oi', '--model', 'haiku', '--', 'oi']);
    expect(cliArgs({ folder: '/p', prompt: 'oi', model: 'local' }, '/s.json')).toEqual(['--bg', '-n', 'Habblaud: oi', '--settings', '/s.json', '--model', 'sonnet', '--', 'oi']);
  });

  it('local que falha não cai no app (abriria com outro modelo)', async () => {
    let opened = 0;
    const open = async () => (opened++, { ok: true as const });
    const r = await launch({ folder: '/p', prompt: 'x', model: 'local' }, open, createCliRunner('/nao-existe'));
    expect(r.ok).toBe(false);
    expect(opened).toBe(0);
  });

  it('o serviço leva o modelo ao auxiliar e só aceita o local quando ele responde', () => {
    const s = new SpawnService({ newId: () => 'm1' });
    s.poll({});
    expect(s.local()).toBeUndefined();
    expect(s.submit({ folder: '/p', model: 'local' })).toMatchObject({ error: 'unavailable' });
    s.poll({ local: { name: 'Strata', online: false, url: 'http://x', key: 'segredo' } });
    expect(s.local()).toEqual({ name: 'Strata', online: false });
    expect(s.submit({ folder: '/p', model: 'local' })).toMatchObject({ error: 'unavailable' });
    s.poll({ local: { name: 'Strata', online: true } });
    expect(s.submit({ folder: '/p', model: 'local' })).toHaveProperty('spawn');
    expect(s.poll({})[0]).toMatchObject({ id: 'm1', model: 'local' });
  });
});

describe('LocalModel', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'habblaud-local-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('sem arquivo, com JSON ruim ou endereço que não é http: nada', () => {
    const f = join(dir, 'local-model.json');
    expect(readLocalModel(f)).toBeUndefined();
    for (const t of ['{', '{}', '{"url":"file:///etc/passwd"}']) {
      writeFileSync(f, t);
      expect(readLocalModel(f)).toBeUndefined();
    }
  });

  it('confere o servidor com a chave e grava o --settings com o contexto anunciado', async () => {
    const f = join(dir, 'local-model.json');
    writeFileSync(f, JSON.stringify({ name: 'Strata', url: 'http://100.64.0.1:8080/', key: 'k1' }));
    const calls: unknown[] = [];
    const m = new LocalModel(f, (async (url: string, init: RequestInit) => {
      calls.push([url, (init.headers as Record<string, string>).Authorization]);
      return new Response(JSON.stringify({ data: [{ id: 'x', max_model_len: 65536 }] }));
    }) as unknown as typeof fetch);
    expect(m.info()).toEqual({ name: 'Strata', online: false });
    await m.probe();
    expect(m.info()).toEqual({ name: 'Strata', online: true });
    expect(calls).toEqual([['http://100.64.0.1:8080/v1/models', 'Bearer k1']]);
    const out = m.settings()!;
    expect(JSON.parse(readFileSync(out, 'utf8')).env).toMatchObject({ ANTHROPIC_BASE_URL: 'http://100.64.0.1:8080', ANTHROPIC_AUTH_TOKEN: 'k1', CLAUDE_CODE_MAX_CONTEXT_TOKENS: '65536' });
    if (process.platform !== 'win32') expect(statSync(out).mode & 0o777).toBe(0o600);
  });

  it('servidor fora do ar ou chave recusada = desligado', async () => {
    const f = join(dir, 'local-model.json');
    writeFileSync(f, JSON.stringify({ url: 'http://100.64.0.1:8080' }));
    const down = new LocalModel(f, (async () => { throw new Error('timeout'); }) as unknown as typeof fetch);
    await down.probe();
    expect(down.info()?.online).toBe(false);
    const denied = new LocalModel(f, (async () => new Response('', { status: 401 })) as unknown as typeof fetch);
    await denied.probe();
    expect(denied.info()?.online).toBe(false);
    expect(announcedContext(null)).toBeUndefined();
  });
});
