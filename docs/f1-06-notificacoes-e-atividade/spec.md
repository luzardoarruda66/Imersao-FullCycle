# Spec: F1-06 Notificações e Atividade

Plano de implementação da F1-06 do roadmap (`docs/roadmap.md`, Fase 1). O quê e para quem está no
[PRD](prd.md); as regras e os mecanismos, no LLD (`docs/lld.md`), seções "Concorrência e
idempotência", "Transações", "Dados", "Interfaces", "Cliente" e "Valores e configuração".

## Problema

O membro só descobre que falaram com ele se estiver olhando a lateral. Menções e mensagens diretas se
perdem no volume, e não há um lugar que as reúna.

## Solução

Cada menção e cada mensagem de conversa direta cria uma notificação na mesma transação da mensagem
(HLD, seção 7). Ela chega em tempo real, aparece como alerta na tela e, se o membro ligar, como
notificação do navegador. A tela Atividade tem as abas Todas, Menções, Mensagens diretas e Tarefas
(vazia até a F1-10) e o botão de marcar tudo como lido, o trilho mostra o total de não lidas, e o clique leva à mensagem.

## Histórias de usuário

1. Como membro, quero ser notificado quando me mencionam num canal, para não perder o que é comigo.
2. Como membro, quero ser notificado de cada mensagem que me escrevem numa conversa direta.
3. Como membro, quero uma notificação só quando a mensagem direta também me menciona, para não contar
   duas vezes.
4. Como membro, quero ver essa notificação nas abas Menções e Mensagens diretas, para achá-la pelos
   dois caminhos.
5. Como membro, quero não ser notificado do que eu mesmo escrevo.
6. Como membro mencionado numa edição que ainda não li a mensagem, quero ser notificado.
7. Como membro que já leu a mensagem, quero não ser notificado de menção acrescentada depois.
8. Como membro, quero que o reenvio da mesma mensagem não duplique a notificação.
9. Como membro, quero que só quem participa da conversa seja notificado.
10. Como membro, quero que nada seja notificado retroativamente na entrega da funcionalidade.
11. Como membro com o chat aberto, quero um alerta na tela com autor, conversa e trecho.
12. Como membro, quero não receber alerta da conversa que estou vendo.
13. Como membro, quero clicar no alerta e cair na mensagem.
14. Como membro, quero ligar a notificação do navegador, e só então ser perguntado pela permissão.
15. Como membro, quero que a escolha valha para aquele navegador e possa ser desligada.
16. Como membro que negou a permissão, quero ler como liberá-la.
17. Como membro com todas as abas escondidas, quero uma notificação do navegador só, mesmo com várias
    abas abertas.
18. Como membro, quero clicar na notificação do navegador e voltar ao chat na mensagem.
19. Como membro, quero ver no trilho quantas notificações não li, com `99+` acima de 99.
20. Como membro, quero a tela Atividade com as abas Todas, Menções, Mensagens diretas e Tarefas, com
    as não lidas de cada uma, da mais recente à mais antiga.
21. Como membro, quero ver mais itens ao chegar ao fim da lista.
22. Como membro, quero distinguir as não lidas por mais do que a cor.
23. Como membro, quero ver notificação nova aparecer em Atividade sem recarregar.
24. Como membro, quero estados de carregando, vazio e erro em cada aba.
25. Como membro, quero que a notificação fique lida quando leio a conversa até a mensagem.
26. Como membro, quero que clicar na notificação a marque como lida.
27. Como membro com várias abas, quero que a leitura valha em todas.
28. Como membro, quero que mensagem apagada leve a notificação embora e o total desça.
29. Como membro, quero que menção tirada numa edição remova a notificação do canal.
30. Como membro, quero que, na conversa direta, tirar a menção mantenha a notificação da mensagem.
31. Como membro, quero ver o trecho atualizado depois de uma edição.
32. Como membro, quero que o texto apagado não volte pela reposição depois de uma queda.
33. Como membro que ficou desconectado, quero receber as notificações na reconexão.
34. Como membro, quero cair na mensagem mesmo que ela esteja muito atrás no histórico.
35. Como membro, quero fazer tudo pelo teclado, com o alerta anunciado ao leitor de tela.
36. Como membro, quero marcar tudo como lido de uma vez, em todas as minhas abas, sem mexer nas não
    lidas das conversas.
37. Como pessoa que desenvolve a F1-10, quero que a notificação aceite um tipo novo (tarefa) sem
    refazer a tabela nem a tela.

## Decisões de implementação

**Design.** Os frames já existem no Figma (`docs/design-system.md`), na página Telas: seção
"Atividade" (`25:14930`), "Portas / Toast de atividade" (`19:3399`), "Casca / Rail / Atividade ativa"
(`25:24898`) e "Casca / Menu do usuário" nos estados de notificação (`25:27634`, `25:28538`,
`25:29478` e `25:30422`). O que é de agente (a seção da lateral) fica de fora. Frame que faltar num
dos temas sai pelo modo da variável `Semantic`.

**Modelo de dados (Banco do chat)**

- Tabela de notificações, uma linha por (pessoa, mensagem), única na dupla: marcas "é menção" e "é
  conversa direta", momento da leitura (vazio = não lida) e momento de criação; removida com a pessoa
  e com a mensagem. Ids em UUID v7 (ADR 0022). Não guarda texto: o trecho é montado na leitura, a
  partir do texto atual, com o `tamanho do trecho da citação`.
- A F1-10 acrescenta a origem "tarefa"; o desenho não deve exigir mensagem como única origem no
  contrato da API, que traz o campo `tipo` desde já (`mensagem`).

**API do chat**

