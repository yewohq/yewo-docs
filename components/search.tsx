'use client'
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SearchItemType,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search'
import { useStaticSearch } from 'fumadocs-core/search/client'
import type { SearchResult } from 'fumadocs-core/search/client'
import { useI18n } from 'fumadocs-ui/contexts/i18n'
import { useEffect, useRef } from 'react'
import { trackEvent } from '@/lib/analytics'
import { sanitizeSearchQuery } from '@/lib/search-query.mjs'

export default function DefaultSearchDialog(props: SharedProps) {
  const { locale } = useI18n() // (optional) for i18n
  const search = useStaticSearch({
    locale,
  })

  const result = search.data
  const reported = useRef<SearchResult | null>(null)

  // `data` is the last completed search, so this reports settled queries
  // rather than keystrokes. Compared by identity, which skips the repeat when
  // the dialog reopens on results it has already reported and keeps no copy
  // of the query itself.
  useEffect(() => {
    if (!result || reported.current === result) return
    reported.current = result

    const query = sanitizeSearchQuery(result.query)
    if (!query && !result.query.trim()) return

    trackEvent('docs_search', {
      // A rejected query still counts as a search; only its text is withheld.
      query: query ?? undefined,
      query_withheld: query === null,
      result_count: result.items.length,
      zero_results: result.items.length === 0,
    })
  }, [result])

  function onSelect(item: SearchItemType) {
    const query = sanitizeSearchQuery(result?.query)
    trackEvent('docs_search_result_clicked', {
      query: query ?? undefined,
      query_withheld: query === null,
      result_type: item.type,
      to: 'url' in item ? item.url : undefined,
      position: result
        ? result.items.findIndex((candidate) => candidate.id === item.id) + 1
        : undefined,
    })
  }

  return (
    <SearchDialog {...search} {...props} onSelect={onSelect}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList />
      </SearchDialogContent>
    </SearchDialog>
  )
}
