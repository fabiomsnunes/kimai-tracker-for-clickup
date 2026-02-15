/**
 * Content script — injects the Kimai widget into the current page.
 *
 * Uses WXT's createShadowRootUi() for complete style isolation.
 * The widget never calls the Kimai API directly — all communication
 * goes through messages to the background service worker.
 */

import '~/components/kimai-widget';

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    console.log('[kimai-bp:content] Content script loaded');

    const ui = await createShadowRootUi(ctx, {
      name: 'kimai-widget',
      position: 'overlay',
      zIndex: 2147483647,
      onMount(container) {
        const widget = document.createElement('kimai-widget');
        container.appendChild(widget);
        return widget;
      },
      onRemove(widget) {
        widget?.remove();
      },
    });

    ui.mount();
  },
});
