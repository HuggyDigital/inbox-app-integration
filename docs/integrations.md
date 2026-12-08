# Integrações com o Inbox

Este guia explica como criar um app que roda dentro do Inbox, lê dados da conversa aberta e envia comandos para o Inbox.

O app de exemplo desta pasta (`examples/integration`) implementa tudo o que está descrito aqui. O código do lado do Inbox fica em `packages/inbox/src/managers/integration_manager.ts`.

## Sumário

- [Visão geral](#visão-geral)
- [Configuração do app](#configuração-do-app)
- [Como o Inbox carrega o app](#como-o-inbox-carrega-o-app)
- [Protocolo de mensagens](#protocolo-de-mensagens)
- [Solicitar dados (`get`)](#solicitar-dados-get)
- [Dados disponíveis](#dados-disponíveis)
- [Custom fields](#custom-fields)
- [Enviar ações (`action`)](#enviar-ações-action)
- [Receber respostas](#receber-respostas)
- [Erros](#erros)
- [Atualização automática](#atualização-automática)
- [Modo popup](#modo-popup)
- [Segurança](#segurança)
- [Exemplo mínimo](#exemplo-mínimo)
- [Desenvolvimento e testes](#desenvolvimento-e-testes)
- [Comportamentos atuais e limitações](#comportamentos-atuais-e-limitações)

## Visão geral

Uma integração é uma página web comum (qualquer framework, ou HTML puro) que o Inbox abre em um `iframe` no painel lateral de apps. O app e o Inbox se comunicam com [`window.postMessage`](https://developer.mozilla.org/pt-BR/docs/Web/API/Window/postMessage):

```
App (iframe)                                   Inbox
     │                                            │
     │  { type: 'get', payload: {...} }       ──► │  lê os dados da conversa aberta
     │  ◄── { type: 'chat_context', ... }         │
     │                                            │
     │  { type: 'action', payload: {...} }    ──► │  executa a ação (ex.: escrever na caixa de mensagem)
     │  ◄── { type: 'integration_error', ... }    │  (só em caso de erro)
```

O app não precisa de SDK nem de token para falar com o Inbox. Toda a comunicação acontece no navegador do agente, e o app recebe somente os dados que pedir.

## Configuração do app

### 1. Cadastro na plataforma

Cadastre o app em **Configurações > Desenvolvedores > Apps**:

- Produção: `https://huggy.app/panel/config/developers/apps/`
- Desenvolvimento: `https://huggy.dev/panel/config/developers/apps/`

O link **Gerenciar apps**, no rodapé do painel de apps do Inbox, abre essa mesma página (o link só aparece para usuários com permissão de gerenciar conversas).

O Inbox busca os apps da empresa em `GET /apps/mine?render=inbox`. Destes, ele usa os campos abaixo:

| Campo            | Obrigatório | Uso no Inbox                                                                                         |
| ---------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `embeddedUrl`    | Sim         | URL carregada no `iframe`. Apps sem `embeddedUrl` não aparecem no Inbox.                             |
| `renderEmbedded` | Sim         | Deve ser `inbox` para o app ser retornado na listagem do Inbox.                                      |
| `name`           | Sim         | Nome exibido na lista de apps e no título do painel. As iniciais viram o ícone quando não há imagem. |
| `description`    | Não         | Texto exibido na lista de apps. Também é usado na busca.                                             |
| `cover`          | Não         | Imagem exibida na lista de apps. Tem prioridade sobre `icon`.                                        |
| `icon`           | Não         | Imagem exibida na lista de apps (quando não há `cover`) e no botão do app fixado na barra lateral.   |

Imagens cuja URL contém `favicon.ico` são ignoradas e o Inbox exibe a inicial do nome no lugar.

### 2. Hospedagem

O endereço de `embeddedUrl` precisa:

- Usar **HTTPS** em produção. O Inbox roda em HTTPS e o navegador bloqueia `iframe` HTTP (exceto `http://localhost` durante o desenvolvimento).
- **Permitir ser exibido em `iframe`** pelo domínio do Inbox. Não envie `X-Frame-Options: DENY`/`SAMEORIGIN`; se usar CSP, inclua o domínio do Inbox em `frame-ancestors`.
- **Manter a mesma origem** do `embeddedUrl`. O Inbox só aceita mensagens vindas da origem (protocolo + domínio + porta) do `embeddedUrl`. Se o app redirecionar para outro domínio (por exemplo, numa tela de login), as mensagens enviadas de lá são ignoradas.

O `iframe` não usa o atributo `sandbox`, então scripts, formulários, cookies e `localStorage` funcionam normalmente (respeitando as regras de cookies de terceiros do navegador).

### 3. Habilitar no Inbox

O agente abre o app pelo botão **Seus apps** na barra lateral direita do Inbox. Na lista, ele pode **fixar** o app; apps fixados ganham um botão próprio na barra lateral. A fixação é salva por agente e por empresa.

A seção inteira de apps pode ser desligada pela configuração de layout `appPanel.integrations` do Inbox.

## Como o Inbox carrega o app

1. O agente seleciona o app. O Inbox abre o painel lateral com um `iframe` apontando para o `embeddedUrl`.
2. O app carrega e envia uma mensagem `get` dizendo quais dados quer receber.
3. Se houver uma conversa aberta, o Inbox responde na hora com `chat_context`. Se não houver, o pedido fica guardado e a resposta chega quando o agente abrir uma conversa.
4. Sempre que o agente troca de conversa, ou a conversa aberta é atualizada, o Inbox reenvia `chat_context` com o último pedido `get` (veja [Atualização automática](#atualização-automática)).
5. O agente pode clicar em **Expandir** para abrir o app em uma janela popup (veja [Modo popup](#modo-popup)).

O app pode ser aberto sem nenhuma conversa selecionada. Trate esse estado na interface (por exemplo, "Selecione uma conversa").

## Protocolo de mensagens

Todas as mensagens são objetos JavaScript enviados com `postMessage`. O app sempre envia para `window.parent`, tanto no painel lateral quanto no popup.

| Direção     | `type`              | Para quê                           |
| ----------- | ------------------- | ---------------------------------- |
| App → Inbox | `get`               | Pedir dados da conversa aberta     |
| App → Inbox | `action`            | Pedir que o Inbox execute uma ação |
| Inbox → App | `chat_context`      | Dados da conversa                  |
| Inbox → App | `integration_error` | Erro ao processar um pedido        |

## Solicitar dados (`get`)

```js
window.parent.postMessage(
  {
    type: 'get',
    payload: {
      fields: ['contactName', 'chatId', 'tags'],
      customFields: ['cpf', 'plano'], // opcional
    },
  },
  '*'
)
```

| Campo do payload | Tipo       | Descrição                                                                                                   |
| ---------------- | ---------- | ----------------------------------------------------------------------------------------------------------- |
| `fields`         | `string[]` | Campos padrão desejados (veja [Dados disponíveis](#dados-disponíveis)). Use `['*']` para todos.             |
| `customFields`   | `string[]` | Opcional. Tokens dos custom fields desejados, ou `['*']` para todos (veja [Custom fields](#custom-fields)). |

Regras:

- Cada `get` **substitui** o pedido anterior. O Inbox guarda só o último pedido e é ele que é reenviado nas atualizações automáticas. Se o app precisa de campos diferentes em momentos diferentes, peça todos de uma vez ou envie um novo `get` com a lista completa.
- `fields` não pode ser vazio. Com `fields: []` o Inbox não envia atualizações automáticas.
- Peça só o que o app usa. Isso reduz o tráfego e a exposição de dados do contato.

## Dados disponíveis

| Campo               | Tipo             | Origem                                                                |
| ------------------- | ---------------- | --------------------------------------------------------------------- |
| `contactName`       | `string`         | Nome do contato                                                       |
| `contactId`         | `number`         | ID do contato                                                         |
| `contactPhone`      | `string \| null` | Telefone do contato. Usa o telefone fixo e, se não houver, o celular. |
| `chatId`            | `number`         | ID da conversa                                                        |
| `createdAt`         | `string`         | Data de criação da conversa, no formato retornado pela API do Huggy   |
| `updatedAt`         | `string`         | Data da última atualização da conversa                                |
| `closedAt`          | `string \| null` | Data de encerramento. `null` se a conversa está aberta.               |
| `tags`              | `string[]`       | Etiquetas da conversa                                                 |
| `department`        | `string`         | Nome do departamento da conversa                                      |
| `writingBarContent` | `string`         | Texto digitado no momento na caixa de mensagem do agente              |
| `customFields`      | `object`         | Só aparece se `customFields` foi pedido (veja abaixo)                 |

Qualquer campo pode chegar como `undefined` quando o dado não existe (por exemplo, conversa sem departamento). Em JSON, campos `undefined` simplesmente não aparecem no objeto.

### Wildcard `*`

`fields: ['*']` devolve `contactName`, `contactId`, `contactPhone`, `chatId`, `createdAt`, `updatedAt`, `closedAt`, `tags` e `department`.

`writingBarContent` **não** entra no `*`. Para lê-lo, peça o campo pelo nome. Quando `*` está na lista, os outros nomes são ignorados, então não é possível combinar `*` com `writingBarContent` no mesmo pedido:

```js
// Não traz writingBarContent
{
  fields: ['*', 'writingBarContent']
}

// Traz writingBarContent
{
  fields: ['contactName', 'chatId', 'writingBarContent']
}
```

`writingBarContent` volta como string vazia se a caixa de mensagem não estiver na tela.

## Custom fields

Custom fields são campos personalizados configurados pela empresa, identificados por um **token** (por exemplo `cpf`). O Inbox procura cada token tanto nos custom fields do **contato** quanto nos da **conversa** e devolve os valores separados por origem:

```js
{
  type: 'chat_context',
  companyId: 123,
  payload: {
    contactName: 'Maria',
    customFields: {
      contact: { cpf: '000.000.000-00' }, // custom fields do contato
      chat: { plano: 'premium' },         // custom fields da conversa
    },
  },
}
```

- `customFields: ['*']` devolve todos os custom fields do contato e da conversa.
- Um mesmo token pode aparecer em `contact` e em `chat`, se existir nos dois.
- Os valores chegam como string, do jeito que estão salvos.
- Se `customFields` não for enviado, ou for `[]`, a chave `customFields` não aparece na resposta.

## Enviar ações (`action`)

```js
window.parent.postMessage(
  {
    type: 'action',
    payload: {
      action: 'replace_writingbar_content',
      message: 'Olá! Seu pedido foi enviado.',
    },
  },
  '*'
)
```

Ações disponíveis:

| `action`                     | Payload           | Efeito                                                                                                                        |
| ---------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `replace_writingbar_content` | `message: string` | Escreve `message` na caixa de mensagem do agente e coloca o foco nela. A mensagem **não** é enviada; o agente revisa e envia. |

Detalhes:

- O Inbox não confirma ações que deram certo. Só há resposta em caso de erro (`integration_error`).
- A ação só tem efeito se a caixa de mensagem estiver na tela (conversa aberta).
- Apesar do nome, hoje o texto é inserido na posição do cursor e não apaga o que o agente já tinha digitado. Se o app precisa do texto atual, leia `writingBarContent` antes.

## Receber respostas

```js
window.addEventListener('message', (event) => {
  // Veja a seção Segurança sobre validar event.origin
  const data = event.data
  if (!data || typeof data !== 'object') return

  if (data.type === 'chat_context') {
    console.log('Empresa', data.companyId)
    console.log('Conversa', data.payload)
  }

  if (data.type === 'integration_error') {
    console.error(data.error.code, data.error.description)
  }
})
```

Formato das respostas:

```ts
type InboxResponse =
  | { type: 'chat_context'; companyId: number; payload: ChatContext }
  | { type: 'integration_error'; companyId: number; error: { code: number; description: string } }
```

`companyId` é o ID da empresa do agente logado. Use-o para separar dados quando o app atende várias empresas.

As respostas são assíncronas e não carregam um ID de pedido. Para saber a que um `chat_context` se refere, compare `payload.chatId` com o estado atual do app.

## Erros

| Código | Constante                | Quando acontece                                                  | O que o app recebe                                                                |
| ------ | ------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `1001` | `FIELD_NOT_FOUND`        | Um nome em `fields` não existe                                   | Só o erro. Nenhum `chat_context` é enviado para esse pedido.                      |
| `1002` | `CHAT_LOAD_FAILED`       | Reservado. O Inbox ainda não envia esse código.                  | -                                                                                 |
| `1003` | `CUSTOM_FIELD_NOT_FOUND` | Um token em `customFields` não existe no contato nem na conversa | O erro e, em seguida, um `chat_context` com os campos padrão, sem `customFields`. |
| `2001` | `UNKNOWN_ACTION`         | O `action` enviado não existe                                    | Só o erro                                                                         |

O texto de `description` está em português e inclui o campo, token ou ação que causou o erro, por exemplo `Campo não encontrado: campoInexistente`. Use `code` para tratar o erro no código e `description` apenas para log.

Como o pedido com erro continua guardado, o mesmo erro volta a cada troca de conversa até o app enviar um `get` válido.

Custom fields variam de empresa para empresa e de contato para contato. Se o app depende de um token que pode não existir, prefira pedir `customFields: ['*']` e procurar o token na resposta, em vez de tratar o erro `1003`.

## Atualização automática

Depois do primeiro `get`, o Inbox reenvia `chat_context` (com os mesmos `fields` e `customFields`) quando:

- o agente seleciona outra conversa;
- a conversa aberta é atualizada (novas etiquetas, troca de departamento, encerramento etc.).

O app não precisa fazer polling. Basta tratar cada `chat_context` como o estado mais recente da conversa. As atualizações podem chegar repetidas com os mesmos dados, então a interface deve aceitar a mesma resposta mais de uma vez sem efeitos colaterais.

`writingBarContent` não dispara atualização quando o agente digita. O valor só é lido no momento em que o Inbox monta a resposta, então peça de novo (`get`) quando precisar do texto atual.

## Modo popup

Quando o agente clica em **Expandir**, o Inbox abre uma janela popup (800×600) com o app dentro de um `iframe`. A janela repassa as mensagens entre o app e o Inbox, então o código do app é o mesmo: continue enviando para `window.parent` e ouvindo o evento `message`.

Enquanto o popup está aberto, o painel lateral mostra um aviso no lugar do app. Ao fechar o popup, o agente volta a usar o app pelo painel lateral, que é carregado de novo do zero.

## Segurança

- **Valide a origem das mensagens recebidas.** Aceite apenas mensagens cujo `event.origin` seja o domínio do Inbox (o mesmo nos modos painel e popup). Mantenha uma lista dos domínios aceitos por ambiente.
- **Prefira um `targetOrigin` explícito** em vez de `'*'` ao chamar `postMessage`, quando o domínio do Inbox for conhecido. Assim, se o app for embutido em outro site, os pedidos não vazam para ele.
- **Trate os dados recebidos como dados pessoais.** Nome, telefone e custom fields do contato estão sujeitos à LGPD. Não registre esses dados em logs nem os envie a terceiros sem necessidade.
- **Não confie apenas nos dados do `postMessage` para autorizar operações no seu backend.** Eles vêm do navegador do agente e podem ser alterados. Para operações sensíveis, autentique o agente no seu app e confirme os dados pela [API do Huggy](https://developers.huggy.io/).
- **Escape os valores antes de exibir.** Nomes de contato e custom fields são texto livre; não os insira como HTML.

## Exemplo mínimo

App em HTML puro que mostra o nome do contato e insere uma resposta na caixa de mensagem:

```html
<!DOCTYPE html>
<html lang="pt-BR">
  <body>
    <p>Contato: <strong id="name">selecione uma conversa</strong></p>
    <button id="reply">Responder</button>

    <script>
      // Origens do Inbox aceitas pelo app. Ajuste para os seus ambientes.
      const INBOX_ORIGINS = ['https://huggy.app', 'https://huggy.dev']

      function send(message) {
        window.parent.postMessage(message, '*')
      }

      window.addEventListener('message', (event) => {
        if (!INBOX_ORIGINS.includes(event.origin)) return

        const data = event.data
        if (data?.type === 'chat_context') {
          document.getElementById('name').textContent = data.payload.contactName ?? '-'
        }
        if (data?.type === 'integration_error') {
          console.error(data.error.code, data.error.description)
        }
      })

      document.getElementById('reply').addEventListener('click', () => {
        send({
          type: 'action',
          payload: { action: 'replace_writingbar_content', message: 'Olá! Como posso ajudar?' },
        })
      })

      // Pede os dados assim que o app carrega
      send({ type: 'get', payload: { fields: ['contactName', 'chatId'] } })
    </script>
  </body>
</html>
```

> Confirme os domínios em `INBOX_ORIGINS` para cada ambiente. Para descobrir a origem certa, registre `event.origin` da primeira mensagem `chat_context` recebida. Durante o desenvolvimento, inclua a origem do Inbox local (por exemplo `http://localhost:4173`).

Para TypeScript, copie `src/integration.ts` deste exemplo. Ele traz os tipos do protocolo (`Field`, `ChatContext`, `InboxResponse`, `ErrorCode`) e as funções `requestChatContext`, `sendAction` e `onInboxMessage`. `src/App.vue` mostra cada pedido e cada tipo de erro em funcionamento.

## Desenvolvimento e testes

1. Rode o app de exemplo (ou o seu):

   ```sh
   cd packages/inbox/examples/integration
   yarn
   yarn dev
   ```

2. Cadastre um app na plataforma de desenvolvimento com `embeddedUrl` apontando para o servidor local (por exemplo `http://localhost:5173`) e renderização no Inbox.
3. Abra o Inbox, clique em **Seus apps**, selecione o app e abra uma conversa.
4. Use o DevTools do navegador para acompanhar as mensagens. No console, selecione o contexto do `iframe` do app para ver os logs dele.

Dicas:

- Rodando o Inbox localmente, se a listagem de apps responder 404, o Inbox usa apps de exemplo com `embeddedUrl: https://example.com`. Esses apps servem para testar a interface, não o protocolo.
- Se nada chega ao app, confira se a origem do app é exatamente a do `embeddedUrl` cadastrado (incluindo porta e `http`/`https`).

## Comportamentos atuais e limitações

Estes pontos refletem a implementação atual e podem mudar:

- Só existe uma ação (`replace_writingbar_content`), e ela insere o texto no cursor em vez de substituir o conteúdo.
- `writingBarContent` não entra no wildcard `*`.
- Não há resposta de sucesso para ações nem ID de correlação entre pedido e resposta.
- O Inbox guarda um único pedido `get` por vez.
- O erro `1002` (`CHAT_LOAD_FAILED`) está definido, mas ainda não é enviado.
- Não há como o app escrever dados no Inbox (custom fields, etiquetas etc.) pelo `postMessage`. Para isso, use a [API do Huggy](https://developers.huggy.io/) no backend do app.
