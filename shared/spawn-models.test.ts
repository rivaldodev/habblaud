import { describe, expect, it } from 'vitest';
import { isSpawnModel, MODEL_VERSIONS } from './spawn-models';

describe('modelos do novo agente', () => {
  it('versões viram o id do claude --model e só elas são aceitas', () => {
    for (const m of MODEL_VERSIONS) {
      expect(m.id).toMatch(/^claude-[a-z]+-\d(-\d)?$/);
      expect(isSpawnModel(m.id)).toBe(true);
    }
    expect(new Set(MODEL_VERSIONS.map((m) => m.id)).size).toBe(MODEL_VERSIONS.length);
    for (const v of ['opus', 'local']) expect(isSpawnModel(v)).toBe(true);
    for (const v of ['', 'claude-opus-9', '--opus', undefined]) expect(isSpawnModel(v)).toBe(false);
  });
});
