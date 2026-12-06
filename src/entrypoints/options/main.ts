/**
 * Options page entry point — registers the options, profile manager,
 * template manager, and debug profile editor components.
 */

console.log('[kimai-bp:options] Loading options');

import '~/components/kimai-options';
import '~/components/kimai-tracking-settings';
import '~/components/kimai-description-template';
import '~/components/kimai-recent-trackings-settings';
import '~/components/kimai-template-manager';
import '~/components/kimai-profile-manager';
import '~/components/kimai-pattern-manager';
import '~/components/kimai-settings-io';
import '~/components/kimai-debug-profile-editor';

import { debugMode } from '~/lib/storage';

console.log('[kimai-bp:options] Options components registered');

// Toggle debug editor visibility based on debug mode
async function updateDebugEditorVisibility(enabled: boolean) {
  const editor = document.getElementById('debug-editor');
  if (editor) {
    editor.style.display = enabled ? 'block' : 'none';
  }
}

// Set initial visibility
debugMode.getValue().then((enabled) => {
  void updateDebugEditorVisibility(enabled);
});

// React to changes
debugMode.watch((enabled) => {
  void updateDebugEditorVisibility(enabled);
});
