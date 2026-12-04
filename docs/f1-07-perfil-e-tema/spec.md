# Spec: F1-07 Perfil e tema

Plano de implementação da F1-07 do roadmap (`docs/roadmap.md`, Fase 1). O quê e para quem está no
[PRD](prd.md); as regras e os mecanismos, no LLD (`docs/lld.md`), seções "Dados", "Interfaces",
"Estados e regras", "Cliente" e "Valores e configuração", e no design system, "Tema claro e escuro".

## Problema

O membro não consegue editar o próprio Perfil nem mostrar se está disponível, e o tema segue o
sistema operacional sem escolha.

## Solução

O membro edita nome, cargo, telefone, emoji e mensagem de status; a presença é calculada pela API a partir das conexões
abertas, com a marca manual de ausente por cima; e o tema escolhido fica num cookie do navegador. As
mudanças de Perfil e de presença chegam em tempo real.

## Histórias de usuário

1. Como membro, quero editar meu nome, cargo, telefone e status no diálogo "Editar perfil".
2. Como membro, quero apagar cargo, telefone, emoji e mensagem de status, e ver o emoji de cada um ao
   lado do nome.
3. Como membro, quero ver o erro junto do campo inválido, sem nada ser salvo.
4. Como membro, quero cancelar a edição sem alterar nada.
5. Como membro, quero que ninguém edite o Perfil de outra pessoa.
6. Como membro, quero que @usuário e e-mail não sejam editáveis.
7. Como membro, quero ver nome e status novos de alguém sem recarregar, no Perfil, na lateral e nas
   mensagens carregadas.
8. Como membro desconectado, quero ver a mudança na reconexão.
9. Como membro, quero ver quem está online no Perfil, na busca, nas conversas diretas e no cabeçalho
   da conversa direta.
10. Como membro, quero distinguir online de ausente sem depender de cor, inclusive no leitor de tela.
11. Como membro, quero que fechar a última aba me deixe ausente só depois de 30 s, para recarregar
    não piscar.
12. Como membro com várias abas, quero continuar online enquanto uma estiver conectada.
13. Como membro, quero me marcar como ausente pelo menu do usuário e voltar ao automático.
14. Como membro, quero que a ausência manual valha em todos os navegadores e sobreviva a sair e
    entrar.
15. Como membro que saiu ou teve a sessão encerrada, quero ficar ausente se não houver outra conexão.
16. Como membro, quero alternar entre tema claro e escuro.
17. Como membro, quero que, sem escolha, o tema siga o do sistema.
18. Como membro, quero que a página carregue já no tema escolhido, sem piscar.
19. Como membro, quero que a escolha sobreviva a recarregar, sair e entrar, e valha em "Entrar".
20. Como membro, quero fazer tudo pelo teclado.

## Decisões de implementação

