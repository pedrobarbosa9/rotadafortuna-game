import { CLASSIC, PRESETS } from '@rota/game-engine';
import { describe, expect, it } from 'vitest';
import { TABLE_RULES, ruleFacts } from '../src/features/lobby/settingsText';

describe('as regras da mesa na tela', () => {
  it('oferece poucas, cada uma com o valor de todo conjunto pronto entre as opções', () => {
    expect(TABLE_RULES).toHaveLength(7);
    for (const { rules } of PRESETS) for (const { rule, choices } of TABLE_RULES) expect(choices, rule).toContain(rules[rule]);
  });

  it('diz o que mudou, inclusive em uma sala de quando havia mais opções', () => {
    const changed = (change: object) => ruleFacts({ ...CLASSIC.rules, ...change }).filter(({ usual }) => usual !== null);
    expect(changed({})).toEqual([]);
    expect(changed({ festival: true })).toEqual([{ label: 'Praça Livre', value: 'Com festa', usual: 'Só descanso' }]);
    expect(changed({ bail: 200_000, housesPerHotel: 3 })).toEqual([
      { label: 'Fiança', value: '200 mil', usual: '50 mil' },
      { label: 'Casas antes do hotel', value: '3', usual: '4' },
    ]);
    // Iguais às do livro, elas não ocupam a lista.
    expect(ruleFacts(CLASSIC.rules).map(({ label }) => label)).not.toContain('Fiança');
  });
});
