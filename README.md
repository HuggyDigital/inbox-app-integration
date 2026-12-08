# Exemplo de integração com o Inbox

Este é um app de exemplo que demonstra, de ponta a ponta, o **protocolo de integrações do Inbox**. Ele roda dentro do painel do Inbox (em um `iframe` ou popup) e troca dados da conversa aberta por meio de `window.postMessage`.

A documentação do protocolo está em [`docs/integrations.md`](docs/integrations.md).

## O que este exemplo demonstra

| Recurso                               | Como testar                                                          |
| ------------------------------------- | -------------------------------------------------------------------- |
| Solicitar dados (`get`)               | Botões “Campos básicos”, “Todos os campos (\*)”, “Com custom fields” |
| Wildcard de campos (`*`)              | Botão “Todos os campos (\*)”                                         |
| Custom fields por token               | Botão “Com custom fields” (`cpf`, `plano`)                           |
| Erros de campo/custom field           | Botões “Campo inválido” e “Custom field inválido”                    |
| Ação `replace_writingbar_content`     | Botão “Inserir texto na mensagem”                                    |
| `liveUpdate` (atualização automática) | Troque de conversa no Inbox e observe os dados atualizando sozinhos  |

## Estrutura

```
src/
  main.ts          # bootstrap Vue
  App.vue          # UI e demonstração do fluxo
  integration.ts   # tipos do protocolo + cliente postMessage
```

**`integration.ts`** contém os tipos (`Field`, `ChatContext`, `InboxResponse`, `ErrorCode`, …) e as funções `requestChatContext`, `sendAction` e `onInboxMessage`. É o ponto de partida para copiar para um app real.

## Como rodar

```sh
cd packages/inbox/examples/integration
yarn
yarn dev
```

Para testar dentro do Inbox real:

1. Cadastre o app na plataforma com o `embeddedUrl` apontando para a URL do `yarn dev` (ex.: `http://localhost:5173`).
2. Abra o painel **Integrações** no Inbox (ícone de conector) e selecione o app.
3. Selecione uma conversa e use os botões do exemplo.

> O `embeddedUrl` é carregado em um `iframe`. Para desenvolvimento local, o Inbox precisa conseguir acessar a URL do `yarn dev` (HTTP local na mesma máquina).

## Como o protocolo funciona (resumo)

```
App (iframe)                              Inbox
     │  postMessage { type: 'get',          │
     │     payload: { fields, customFields } }  ──►
     │                                      │  resolve campos da conversa
     │  ◄──  { type: 'chat_context',        │
     │          companyId, payload }         │
     │                                      │
     │  postMessage { type: 'action',       │
     │     payload: { action: 'replace_writingbar_content', message } } ──►
     │                                      │  substitui o conteúdo da caixa
```

Detalhes completos em [`docs/integrations.md`](docs/integrations.md).
