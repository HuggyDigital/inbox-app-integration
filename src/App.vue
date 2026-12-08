<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onInboxMessage, requestChatContext, sendAction } from './integration'
import type { ChatContext, InboxResponse, IntegrationError } from './integration'

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

const companyId = ref<number | null>(null)
const chatContext = ref<ChatContext | null>(null)
const lastError = ref<IntegrationError | null>(null)

const customMessage = ref('Olá! Este texto foi inserido pela integração de exemplo. ✨')

interface LogEntry {
  id: number
  direction: 'sent' | 'received'
  type: string
  time: string
  summary: string
}

const log = ref<LogEntry[]>([])
let logId = 0

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function now(): string {
  return new Date().toLocaleTimeString('pt-BR', { hour12: false })
}

function addLog(direction: LogEntry['direction'], type: string, summary: string): void {
  log.value.unshift({ id: ++logId, direction, type, time: now(), summary })
  if (log.value.length > 50) log.value.pop()
}

function summarize(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const FIELD_LABELS: Record<string, string> = {
  contactName: 'Nome do contato',
  contactId: 'ID do contato',
  contactPhone: 'Telefone',
  chatId: 'ID da conversa',
  createdAt: 'Criado em',
  updatedAt: 'Atualizado em',
  closedAt: 'Encerrado em',
  tags: 'Etiquetas',
  department: 'Departamento',
  writingBarContent: 'Barra de escrita',
}

/** Transforma o payload recebido em pares [label, valor] para exibição. */
const contextEntries = computed<[string, string][]>(() => {
  const payload = chatContext.value
  if (!payload) return []

  const entries: [string, string][] = []
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'customFields') continue
    if (value === undefined || value === null) continue
    const label = FIELD_LABELS[key] ?? key
    entries.push([label, formatValue(value)])
  }

  const custom = payload.customFields
  if (custom) {
    for (const [token, value] of Object.entries(custom.contact)) {
      entries.push([`Custom (contato): ${token}`, formatValue(value)])
    }
    for (const [token, value] of Object.entries(custom.chat)) {
      entries.push([`Custom (conversa): ${token}`, formatValue(value)])
    }
  }

  return entries
})

function formatValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'object' ? summarize(item) : String(item)))
      .join(', ')
  }
  if (typeof value === 'object' && value !== null) {
    return summarize(value)
  }
  return String(value)
}

// ---------------------------------------------------------------------------
// Ações demonstradas
// ---------------------------------------------------------------------------

function requestBasicFields(): void {
  const fields = ['contactName', 'contactId', 'chatId', 'tags', 'department']
  requestChatContext(fields)
  addLog('sent', 'get', summarize({ fields }))
}

function requestAllFields(): void {
  requestChatContext(['*'])
  addLog('sent', 'get', summarize({ fields: ['*'] }))
}

function requestWritingBarContent(): void {
  const fields = ['writingBarContent']
  requestChatContext(fields)
  addLog('sent', 'get', summarize({ fields }))
}

function requestCustomFields(): void {
  const fields = ['contactName']
  const customFields = ['cpf', 'plano']
  requestChatContext(fields, customFields)
  addLog('sent', 'get', summarize({ fields, customFields }))
}

function requestAllCustomFields(): void {
  const fields = ['contactName']
  const customFields = ['*']
  requestChatContext(fields, customFields)
  addLog('sent', 'get', summarize({ fields, customFields }))
}

function requestInvalidField(): void {
  const fields = ['campoInexistente']
  requestChatContext(fields)
  addLog('sent', 'get', summarize({ fields }))
}

function requestInvalidCustomField(): void {
  const fields = ['contactName']
  const customFields = ['token_inexistente']
  requestChatContext(fields, customFields)
  addLog('sent', 'get', summarize({ fields, customFields }))
}

function doAction(): void {
  const message = customMessage.value
  sendAction('replace_writingbar_content', message)
  addLog('sent', 'action', summarize({ action: 'replace_writingbar_content', message }))
}

