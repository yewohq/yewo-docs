/**
 * Agent requests, as PostHog's `$http_log`. See ANALYTICS.md.
 *
 * Only agent requests: a person already arrives as a `$pageview`.
 * The payload is shared with yewo-site and yewo-blog. Change it in all three.
 */

const POSTHOG_HOST = 'https://metrics.tryyewo.dev'
const POSTHOG_PROJECT_TOKEN = 'phc_sptcbP2oNYREzDfprVTwxKcSbnECXmjRCScmVHJ6Uj6U'

/** Matches `source` on the browser events from this host. */
const SOURCE = 'docs'

/** The trigger, not the label. PostHog names the agent itself. */
const AGENT_PATTERN =
  /(gptbot|chatgpt-user|oai-searchbot|claudebot|claude-user|claude-searchbot|perplexitybot|perplexity-user|ccbot|bytespider|googlebot|google-inspectiontool|bingbot|applebot|amazonbot|meta-externalagent|duckduckbot|yandexbot|ahrefsbot|semrushbot)/i

/** Search Console and Bing report these, in more detail than we could. */
const NEVER_REPORT = /^\/(robots\.txt|sitemap[\w-]*\.xml)$/

/**
 * A browser sends `Mozilla/5.0`. So do most bots, but those carry a token the
 * pattern above catches. What is left is `curl`, `python-requests` and the
 * like, which is how a coding agent fetches a page.
 */
const BROWSER_PATTERN = /^Mozilla\/5\.0/i

/** Sub-resources a crawler pulls alongside a page. Only documents are useful. */
const ASSET = /\.(css|js|mjs|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp4|webm)$/i

function wantsMarkdown(request: Request, pathname: string): boolean {
  if (pathname.endsWith('.md')) return true
  if (pathname === '/llms.txt' || pathname === '/llms-full.txt') return true
  return /text\/(x-)?markdown/i.test(request.headers.get('Accept') ?? '')
}

async function digestHex(parts: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** One stable id per client: a shared id counts every agent as one visitor. */
async function distinctId(parts: string): Promise<string> {
  return `http_log_${(await digestHex(parts)).slice(0, 24)}`
}

/**
 * A UUID derived from Cloudflare's per-request ray id, which PostHog needs in
 * that shape. Same construction as yewo-site/scripts/cloudflare-analytics.mjs.
 */
async function eventUuid(ray: string): Promise<string> {
  const hex = await digestHex(ray)
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

export function reportAgentRequest(
  request: Request,
  response: Response,
  env: { LOCAL_DEV?: string },
  ctx: { waitUntil(promise: Promise<unknown>): void },
): void {
  // Disabled off the real edge by default, rather than by a file someone has
  // to create: Cloudflare sets `CF-Ray` on every edge request, `wrangler dev`
  // sets none, so a fresh checkout reports nothing with no local setup.
  if (env.LOCAL_DEV || !request.headers.get('CF-Ray')) return

  const method = request.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return

  const url = new URL(request.url)
  const { pathname } = url
  if (NEVER_REPORT.test(pathname) || ASSET.test(pathname)) return

  const userAgent = request.headers.get('User-Agent') ?? ''
  const markdown = wantsMarkdown(request, pathname)
  // A markdown request needs no name to be an agent: a browser never asks.
  const agent = AGENT_PATTERN.test(userAgent) || !BROWSER_PATTERN.test(userAgent)
  if (!markdown && !agent) return

  const ip = request.headers.get('CF-Connecting-IP') ?? ''
  const ray = request.headers.get('CF-Ray') ?? ''

  ctx.waitUntil(
    (async () => {
      try {
        await fetch(`${POSTHOG_HOST}/i/v0/e/`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            api_key: POSTHOG_PROJECT_TOKEN,
            event: '$http_log',
            distinct_id: await distinctId(`${ip}|${url.host}|${userAgent}`),
            timestamp: new Date().toISOString(),
            // PostHog drops a repeat of a uuid it has seen, so a retry or a
            // replayed request cannot count twice.
            uuid: ray ? await eventUuid(ray) : undefined,
            properties: {
              source: SOURCE,
              representation: markdown ? 'markdown' : 'html',
              method,
              status_code: response.status,
              verified_bot_category: (request as { cf?: { verifiedBotCategory?: string } }).cf
                ?.verifiedBotCategory,
              $raw_user_agent: userAgent,
              // The second detection signal, and the only one for an assistant
              // that sends a browser user agent. Its country is the operator's.
              $ip: ip,
              $host: url.host,
              $pathname: pathname,
              $current_url: url.href,
              $referrer: request.headers.get('Referer') ?? undefined,
              $process_person_profile: false,
            },
          }),
        })
      } catch {
        // Reporting is best effort and must never break the request it describes.
      }
    })(),
  )
}
