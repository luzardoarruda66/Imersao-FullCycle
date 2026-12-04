# Spec: FD-08 CI

Plano de implementação do FD-08 do roadmap (`docs/roadmap.md`). O quê e para quem está no
[PRD](prd.md); a entrega por pipeline, no HLD (`docs/hld.md`, seção 9).

## Problema

As conferências só rodam quando alguém lembra, e um PR pode quebrar a `main`.

## Solução

Um workflow do GitHub Actions roda, em todo PR para a `main` e em cada push nela, as mesmas
conferências do ambiente local, dentro dos contêineres do Compose, e a proteção da `main` exige que
passem.

## Histórias de usuário

1. Como pessoa desenvolvedora, quero que abrir ou atualizar um PR rode as conferências sozinhas.
2. Como pessoa desenvolvedora, quero lint, tipos, build e testes do `chat-events`.
3. Como pessoa desenvolvedora, quero lint, build, testes de unidade e E2E da `chat-api`.
4. Como pessoa desenvolvedora, quero que snapshot OpenAPI velho reprove.
5. Como pessoa desenvolvedora, quero que entidade sem migração reprove.
6. Como pessoa desenvolvedora, quero lint, tipos, build e testes do `web`.
7. Como pessoa desenvolvedora, quero os testes de navegador, inclusive com a API fora do ar.
8. Como pessoa desenvolvedora, quero que lockfile desatualizado reprove.
9. Como pessoa desenvolvedora, quero rodar o mesmo comando na máquina e ter o mesmo resultado.
10. Como pessoa desenvolvedora, quero saber pelo nome qual conferência falhou.
11. Como pessoa desenvolvedora, quero baixar os rastros do Playwright e ler os logs dos serviços na
    falha.
12. Como pessoa desenvolvedora, quero o resultado em até 15 minutos.
13. Como pessoa desenvolvedora, quero que um push novo cancele a execução anterior.
14. Como quem decide o merge, quero o merge bloqueado enquanto algo não passa.
15. Como quem decide o merge, quero que PR só de documentos também receba o resultado, sem travar.
16. Como quem decide o merge, quero a `main` sem push direto.
17. Como quem administra o repositório público, quero que PR de fora não alcance segredo nem escreva
    no repositório.

## Decisões de implementação

- **GitHub Actions**, num workflow, com gatilhos de PR para a `main` e push na `main`, sem filtro de
  caminho (conferência obrigatória filtrada deixaria o PR travado). Permissão só de leitura, sem
  segredos, sem `pull_request_target`; ações de terceiros fixadas por commit.
- **Quatro conferências com nome estável:** `chat-events`, `chat-api`, `web` e `navegador`. Os nomes
  são o contrato com a proteção da branch.
- **Mesmos contêineres** do `compose.yaml` (AGENTS.md, "Execução no Docker"): nada de `pnpm` na
  máquina do runner. Diferenças de CI ficam num arquivo de override ou em variáveis, sem mudar o
  comportamento local. Atenção ao usuário `node` dos contêineres, que precisa escrever no diretório
  montado, cujo dono no runner é outro.
- **Comandos num script versionado** em `scripts/`, chamado pela CI e utilizável na máquina; o
  navegador usa o `scripts/e2e.sh`.
- **Instalação** com o lockfile congelado; cache da loja do pnpm entre execuções.
- **`chat-api`:** lint, build, testes de unidade, E2E (que confere o snapshot OpenAPI), migrações num
  banco vazio e `migration:check`.
- **Navegador:** sobe o ambiente, aplica as migrações, sobe os servidores de desenvolvimento como no
  local, espera responderem e roda o script. Na falha, publica rastros e logs.
- **Sem repetição automática** de teste que falhou. Cada conferência tem tempo limite, e a
  concorrência cancela a execução anterior do mesmo PR.
- **Proteção da `main`**, aplicada depois que as quatro conferências passarem na `main`: exige PR e as
  quatro verdes, sem exigir revisão aprovada, valendo também para administradores. É uma mudança de
  configuração no GitHub: a tarefa registra o comando usado e como desfazer, e quem a executa confirma
  com o usuário antes de aplicar.
- **Documentos no mesmo PR:** `AGENTS.md` da raiz (CI e proteção), LLD ("Onde mora cada fato", a
  conferência dos snapshots passa a existir), HLD (seção 9, se o texto da entrega mudar) e roadmap.

## Decisões de teste

O ponto de teste é a própria execução no GitHub:

- o PR do workflow passa nas quatro conferências, partindo do zero;
- um PR descartável com uma falha de propósito (um teste quebrado e um snapshot velho) reprova, nomeia
  a conferência e fica com o merge bloqueado; depois é fechado sem merge;
- um PR só de documentos recebe as quatro e é liberado;
- um push direto na `main` é recusado (conferido pela configuração da proteção, sem tentar o push);
- o tempo total medido fica no PR.

## Fora do escopo

Implantação (FD-09), avaliação do agente (FD-07), cobertura mínima, revisão automática, atualização de
dependências e as conferências dos projetos de agentes (FD-04).

## Notas

- Fazer a FD-08 primeiro faz a F1-06 e a F1-07 entrarem já conferidas.
- Os testes de p95 rodam em máquina compartilhada. Se falharem sem regressão, a decisão sobre o limite
  na CI volta ao usuário, em vez de se afrouxar em silêncio.
