# PRD: F1-07 Perfil e tema

Funcionalidade F1-07 do roadmap (`docs/roadmap.md`, Fase 1), item 7 do "Escopo do MVP" do product brief (`docs/product-brief.md`). Depende da F1-01 e do FD-03.

## 1. Resumo executivo

- **Problema**: o membro não consegue dizer quem é, como falar com ele nem se está disponível; o Perfil só mostra o que a operação gravou. O tema segue o sistema operacional sem escolha.
- **Solução proposta**: o membro edita o próprio Perfil (nome, cargo, telefone, status com emoji e mensagem), sua presença aparece para todos, e ele escolhe o tema claro ou escuro.
- **Critérios de sucesso**: a F1-07 não move nenhuma métrica do product brief (seção "Objetivos e métricas de sucesso"). Ela cumpre os requisitos **Desempenho** e **Acessibilidade** da seção "Requisitos não funcionais e restrições".

## 2. Experiência do usuário e funcionamento

### Personas

- **Membro dono do Perfil**: mantém seus dados e controla sua presença e o tema.
- **Membro que procura alguém**: quer saber se a pessoa está disponível e como chamá-la.

### Fluxo do usuário

1. Pelo menu do usuário, o membro escolhe **Editar perfil**, que abre um diálogo.
2. Ele altera os campos e salva; os outros veem a mudança sem recarregar.
3. Pelo mesmo menu, marca-se como ausente ou volta ao automático.
4. Pelo botão de tema, alterna entre claro e escuro.

### Histórias de usuário e critérios de aceite

**H1. Como membro, quero editar meu Perfil, para os outros saberem quem sou.**

- Edita nome, cargo, telefone, emoji de status e mensagem de status. O nome é obrigatório (até 80 caracteres); cargo (até 80), telefone (até 30) e mensagem de status (até 100) são opcionais e podem ser apagados.
- O emoji é opcional, escolhido entre os sete do Figma (💬 🎧 📅 🍽️ 🏠 🌴 🤒); um clique no escolhido o retira. Emoji e mensagem são independentes.
- Os espaços nas pontas são removidos; campo inválido mostra o erro junto dele e nada é salvo.
- O @usuário e o e-mail não são editáveis.
- Ninguém edita o Perfil de outra pessoa, nem pela tela nem pela API.
- Cancelar descarta as alterações.

**H2. Como membro, quero ver as mudanças de Perfil sem recarregar.**

- Nome e status novos aparecem em até 1 s (p95) para quem está conectado, no Perfil, na lateral e nas mensagens carregadas; quem estava desconectado vê na reconexão.
- O emoji de status aparece ao lado do nome na lateral e no autor das mensagens, e no Perfil junto da mensagem de status.

**H3. Como membro, quero ver a presença das pessoas, para saber se esperar resposta.**

- A tela chama o estado online de **Disponível**.
- Online: há ao menos uma aba do chat conectada e a pessoa não se marcou como ausente. Ausente: nos demais casos.
- Fechar a última aba ou perder a conexão deixa a pessoa ausente depois de 30 s, para um recarregamento não piscar.
- Aparece no Perfil, na busca de pessoas, nas conversas diretas da lateral e no cabeçalho da conversa direta, em até 5 s depois da mudança (descontados os 30 s).
- A diferença entre online e ausente não depende só de cor.
- Não há detecção de inatividade.

**H4. Como membro, quero me marcar como ausente, para não parecer disponível.**

- Pelo menu do usuário, o membro escolhe **Definir como ausente** ou volta ao automático.
- A escolha vale em todos os navegadores dele e permanece depois de sair e entrar, até ele desfazer.

**H5. Como membro, quero escolher o tema claro ou escuro.**

- Sem escolha, o tema segue o do sistema operacional.
- A escolha vale para aquele navegador, permanece depois de recarregar, sair e entrar, e a página carrega já no tema escolhido, sem piscar.
- Vale também na tela "Entrar" e nas outras abas depois de recarregadas.

**H6. Como membro, quero fazer tudo pelo teclado.**

- Editar o Perfil, mudar a presença e o tema funcionam por teclado; a interface atinge 100 de Acessibilidade no Lighthouse nos dois temas.

### O que não é objetivo

- Foto de perfil, emoji fora da lista, prazo no status, estados além de online e ausente.
- Detecção de inatividade e "não perturbe".
- Trocar @usuário ou e-mail (operação).
- Tema gravado na conta e botão para voltar a seguir o sistema.

## 3. Requisitos do sistema de IA

Não se aplica.

## 4. Riscos de produto

| Risco | Mitigação |
| --- | --- |
| Presença enganosa (aba aberta e pessoa longe) | O membro pode se marcar como ausente (H4); a limitação fica registrada |
| Ausência manual esquecida | O menu do usuário e o próprio avatar mostram o estado o tempo todo |
| Telefone, dado pessoal, visível a todo o workspace | Opcional, preenchido só pelo próprio membro, e apagável |
| Nome trocado para se passar por outra pessoa | O @usuário não muda e aparece no Perfil |
| Presença piscando em rede instável | Espera de 30 s antes de ficar ausente |
