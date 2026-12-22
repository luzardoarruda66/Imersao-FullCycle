import { catalogSchema } from './catalog.schemas.js';

const entry = { id: 'assistente', nome: 'Assistente', usuario: 'assistente', descricao: 'Ajuda.' };
const issuesOf = (agentes: unknown) => {
  const result = catalogSchema.safeParse({ agentes });
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('catalogSchema', () => {
  it('normaliza o @ e apara nome e descrição', () => {
    expect(catalogSchema.parse({ agentes: [{ ...entry, usuario: ' @Assistente ', nome: ' A ', descricao: ' D ' }] })).toEqual({
      agentes: [{ id: 'assistente', nome: 'A', usuario: 'assistente', descricao: 'D' }],
    });
  });

  it('aceita o catálogo vazio e até 100 agentes', () => {
    expect(issuesOf([])).toEqual([]);
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...entry, id: `agente${i}`, usuario: `agente${i}` }));
    expect(issuesOf(many(100))).toEqual([]);
    expect(issuesOf(many(101))).toEqual(['agentes']);
  });

  it('recusa id fora do formato do @usuário, sem normalizar', () => {
    expect(issuesOf([{ ...entry, id: 'Assistente' }])).toEqual(['agentes.0.id']);
    expect(issuesOf([{ ...entry, id: 'ab' }])).toEqual(['agentes.0.id']);
    expect(issuesOf([{ ...entry, usuario: 'a b c' }])).toEqual(['agentes.0.usuario']);
  });

  it('nome de 1 a 80 e descrição de 1 a 500, depois de aparados', () => {
    expect(issuesOf([{ ...entry, nome: 'n'.repeat(80), descricao: 'd'.repeat(500) }])).toEqual([]);
    expect(issuesOf([{ ...entry, nome: 'n'.repeat(81) }])).toEqual(['agentes.0.nome']);
    expect(issuesOf([{ ...entry, descricao: 'd'.repeat(501) }])).toEqual(['agentes.0.descricao']);
    expect(issuesOf([{ ...entry, nome: '  ', descricao: '  ' }])).toEqual(['agentes.0.nome', 'agentes.0.descricao']);
  });

  it('recusa id repetido e @ repetido depois de normalizado', () => {
    const other = { id: 'outro', nome: 'Outro', usuario: 'outro', descricao: 'Outro.' };
    expect(issuesOf([entry, { ...other, id: 'assistente' }])).toEqual(['agentes.1.id']);
    expect(issuesOf([entry, { ...other, usuario: '@ASSISTENTE' }])).toEqual(['agentes.1.usuario']);
  });
});
