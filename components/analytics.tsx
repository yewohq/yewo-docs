'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { trackEvent } from '@/lib/analytics'

const MAX_LABEL_LENGTH = 60

function scrolledPercent(): number {
  const doc = document.documentElement
  const scrollable = doc.scrollHeight - window.innerHeight
  if (scrollable <= 0) return 100
  return Math.min(100, Math.max(0, Math.round((window.scrollY / scrollable) * 100)))
}

function label(text: string | null | undefined): string {
  return (text ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_LABEL_LENGTH)
}

/**
 * Pageviews, reading depth and the interactions worth counting.
 *
 * Pageviews come from the router because the App Router holds its own
 * reference to history.pushState, so the SDK never sees a navigation.
 *
 * Clicks come from one delegated listener, not autocapture: it reports copies
 * and links and ignores everything else.
 */
export function Analytics() {
  const pathname = usePathname()
  const openedAt = useRef(0)
  const deepest = useRef(0)

  useEffect(() => {
    trackEvent('$pageview')

    openedAt.current = Date.now()
    deepest.current = scrolledPercent()

    function onScroll() {
      deepest.current = Math.max(deepest.current, scrolledPercent())
    }

    // Zeroed as it reports, so one read is never counted twice.
    function reportEngagement() {
      if (!openedAt.current) return
      const duration = Date.now() - openedAt.current
      openedAt.current = 0
      trackEvent('docs_page_engagement', {
        // Explicit, because this reports as the next page loads, by which time
        // the SDK would derive $pathname from the wrong URL.
        page: pathname,
        duration_seconds: Math.round(duration / 1000),
        max_scroll_percent: deepest.current,
      })
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    // pagehide rather than beforeunload, which a mobile browser may never fire.
    window.addEventListener('pagehide', reportEngagement)

    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', reportEngagement)
      reportEngagement()
    }
  }, [pathname])

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element)) return

      const button = target.closest('button')
      if (button) {
        // The only button inside a code block figure is its copy control.
        const code = button.closest('figure')?.querySelector('pre')
        if (code) {
          trackEvent('docs_code_copied', {
            command: label(code.textContent?.split('\n')[0]),
          })
        }
        return
      }

      const link = target.closest('a')
      if (!link) return
      const href = link.getAttribute('href')
      // An in-page anchor is reading, not navigation.
      if (!href || href.startsWith('#')) return

      const destination = new URL(href, window.location.href)
      const external = destination.hostname !== window.location.hostname
      trackEvent('docs_link_clicked', {
        kind: external ? 'external' : 'internal',
        to: external ? destination.href : destination.pathname,
        domain: external ? destination.hostname : undefined,
        text: label(link.textContent),
      })
    }

    // Capture phase, so a handler that stops propagation cannot hide the click.
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  return null
}
