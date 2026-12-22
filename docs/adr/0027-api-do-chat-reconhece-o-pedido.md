---
status: aceita
---

# 0027 · A API do chat reconhece o pedido, e o BFF o dispara

Ao gravar a mensagem, a API do chat reconhece a menção a um agente conectado e cria o pedido na mesma transação (ADR 0011), e devolve os pedidos ao BFF, que chama o Serviço de agentes sem esperar a resposta. Assim, o reconhecimento usa o estado de conexão que já mora no Banco do chat (ADR 0026), e o chat continua sem chamar os agentes.

Descartadas: o BFF reconhecer a menção consultando o registro (ADR 0009); a API do chat disparar o agente ao gravar a mensagem.
Custo aceito: só o caminho pelo BFF dispara agentes; um pedido que o BFF não conseguiu disparar fica aberto até o BFF o recusar ou ele expirar.
