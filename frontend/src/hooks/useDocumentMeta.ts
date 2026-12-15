import { useEffect } from 'react'

export interface DocumentMetaOptions {
  title: string
  description?: string
  canonicalPath?: string
  robots?: string
}

const SITE_ORIGIN = 'https://tasko.page'

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute(attr, key)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    document.head.appendChild(link)
  }
  link.setAttribute('href', href)
}

/**
 * Cập nhật tiêu đề trang, thẻ meta SEO (description, robots, Open Graph, Twitter)
 * và URL canonical khi chuyển trang trong React SPA.
 */
export function useDocumentMeta({
  title,
  description,
  canonicalPath,
  robots = 'index, follow',
}: DocumentMetaOptions) {
  useEffect(() => {
    document.title = title
    upsertMeta('property', 'og:title', title)
    upsertMeta('name', 'twitter:title', title)
    upsertMeta('name', 'robots', robots)

    if (description) {
      upsertMeta('name', 'description', description)
      upsertMeta('property', 'og:description', description)
      upsertMeta('name', 'twitter:description', description)
    }

    if (canonicalPath !== undefined) {
      const normalized = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`
      const canonicalUrl = `${SITE_ORIGIN}${normalized}`
      upsertCanonical(canonicalUrl)
      upsertMeta('property', 'og:url', canonicalUrl)
    }
  }, [title, description, canonicalPath, robots])
}

export default useDocumentMeta