- **Criação** na transação da mensagem, com a mesma resolução de menções da F1-05. Conversa direta:
  notifica o outro participante. O reenvio idempotente não cria nem publica.
- **Edição:** menção que entra cria a notificação (ou marca "é menção" na existente) só para quem
  ainda não leu a mensagem; menção que sai remove a notificação, ou só a marca quando é conversa
  direta. Quem continua mencionado recebe o trecho novo.
- **Exclusão:** remove as notificações da mensagem.
- **Leitura da conversa** (F1-04): marca como lidas, na mesma transação, as notificações de mensagens
  até a nova posição.
- **Rotas**, todas com sessão e só sobre as notificações de quem pede:
  - `GET /v1/notificacoes?aba=todas|mencoes|diretas&antes=`: página por âncora, da mais recente à mais
    antiga, com `tem_mais`;
  - `GET /v1/notificacoes/nao-lidas`: as não lidas, no total e por aba;
  - `POST /v1/notificacoes/leitura`: marca todas as que existem até a mais recente que o cliente
    informa, para a que chega durante o pedido continuar não lida; repetir é sucesso sem efeito. Não
    toca o estado de leitura das conversas;
  - `POST /v1/notificacoes/:id/leitura`: marca uma; repetir é sucesso sem efeito.
  - Notificação de outra pessoa ou inexistente: `notificacao_inexistente` (404).
- Cada item: id, `tipo`, `mencao`, `direta`, conversa (id, tipo e nome), id da mensagem, autor,
  trecho, momento e `lida`.
- **Eventos** (`chat-events`), depois do commit (ADR 0025), todos com as não lidas da pessoa, no total
  e por aba:
  `notificacao_criada` (o item), `notificacao_atualizada` (o item), `notificacao_removida` (id) e
  `notificacoes_lidas` (os ids, ou o limite "até esta" quando é marcar tudo). Entram na reposição. A exclusão e a edição reescrevem o trecho nos
  eventos guardados, como a F1-05 faz com o texto.
- Snapshot OpenAPI e catálogo de erros atualizados.

**`web`**

- Rota `/atividade`, com as quatro abas; a aba fica na URL, e sem ela vale Todas. Listas e total em SWR, atualizados pelos
  eventos, pelo BFF (`GET /api/notificacoes` e `GET /api/notificacoes/nao-lidas`). Marcar como lida e
  marcar tudo são Server Actions (ADR 0024).
- O trilho ganha o item Atividade com o `CountBadge`.
- **Destino da notificação:** `/conversas/:id?mensagem=:mensagemId`. O painel usa o mesmo caminho do
  clique na citação (F1-05): rola até a mensagem ou carrega o histórico até achá-la, destaca e foca.
  Se ela não existir mais, avisa.
- **Alerta:** toast do Sonner, com o botão Abrir, em toda aba visível que não esteja com a conversa aberta e visível.
- **Notificação do navegador:** a opção fica no menu do usuário (ativar, ligadas, bloqueadas e sem
  suporte), gravada no navegador. Um módulo sem
  tela, na casca, dispara a partir de `notificacao_criada` só quando nenhuma aba do chat está visível;
  as abas combinam entre si no navegador, e a `tag` da notificação é o id dela, para sair uma só.
  A API do navegador e a combinação entre abas ficam atrás de uma interface injetável, para teste.
- Evento reposto depois de uma queda atualiza lista e total, mas não gera alerta de notificação já
  lida.

**Ordem sugerida:** notificação criada e listada (canal e direta); trilho e tempo real;
destino na mensagem; leitura; edição e exclusão; alerta; notificação do navegador; fechamento.

**Valores de regra novos** (dono: LLD, "Valores e configuração")

| Nome | Valor |
| --- | --- |
| Tamanho da página de Atividade | 50 notificações |

**Documentos no mesmo PR:** LLD ("Dados", "Concorrência e idempotência", "Interfaces", "Cliente",
"Valores e configuração" e "Questões em aberto", onde se resolve a remoção da notificação) e roadmap.

## Decisões de teste

Um bom teste prova o que se vê de fora: a resposta da API, o que o cliente Socket.IO recebe, o que a
tela mostra.

1. **E2E da `chat-api`** (ponto principal), HTTP e Socket.IO de verdade, como na F1-05: criação em
   canal e direta, uma por mensagem, autor fora, reenvio; participação (quem não participa nunca
   recebe); edição que acrescenta e tira menção, lida e não lida; exclusão; leitura da conversa e de
   uma notificação e marcar tudo (inclusive com uma chegando no meio), total nunca negativo;
   contagem e paginação por aba; acesso a notificação alheia e rotas sem
   sessão; reposição sem texto apagado; p95 ≤ 1 s do envio ao `notificacao_criada`, com a carga da
   F1-04; migração em banco com mensagens (nada para trás).
2. **Vitest e Testing Library no `web`**, com o socket falso: lista e total pelos eventos, estados
   das abas, destaque de não lida, alerta presente e ausente, opção do navegador (concedida, negada,
   desligada), uma notificação só com várias abas (interface falsa), destino na mensagem.
3. **Playwright** (`./scripts/e2e.sh`) com dois membros: menção gera alerta e total; clique leva à
   mensagem; ler zera; apagar remove; fluxo por teclado com axe.

À mão, no PR: notificação do navegador real, Lighthouse 100 de Acessibilidade e validação visual nos
dois temas.

## Fora do escopo

O "O que não é objetivo" do PRD. Além disso: rota que devolve o histórico em torno de uma mensagem;
tabela de saída para os eventos (ADR 0025); mais de uma instância da API.

## Notas

- A F1-05 precisa estar fechada antes do início (issue #91).
- A versão bloqueada de mensagem com dados de negócio na notificação entra com a F1-11 (ADR 0020).
