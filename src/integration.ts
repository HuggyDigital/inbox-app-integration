// =============================================================================
// Protocolo de integração do Inbox (lado do app)
// =============================================================================
// Este arquivo descreve os tipos e utilitários que um app de terceiros usa para
// se comunicar com o Inbox via `window.postMessage`.
//
// Baseado em: packages/inbox/src/managers/integration_manager.ts
// Documentação: docs/integrations.md e docs/integrations-tecnico.md
// =============================================================================

// -----------------------------------------------------------------------------
// Tipos
// -----------------------------------------------------------------------------

/**
 * Campos padrão que o Inbox consegue expor sobre a conversa atual.
 *
 * ⚠️ Nota: no código-fonte do Inbox, o union `Field` NÃO inclui `contactPhone`,
 * mas `getAllowedFields()` o retorna em runtime (via `*` e por requisição
 * explícita). Incluímos aqui para refletir o comportamento real.
 */
export type Field =
  | 'contactName'
  | 'contactId'
  | 'contactPhone'
  | 'chatId'
  | 'createdAt'
  | 'updatedAt'
  | 'closedAt'
  | 'tags'
  | 'department'
  | 'writingBarContent'

/** Ações que o app pode pedir para o Inbox executar. */
export type Action = 'replace_writingbar_content'

/** Custom fields da conversa, separados por origem. */
export interface CustomFields {
  /** Custom fields do contato (customer.customFields). */
  contact: Record<string, unknown>
  /** Custom fields da conversa (chat.customFields). */
  chat: Record<string, unknown>
}

/** Payload do pedido de dados (`type: 'get'`). */
export interface GetPayload {
  /** Campos desejados. Use `['*']` para todos. */
  fields: (Field | '*')[]
  /** Tokens de custom fields, ou `['*']` para solicitar todos (contato + conversa). */
  customFields?: string[]
}

/** Payload de uma ação (`type: 'action'`). */
export interface ActionPayload {
  action: Action
  message?: string
}

/** Mensagens que o app envia para o Inbox. */
export type InboxMessage =
  | { type: 'get'; payload: GetPayload }
  | { type: 'action'; payload: ActionPayload }

/** Dados da conversa devolvidos pelo Inbox. */
export interface ChatContext {
  contactName?: string
  contactId?: string | number
  contactPhone?: string
  chatId?: string | number
  createdAt?: string
  updatedAt?: string
  closedAt?: string
  tags?: unknown[]
  department?: string
  writingBarContent?: string
  customFields?: CustomFields
}

/** Erro devolvido pelo Inbox. */
export interface IntegrationError {
  code: number
  description: string
}

/** Respostas que o Inbox envia para o app. */
export type InboxResponse =
  | { type: 'chat_context'; companyId: number; payload: ChatContext }
  | { type: 'integration_error'; companyId: number; error: IntegrationError }

export const ErrorCode = {
  FIELD_NOT_FOUND: 1001,
  CHAT_LOAD_FAILED: 1002,
  CUSTOM_FIELD_NOT_FOUND: 1003,
  UNKNOWN_ACTION: 2001,
} as const

// -----------------------------------------------------------------------------
// Cliente
// -----------------------------------------------------------------------------

/**
 * O app roda dentro de um iframe (ou de um popup com bridge). Em ambos os
 * casos, a comunicação acontece com `window.parent`.
 */
function target(): Window {
  return window.parent
}

/**
 * Solicita os dados da conversa atual ao Inbox.
 * A resposta chega de forma assíncrona via evento `message` (ver `onInboxMessage`).
 */
export function requestChatContext(fields: string[], customFields: string[] = []): void {
  target().postMessage({ type: 'get', payload: { fields, customFields } }, '*')
}

/**
 * Solicita uma ação ao Inbox. Hoje só existe `replace_writingbar_content`,
 * que substitui o conteúdo da caixa de mensagem.
 */
export function sendAction(action: Action, message?: string): void {
  target().postMessage({ type: 'action', payload: { action, message } }, '*')
}

/**
 * Registra um listener para as respostas do Inbox.
 * Retorna uma função para remover o listener (cleanup).
 */
export function onInboxMessage(handler: (response: InboxResponse) => void): () => void {
  const listener = (event: MessageEvent) => {
    const data = event.data as InboxResponse | undefined
    if (!data || typeof data !== 'object') return
    if (data.type === 'chat_context' || data.type === 'integration_error') {
      handler(data)
    }
  }
  window.addEventListener('message', listener)
  return () => window.removeEventListener('message', listener)
}
