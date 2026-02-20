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
    name: 'Kimai Time Tracker',
    description: 'Track time with Kimai directly from any web page',
    permissions: ['storage', 'activeTab', 'alarms'],
    host_permissions: ['https://*/*', 'http://*/*'],
    browser_specific_settings: {
      gecko: {
        id: 'kimai-bp@lakedrops.com',
        strict_min_version: '145.0',
        // update_url enables Firefox auto-update for self-distributed (unlisted) builds.
        // Points to a static JSON manifest in the repository, updated by CI on each release.
        // WXT types don't include update_url or data_collection_permissions yet, hence the
        // type assertion.
        ...({
          update_url: 'https://gitlab.lakedrops.com/jurgenhaas/kimai-bp/-/raw/main/updates.json',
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
