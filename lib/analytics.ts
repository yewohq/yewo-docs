// Slim bundle: everything it leaves out is switched off below.
import posthog from 'posthog-js/dist/module.slim'

import { POSTHOG_HOST, POSTHOG_PROJECT_TOKEN, POSTHOG_UI_HOST } from '@/lib/shared'

function isReportable(): boolean {
  if (typeof window === 'undefined') return false
  if (!POSTHOG_PROJECT_TOKEN) return false
  // Development and `wrangler dev` must not write into the real project.
  const { hostname } = window.location
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return false
  // Before `init`, so the signal costs no request and no stored state.
  if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return false
  return true
}

let started = false

function startAnalytics(): void {
  if (started || !isReportable()) return
  started = true

  posthog.init(POSTHOG_PROJECT_TOKEN, {
    api_host: POSTHOG_HOST,
    ui_host: POSTHOG_UI_HOST,
    // Pinned so upgrading the SDK cannot change what the docs collect.
    defaults: '2026-08-30',
    // The privacy policy promises nothing is stored on the device, so unique
    // visitors counts page loads.
    persistence: 'memory',
    person_profiles: 'identified_only',
    // <Analytics /> raises the pageviews, because the SDK's own history
    // detection does not see App Router navigations.
    capture_pageview: false,
    capture_pageleave: false,
    autocapture: false,
    rageclick: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_web_experiments: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    respect_dnt: true,
  })
}

export function trackEvent(event: string, properties: Record<string, unknown> = {}): void {
  startAnalytics()
  if (!started) return

  try {
    posthog.capture(event, { source: 'docs', ...properties }, { send_instantly: true })
  } catch {
    // Reporting is best effort and must never break the page it describes.
  }
}
