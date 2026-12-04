'use strict'

// Sample ShellDeck plugin: POSTs a JSON event on session start/end, host up/down, and alerts.
// Configure the target with the EXAMPLE_WEBHOOK_URL environment variable of the API process.
// Throwing is safe: ShellDeck catches and logs it, the main flow keeps running.

const getWebhookUrl = () => process.env.EXAMPLE_WEBHOOK_URL || ''
const eventLimit = 50
const events = []

const send = async (event, ctx) => {
  const webhookUrl = getWebhookUrl()
  if (!webhookUrl) return

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ event, ...ctx }),
    signal: AbortSignal.timeout(5000)
  })

  if (!response.ok) throw new Error(`Webhook responded with ${response.status}`)
}

const remember = (event, ctx) => {
  events.push({ event, ...ctx })
  if (events.length > eventLimit) events.shift()
}

module.exports = {
  onSessionStart: async (ctx) => {
    remember('session:start', ctx)
    await send('session:start', ctx)
  },

  onSessionEnd: async (ctx) => {
    remember('session:end', ctx)
    await send('session:end', ctx)
  },

  onHostDown: async (ctx) => {
    remember('host:down', ctx)
    await send('host:down', ctx)
  },

  onHostUp: async (ctx) => {
    remember('host:up', ctx)
    await send('host:up', ctx)
  },

  onAlert: async (ctx) => {
    remember('alert', ctx)
    await send('alert', ctx)
  },

  // Served at GET /api/v1/plugins/example-webhook/events (requires a logged-in user).
  registerRoutes: (router) => {
    router.get('/events', (_req, res) => {
      res.json({ plugin: 'example-webhook', webhookConfigured: Boolean(getWebhookUrl()), events })
    })
  }
}
