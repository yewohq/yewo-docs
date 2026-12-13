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

/** One stable id per client: a shared id counts every agent as one visitor. */
async function distinctId(parts: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts))
  const hex = [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  return `http_log_${hex}`
}

export function reportAgentRequest(
  request: Request,
  response: Response,
  env: { LOCAL_DEV?: string },
  ctx: { waitUntil(promise: Promise<unknown>): void },
): void {
  // Set in .dev.vars, which only `wrangler dev` reads. A host check cannot do
  // this: wrangler resolves request.url against the configured route, so it
  // reads as the production host locally.
  if (env.LOCAL_DEV) return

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
