---
status: aceita
---

# 0026 · Agentes como módulos do Serviço de agentes, com o estado de conexão no Banco do chat

Cada agente continua sendo um módulo do Serviço de agentes, e o catálogo (quais agentes existem, com nome, @usuário e descrição) fica no código dele, registrado na API do chat a cada subida. O estado "conectado" fica na linha do bot no Banco do chat. Assim, a API do chat, que é o único portão de escrita e a dona do WebSocket, publica a conexão para todos na hora, resolve a menção e recusa a ação de um agente desconectado sem janela, e um agente novo continua sem mexer no código do chat nem no BFF (objetivo b).

Descartadas: registro e estado no Banco dos agentes, com o BFF orquestrando evento, sugestão de menção e conferência a cada envio (ADR 0008; deixava a resposta escapar entre desconectar e gravar); um serviço por agente, registrado por endereço.
Custo aceito: o agente existe em dois lugares (módulo no Serviço de agentes e linha de bot no Banco do chat), mantidos em sincronia pelo registro na subida; a API do chat passa a saber quais agentes existem e quais estão conectados.
