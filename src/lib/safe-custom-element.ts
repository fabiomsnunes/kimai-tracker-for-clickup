/**
 * Safe wrapper around Lit's @customElement decorator.
 *
 * In Chromium, content scripts with `<all_urls>` may fire on intermediate
 * document states (e.g. `about:blank` during navigation) where the
 * `customElements` registry is `null`. Lit's built-in @customElement
 * decorator calls `customElements.define()` unconditionally, throwing:
 *
 *   TypeError: Cannot read properties of null (reading 'define')
 *
 * This wrapper defers registration until `customElements` is available.
 * If already available, it registers immediately — zero overhead in the
 * common case.
 *
 * @see https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/issues/6
 */
export function safeCustomElement(tagName: string) {
  return (clazz: typeof HTMLElement, _context?: ClassDecoratorContext) => {
    if (typeof customElements !== 'undefined' && customElements !== null) {
      if (!customElements.get(tagName)) {
        customElements.define(tagName, clazz);
      }
      return;
    }

    // customElements not yet available — wait for DOMContentLoaded
    const register = () => {
      if (
        typeof customElements !== 'undefined' &&
        customElements !== null &&
        !customElements.get(tagName)
      ) {
        customElements.define(tagName, clazz);
      }
    };

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', register, { once: true });
      } else {
        // Document already loaded but customElements still null — unusual,
        // but try on next microtask as a last resort.
        queueMicrotask(register);
      }
    }
  };
}
