import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'Kimai Time Tracker',
    description: 'Track time with Kimai directly from any web page',
    permissions: ['storage', 'activeTab', 'alarms'],
    host_permissions: ['https://*/*', 'http://*/*'],
  },
});
