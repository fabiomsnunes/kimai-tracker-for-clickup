import { defineConfig } from 'wxt';

/**
 * Vite plugin that strips the `crossorigin` attribute from script and link
 * tags in HTML output. Firefox extension pages (moz-extension://) don't
 * support CORS on local resources, so this attribute breaks module loading.
 */
function stripCrossorigin() {
  return {
    name: 'strip-crossorigin',
    enforce: 'post' as const,
    transformIndexHtml(html: string) {
      return html.replace(/ crossorigin/g, '');
    },
  };
}

export default defineConfig({
  srcDir: 'src',
  vite: () => ({
    plugins: [stripCrossorigin()],
    build: {
      modulePreload: { polyfill: false },
    },
  }),
  manifest: {
    name: 'Kimai Tracker for ClickUp',
    description: 'Track Kimai time from ClickUp tasks, and edit your entries from the toolbar.',
    permissions: ['storage', 'alarms'],
    // The Track dialog on ClickUp shows the extension's icon.
    web_accessible_resources: [
      { resources: ['icon-48.png'], matches: ['https://app.clickup.com/*'] },
    ],
    host_permissions: ['https://*/*', 'http://*/*'],
    browser_specific_settings: {
      gecko: {
        id: 'kimai-tracker-for-clickup@fabiomsnunes',
        strict_min_version: '145.0',
        // WXT types don't include data_collection_permissions yet, hence the type assertion.
        ...({
          // Required by AMO since Nov 2025 for new submissions.
          // Set to 'none': auth credentials stay in browser.storage and are only
          // sent to the user's own Kimai instance — never to third parties.
          data_collection_permissions: {
            required: ['none'],
          },
        } as Record<string, unknown>),
      },
    },
  },
});
