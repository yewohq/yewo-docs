# Analytics

How this host reports, and why it reports twice over two different channels.

## Three populations

| Who                          | Channel            | Event                                      |
| ---------------------------- | ------------------ | ------------------------------------------ |
| A person in a browser        | PostHog JS SDK     | `$pageview`, `docs_*`                      |
| A person using an AI product | PostHog JS SDK     | `$pageview` with an AI `$referring_domain` |
| An agent fetching over HTTP  | `worker/agents.ts` | `$http_log`                                |

The JS SDK only counts clients that run JavaScript. Most agents do not, so they
reach the page and never reach the counter. The Worker reports those.

## No request is counted twice

- A browser produces a `$pageview` and nothing else. The Worker skips any user
  agent starting `Mozilla/5.0` unless the path is a markdown surface.
- An agent produces an `$http_log` and nothing else. It runs no JavaScript, so
  the SDK never fires.

One overlap remains, on purpose: a person who opens a `.md` link in a browser is
reported as an agent. Requiring a non-browser user agent would be the fix, and
it would also lose every assistant that sends a browser user agent, which is the
population worth measuring.

## Identity

The two channels are deliberately not joined. There is no shared key, and the
privacy policy promises nothing is stored on a reader's device.

- **Browser.** `persistence: 'memory'`, so unique visitors is a count of page
  loads rather than of people.
- **Agent.** `distinct_id` is `http_log_` followed by a SHA-256 of
  `ip|host|user-agent`, which is one stable identity per client. A shared id
  would count every agent as one visitor, and a per-request id would count every
  request as a new one. `$process_person_profile` is `false`, so log traffic
  creates no person profiles.

## `$http_log` properties

| Property                             | Purpose                                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `$raw_user_agent`                    | PostHog reads the agent's name and category from it.                                            |
| `$ip`                                | The second detection signal, and the only one for an assistant that sends a browser user agent. |
| `$host`, `$pathname`, `$current_url` | Which page the agent read.                                                                      |
| `$referrer`, `method`, `status_code` | The rest of the log line.                                                                       |
| `source`                             | `docs`, matching the browser events from this host.                                             |
| `representation`                     | `markdown` or `html`. Shows whether the `.md` work is used.                                     |
| `verified_bot_category`              | Cloudflare's own classification, when the plan provides it.                                     |

PostHog derives `$virt_traffic_type`, `$virt_traffic_category` and
`$virt_bot_name` from `$raw_user_agent` and from published crawler IP ranges, so
this repository keeps no list of agent names. `AGENT_PATTERN` in
`worker/agents.ts` decides only whether a request is worth reporting.

The categories that matter: `ai_assistant` is a person waiting for an answer,
`ai_crawler` is a machine collecting pages, and `http_client` is usually a coding
agent or a script.

## What this cannot see

- **A coding agent with a local checkout.** Verified against Codex CLI: asked
  about a documentation page, it read the repository with `rg` and made no HTTP
  request at all.
- **An agent reading a cached corpus**, such as Common Crawl.
- **Anything about the person** behind an assistant fetch. The request carries
  the operator's IP, no cookie, and usually no referrer.

## Not reported

`/robots.txt` and `/sitemap*.xml`, because Search Console reports those in more
detail, and sub-resources such as CSS, images and fonts.

## The contract is shared

`worker/agents.ts` is copied in `yewo-blog`, and translated to JavaScript in
`yewo-site/src/agents.js` because that Worker is JavaScript. `SOURCE` and the
markdown surfaces differ per host: the product site serves no `.md` twins, so
only `llms.txt` and `llms-full.txt` qualify there.

Change the payload in all three, or the hosts stop being comparable.

The product site's Worker reports two more server-side events, for the same
reason: a browser cannot be trusted to report them.

| Event                       | Why it is server-side                                                                                                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `campaign_redirected`       | Counts vanity-slug requests. Not human arrivals: preview bots follow them too. The arrival is the `$pageview` carrying the UTM parameters.                                                   |
| `waitlist_signup_confirmed` | Raised only when Brevo accepts a contact that was not already on the list, which is what makes it idempotent. `website_waitlist_submitted` from the browser is an attempt, not a conversion. |

Neither carries an email address. The signup event hashes it into the id so one
person cannot be counted twice.
