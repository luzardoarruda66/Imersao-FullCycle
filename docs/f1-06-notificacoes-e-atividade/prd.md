# PRD: F1-06 Notificações e Atividade

Funcionalidade F1-06 do roadmap (`docs/roadmap.md`, Fase 1), item 6 do "Escopo do MVP" do product brief (`docs/product-brief.md`). Depende da F1-05.

## 1. Resumo executivo

- **Problema**: o membro só descobre que falaram com ele se estiver olhando a lateral. Menções e mensagens diretas se perdem no volume, e não há um lugar que as reúna.
- **Solução proposta**: cada menção e cada mensagem numa conversa direta gera uma notificação, com alerta na tela e, se o membro ligar, notificação do navegador. A tela Atividade reúne Todas, Menções, Mensagens diretas e Tarefas, como no Figma, e o clique leva direto à mensagem.
- **Critérios de sucesso**: a F1-06 não move sozinha nenhuma métrica do product brief (seção "Objetivos e métricas de sucesso"). Ela cumpre os requisitos **Desempenho** (notificação em tempo real, critério do FD-03, `docs/fd-03-tempo-real/prd.md`, H6) e **Acessibilidade** da seção "Requisitos não funcionais e restrições". É pré-requisito da F1-10, de que depende **Tarefas delegadas concluídas**.

## 2. Experiência do usuário e funcionamento

### Personas

- **Membro notificado**: precisa saber que falaram com ele e chegar à mensagem sem procurar.
- **Membro ocupado**: está em outra aba ou aplicativo e quer ser avisado, se tiver pedido.

### Fluxo do usuário

1. Alguém menciona o membro ou escreve a ele numa conversa direta.
2. Se ele está no chat e fora daquela conversa, aparece um alerta na tela; o contador de Atividade na barra lateral sobe.
3. Se ele ligou, pelo menu do usuário, a notificação do navegador e a aba está escondida, o navegador o avisa.
4. Ele clica no alerta, na notificação do navegador ou no item de Atividade e cai na mensagem, destacada.

### Histórias de usuário e critérios de aceite

**H1. Como membro, quero ser notificado de menções e de mensagens diretas, para não perder o que é comigo.**

- Geram notificação: menção ao membro em qualquer conversa e mensagem de outra pessoa numa conversa direta com ele.
- Uma mensagem gera no máximo uma notificação por pessoa. Menção dentro de conversa direta aparece em Menções e em Mensagens diretas e conta uma vez.
- Mensagem própria e menção a si mesmo não notificam.
- Menção acrescentada numa edição notifica a pessoa nova, se ela ainda não leu a mensagem.
- Só existe notificação de mensagem posterior à entrega da F1-06; nada é preenchido para trás.

**H2. Como membro com o chat aberto, quero um alerta na tela, para saber na hora.**

- O alerta mostra o autor, a conversa, o trecho (até 140 caracteres) e o botão **Abrir**, em até 1 s (p95) depois do envio.
- Não há alerta quando a conversa da mensagem está aberta e visível.
- Clicar no alerta leva à mensagem.

**H3. Como membro, quero ligar a notificação do navegador, para ser avisado quando estou em outra aba.**

- Vem desligada e é ligada ou desligada pelo menu do usuário. A permissão do navegador só é pedida quando o membro liga a opção.
- A escolha vale para aquele navegador.
- Ligada, a notificação sai só quando nenhuma aba do chat está visível, e uma vez só, mesmo com várias abas abertas.
- Ela mostra o autor, a conversa e o trecho; clicar foca o chat e abre a mensagem.
- Se o navegador negar a permissão, o menu mostra que as notificações estão bloqueadas e explica como liberar; em navegador sem suporte, o menu diz isso.
- Com o chat fechado em todas as abas, não há notificação.

**H4. Como membro, quero a tela Atividade, para rever o que me notificaram.**

- Abas **Todas** (a inicial), **Menções**, **Mensagens diretas** e **Tarefas**, da mais recente para a mais antiga, carregadas em páginas.
- Cada aba mostra quantas não lidas tem.
- Cada item mostra autor, conversa, trecho e horário; as não lidas têm destaque que não depende só de cor.
- A barra lateral mostra quantas notificações não lidas há, com `99+` acima de 99.
- A aba Tarefas mostra o estado vazio até a F1-10.
- Notificação nova aparece na lista sem recarregar.
- Cada aba tem estados de carregando, vazio e erro.

**H5. Como membro, quero cair na mensagem ao clicar, para responder com contexto.**

- O clique abre a conversa posicionada na mensagem, destacada, mesmo que ela esteja além das páginas já carregadas do histórico.

**H6. Como membro, quero que a notificação seja marcada como lida quando eu vejo a mensagem, para o contador ser confiável.**

- Fica lida quando o membro lê a conversa até a mensagem (regra de leitura da F1-04) ou clica na notificação.
- A mudança vale em todas as abas do membro, sem recarregar.

**H7. Como membro, quero marcar tudo como lido de uma vez, para zerar o que já sei.**

- O botão **Marcar tudo como lido** marca todas as notificações do membro, de qualquer aba, em todas as abas do navegador dele.
- Fica desabilitado quando não há não lida e enquanto a marcação está em andamento; se falhar, um aviso aparece e nada muda.
- Não altera as não lidas nem as menções das conversas na barra lateral.

**H8. Como membro, não quero notificação de algo que foi retirado.**

- Mensagem apagada, ou menção tirada numa edição, remove a notificação, e o contador desce, nunca abaixo de zero.
- Mensagem editada atualiza o trecho em Atividade.
- Numa conversa direta, tirar a menção na edição mantém a notificação de mensagem direta.

**H9. Como membro, quero usar tudo pelo teclado.**

- Abrir Atividade, trocar de aba, abrir um item, marcar tudo como lido, ligar a notificação do navegador e acionar o alerta funcionam por teclado; o alerta é anunciado a leitor de tela.

### O que não é objetivo

- Tarefas e a notificação de tarefa: F1-10.
- Notificação com o chat fechado (push), e-mail e som.
- Silenciar conversa, não perturbe e preferências por tipo.
- Notificação de convite para canal ou de mensagem de canal sem menção.
- Prazo de retenção das notificações: no MVP não expiram.

## 3. Requisitos do sistema de IA

Não se aplica. Respostas de agente passam a notificar quando os agentes existirem.

## 4. Riscos de produto

| Risco | Mitigação |
| --- | --- |
| Excesso de alertas faz o membro ignorá-los | Só menção e DM; sem alerta com a conversa visível; navegador desligado por padrão |
| Trecho da mensagem exposto na tela do sistema operacional | Só com a notificação do navegador ligada pelo próprio membro |
| Contador divergir ao ler, editar ou apagar | Critérios de H6, H7 e H8; nunca negativo |
| Conteúdo de dados de negócio vazar pela notificação (a partir da F1-11) | Quem não tem permissão de dados recebe a versão bloqueada também na notificação (`docs/hld.md`, objetivos) |
| Várias abas repetirem o aviso | H3: uma vez só |