function handleResponse(response: InboxResponse): void {
  if (response.type === 'chat_context') {
    companyId.value = response.companyId
    chatContext.value = response.payload
    lastError.value = null
    addLog('received', 'chat_context', summarize(response.payload))
  } else if (response.type === 'integration_error') {
    lastError.value = response.error
    addLog(
      'received',
      'integration_error',
      summarize({ code: response.error.code, description: response.error.description }),
    )
  }
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

let removeListener: (() => void) | null = null

onMounted(() => {
  removeListener = onInboxMessage(handleResponse)

  // Pede os dados iniciais assim que o app carrega (como um app real faria).
  requestChatContext(['*'])
  addLog('sent', 'get', summarize({ fields: ['*'] }))
})

onUnmounted(() => {
  removeListener?.()
})
</script>

<template>
  <main class="app">
    <header class="header">
      <div>
        <h1 class="title">Exemplo de integração</h1>
        <p class="subtitle">
          App de demonstração do protocolo de integrações do Inbox via
          <code>postMessage</code>.
        </p>
      </div>
    </header>

    <section class="grid">
      <!-- Dados da conversa -->
      <div class="card">
        <h2 class="card-title">Dados da conversa</h2>
        <p v-if="companyId !== null" class="company">companyId: {{ companyId }}</p>

        <div v-if="lastError" class="error">
          <strong>Erro {{ lastError.code }}</strong>
          <span>{{ lastError.description }}</span>
        </div>

        <table v-if="contextEntries.length" class="context">
          <tbody>
            <tr v-for="[label, value] in contextEntries" :key="label">
              <th>{{ label }}</th>
              <td>{{ value }}</td>
            </tr>
          </tbody>
        </table>

        <p v-else class="empty">
          Nenhum dado recebido ainda. Selecione uma conversa no Inbox e solicite usando os botões ao
          lado.
        </p>
      </div>

      <!-- Ações -->
      <div class="card">
        <h2 class="card-title">Solicitar dados (<code>get</code>)</h2>
        <div class="actions">
          <button class="btn" @click="requestBasicFields">Campos básicos</button>
          <button class="btn" @click="requestAllFields">Todos os campos (*)</button>
          <button class="btn" @click="requestWritingBarContent">Ler barra de escrita</button>
          <button class="btn" @click="requestCustomFields">Com custom fields</button>
          <button class="btn" @click="requestAllCustomFields">Todos os custom fields (*)</button>
          <button class="btn btn--danger" @click="requestInvalidField">
            Campo inválido (erro)
          </button>
          <button class="btn btn--danger" @click="requestInvalidCustomField">
            Custom field inválido (erro)
          </button>
        </div>

        <h2 class="card-title card-title--spaced">Ações (<code>action</code>)</h2>
        <label class="field">
          <span>Texto a inserir na caixa de mensagem</span>
          <textarea v-model="customMessage" rows="2" />
        </label>
        <button class="btn btn--primary" @click="doAction">Inserir texto na mensagem</button>
      </div>
    </section>

    <!-- Log do fluxo -->
    <section class="card">
      <h2 class="card-title">Fluxo de mensagens</h2>
      <p class="hint">Cada linha mostra uma mensagem enviada (→) ou recebida (←) pelo app.</p>
      <ol class="log">
        <li v-for="entry in log" :key="entry.id" class="log-entry">
          <span class="log-direction" :class="entry.direction">
            {{ entry.direction === 'sent' ? '→' : '←' }}
          </span>
          <span class="log-time">{{ entry.time }}</span>
          <code class="log-type">{{ entry.type }}</code>
          <code class="log-summary">{{ entry.summary }}</code>
        </li>
        <li v-if="!log.length" class="empty">Nenhuma mensagem ainda.</li>
      </ol>
    </section>
  </main>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  font-family:
    system-ui,
    -apple-system,
    'Segoe UI',
    Roboto,
    sans-serif;
  color: #1f2330;
  background: #f4f5f7;
  min-height: 100vh;
  box-sizing: border-box;
}

.header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.title {
  margin: 0;
  font-size: 20px;
}

.subtitle {
  margin: 4px 0 0;
  color: #5a6072;
  font-size: 13px;
}

code {
  background: #eef0f4;
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 12px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100%, 1fr));
  gap: 16px;
}

.card {
  background: #fff;
  border: 1px solid #e4e6ec;
  border-radius: 12px;
  padding: 16px;
}

.card-title {
  margin: 0 0 12px;
  font-size: 14px;
}
.card-title--spaced {
  margin-top: 20px;
}

.company {
  margin: 0 0 8px;
  color: #5a6072;
  font-size: 12px;
}

.context {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.context th {
  text-align: left;
  color: #5a6072;
  font-weight: 500;
  padding: 6px 8px 6px 0;
  vertical-align: top;
  white-space: nowrap;
  width: 1%;
}
.context td {
  padding: 6px 0;
  word-break: break-word;
}
.context tr + tr th,
.context tr + tr td {
  border-top: 1px solid #f0f1f5;
}

.error {
  display: flex;
  flex-direction: column;
  gap: 2px;
  background: #fdecec;
  border: 1px solid #f5c6c6;
  color: #b42318;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  margin-bottom: 12px;
}

.empty {
  color: #8a90a0;
  font-size: 13px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn {
  border: 1px solid #d7dae2;
  background: #fff;
  color: #1f2330;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.btn:hover {
  background: #f6f7f9;
  border-color: #b9bec9;
}
.btn--primary {
  background: #6d28d9;
  border-color: #6d28d9;
  color: #fff;
}
.btn--primary:hover {
  background: #5b21b6;
  border-color: #5b21b6;
}
.btn--danger {
  color: #b42318;
  border-color: #f0c2c0;
}
.btn--danger:hover {
  background: #fdf3f3;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  font-size: 13px;
  color: #5a6072;
}
.field textarea {
  border: 1px solid #d7dae2;
  border-radius: 8px;
  padding: 8px;
  font-family: inherit;
  font-size: 13px;
  resize: vertical;
}

.hint {
  color: #8a90a0;
  font-size: 12px;
  margin: 0 0 8px;
}

.log {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 320px;
  overflow-y: auto;
  font-size: 12px;
}
.log-entry {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 8px;
  background: #fafbfc;
  border-radius: 6px;
  border: 1px solid #eef0f4;
}
.log-direction {
  font-weight: 700;
  width: 14px;
  text-align: center;
}
.log-direction.sent {
  color: #6d28d9;
}
.log-direction.received {
  color: #157a45;
}
.log-time {
  color: #8a90a0;
  font-variant-numeric: tabular-nums;
}
.log-type {
  font-weight: 600;
}
.log-summary {
  color: #5a6072;
  word-break: break-all;
  flex: 1;
}
</style>
