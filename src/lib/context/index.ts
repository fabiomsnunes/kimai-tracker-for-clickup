/**
 * Page context analysis — extracts signals from the current page
 * for "smart" widget behavior (auto-populating descriptions, tags, etc.).
 *
 * This is a placeholder for future implementation.
 */

export interface PageContext {
  /** Page title */
  title: string;
  /** Page URL */
  url: string;
  /** Extracted keywords from the page (for tag suggestions) */
  keywords: string[];
  /** Suggested description based on page content */
  suggestedDescription: string;
}

/**
 * Analyze the current page and extract context signals.
 */
export function analyzePageContext(): PageContext {
  const title = document.title || '';
  const url = window.location.href;

  // Extract keywords from meta tags
  const metaKeywords = document.querySelector('meta[name="keywords"]');
  const keywords = metaKeywords
    ? (metaKeywords.getAttribute('content') ?? '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    : [];

  return {
    title,
    url,
    keywords,
    suggestedDescription: title,
  };
}