**Design.** Os frames já existem no Figma (`docs/design-system.md`), na página Telas: "Diálogos /
Editar perfil" (`26:38120`, `26:38947`, `26:39774` e `26:40602`), "Casca / Menu do usuário /
Disponível" e "Ausente" (`25:25749` e `25:26689`), as seções "Status" (`144:37189`) e "Presença"
(`145:41207`) e o `ThemeToggle` no trilho. O Perfil continua sendo a página da F1-03 ("Pessoas /
Perfil"); o painel lateral, a hora local e o contato por e-mail do "Painel de perfil" não entram.

**Modelo de dados.** A pessoa ganha o emoji de status (opcional) e a marca "ausente manual" (padrão
falso). Cargo, telefone e mensagem de status já existem.

**API do chat**

- `PUT /v1/eu/perfil`: nome, cargo, telefone, emoji e mensagem de status, aparados; vazio apaga o
  opcional. O emoji é um da `lista de emojis de status` ou vazio. Erro: `dados_invalidos` (400).
- O emoji passa a vir no Perfil, na busca de pessoas, nas conversas diretas e no autor das mensagens
  (campo opcional no schema da mensagem, para repor evento antigo sem erro).
- `PUT /v1/eu/presenca`: a marca manual. `GET /v1/eu` passa a trazer o próprio Perfil e a marca.
- **Presença**, num serviço só: online quando a pessoa tem conexão em tempo real aberta (ou fechada há
  menos que a `espera para ficar ausente`) e a marca manual está desligada. Calculada em memória,
  porque a API roda numa instância só (HLD, seção 6.2); ao reiniciar, quem reconecta volta a online.
  O relógio e a espera são injetáveis.
- `presenca` (`online` ou `ausente`) passa a vir na busca de pessoas, no Perfil e nas conversas
  diretas (na lista e na conversa, com o id da outra pessoa).
- **Eventos** (`chat-events`), para todos os membros, depois do commit:
  - `perfil_atualizado`: id, nome, @usuário, cargo, telefone, emoji e mensagem de status. Entra na
    reposição.
  - `presenca_alterada`: id e presença. Só ao vivo, como o `digitando`: o cliente relê ao reconectar,
    porque repor presença velha seria mentira. Só sai quando o valor muda.
- Salvar sem mudança não publica. Snapshot OpenAPI atualizado.

**`web`**

- Edição no diálogo "Editar perfil", aberto pelo menu do usuário, que também leva ao próprio Perfil,
  por Server Action (ADR 0024) e Zod. Os emojis são escolha única acessível por teclado.
- `perfil_atualizado` troca o nome e o emoji pelo id na lateral, no Perfil aberto, nas mensagens, citações e no
  avatar do trilho.
- Um armazenamento de presença no cliente, alimentado pelas leituras e por `presenca_alterada`, é a
  única fonte do `PresenceDot`; na reconexão, relê.
- **Tema:** cookie com `light` ou `dark`, legível pelo `web`, com validade de um ano; sem cookie, o
  `<html>` vai sem `data-theme`. O `ThemeToggle` fica no trilho. O requisito é carregar sem piscar.
  O design system pede a aplicação no servidor; a tarefa do tema confere na documentação do Next
  instalado como fazê-lo com Cache Components e, se isso tornar a casca inteira dinâmica, aplica por
  um script antes da primeira pintura e atualiza o design system, "Tema claro e escuro".

**Ordem sugerida:** tema (independente); edição do Perfil; Perfil em tempo real; presença
automática; presença manual; fechamento.

**Valores de regra novos** (dono: LLD, "Valores e configuração")

| Nome | Valor |
| --- | --- |
| Tamanho do nome | 1 a 80 caracteres |
| Tamanho do cargo | Até 80 |
| Tamanho do telefone | Até 30 |
| Tamanho da mensagem de status | Até 100 |
| Lista de emojis de status | 💬 🎧 📅 🍽️ 🏠 🌴 🤒 |
| Espera para ficar ausente | 30 segundos sem conexão |
| Validade da escolha de tema | 1 ano |

**Documentos no mesmo PR:** LLD ("Dados", "Interfaces", "Estados e regras" com a subseção de
presença, "Cliente", "Valores e configuração" e "Questões em aberto"), design system ("Tema claro e
escuro", onde a escolha é gravada), HLD (seção 6.2, presença só ao vivo) e roadmap.

## Decisões de teste

1. **E2E da `chat-api`** (ponto principal): validação e limites do Perfil; só o próprio; eventos para
   todos; nada publicado sem mudança; presença com uma e várias conexões, espera (com valor curto no
   teste), reconexão dentro da espera sem evento, marca manual, sessão encerrada; `presenca_alterada`
   fora da reposição; p95 ≤ 1 s de salvar ao evento; rotas sem sessão; migração.
2. **Vitest e Testing Library no `web`**: formulário, aplicação dos eventos, `PresenceDot` com nome
   acessível, menu de presença, `ThemeToggle` e cookie.
3. **Playwright** com dois membros: editar e o outro ver; fechar a aba e o outro ver ausente; marcar
   ausente; tema que persiste ao recarregar; teclado e axe nos dois temas.

À mão, no PR: ausência de piscada, Lighthouse 100 de Acessibilidade e validação visual.

## Fora do escopo

O "O que não é objetivo" do PRD, e presença entre várias instâncias da API.

## Notas

- Pode ser feita em paralelo com a F1-06; as duas mexem no trilho e no `chat-events`, sem decisão em
  comum. O conflito de texto se resolve na integração.
