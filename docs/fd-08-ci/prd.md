# PRD: FD-08 CI

Fundação FD-08 do roadmap (`docs/roadmap.md`). Depende do FD-01.

## 1. Resumo executivo

- **Problema**: as conferências do projeto só rodam quando alguém lembra de rodá-las; um PR pode entrar na `main` quebrando testes ou o contrato da API.
- **Solução proposta**: todo PR roda as conferências automaticamente, e a `main` só aceita o merge com elas passando.
- **Critérios de sucesso**: o FD-08 não move nenhuma métrica do product brief (seção "Objetivos e métricas de sucesso"). É pré-requisito do FD-09 (requisito **Hospedagem**, seção "Requisitos não funcionais e restrições").

## 2. Experiência do usuário e funcionamento

### Personas

- **Pessoa desenvolvedora** (ou agente de código): abre o PR e quer saber o que quebrou.
- **Quem decide o merge**: quer a garantia de que a `main` continua passando.

### Fluxo do usuário

1. Um PR para a `main` é aberto ou atualizado.
2. As conferências rodam sozinhas e o resultado aparece no PR.
3. Falhou: o merge fica bloqueado e o registro mostra qual conferência e por quê. Passou: o merge é liberado, e continua sendo decisão do usuário.

### Histórias de usuário e critérios de aceite

**H1. Como pessoa desenvolvedora, quero as conferências em cada PR, para saber o que quebrei.**

- Rodam em todo PR para a `main` e em cada push na `main`: lint, tipos, build e testes de unidade e integração de todos os projetos existentes.
- A conferência falha quando o contrato muda sem atualizar o snapshot OpenAPI e quando as entidades divergem das migrações.
- Os testes de navegador (Playwright) rodam junto, inclusive o cenário com a API fora do ar.

**H2. Como pessoa desenvolvedora, quero o mesmo resultado da máquina local.**

- As conferências rodam nos mesmos contêineres do ambiente local, partindo do zero, com os mesmos comandos documentados.
- Não precisam de segredo nenhum.

**H3. Como pessoa desenvolvedora, quero diagnosticar a falha sem reproduzi-la.**

- Cada conferência aparece com nome próprio no registro; na falha dos testes de navegador, os rastros ficam disponíveis para baixar; na falha do ambiente, os registros dos serviços aparecem.
- O resultado completo sai em até 15 minutos.
- Um novo push no mesmo PR cancela a execução anterior.

**H4. Como quem decide o merge, quero a `main` protegida.**

- O merge fica bloqueado enquanto alguma conferência obrigatória não passa, inclusive em PR só de documentos.
- A `main` não aceita push direto.

### O que não é objetivo

- Implantação (FD-09) e avaliação do agente (FD-07).
- Meta de cobertura de testes, revisão automática de código e atualização automática de dependências.
- Conferências dos projetos de agentes, que entram com o FD-04.

## 3. Requisitos do sistema de IA

Não se aplica.

## 4. Riscos de produto

| Risco | Mitigação |
| --- | --- |
| Testes instáveis (desempenho, navegador) bloqueiam PR bom e ensinam a ignorar a CI | Sem repetição automática que esconda falha; um teste instável é corrigido; os limites de p95 valem também na CI |
| CI lenta | Meta de 15 minutos e cache de dependências |
| Proteção da `main` trava uma correção urgente | Quem administra o repositório pode suspender a proteção, de forma explícita |
| Repositório público: PR de fora executa código na CI | Nenhum segredo exposto e permissão só de leitura |
