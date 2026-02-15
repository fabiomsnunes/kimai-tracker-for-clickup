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
        strict_min_version: '128.0',
      },
    },
  },
});
