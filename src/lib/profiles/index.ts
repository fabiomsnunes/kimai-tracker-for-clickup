/**
 * Platform profiles module — manages platform detection and CSS-based
 * item extraction for task/issue management platforms.
 */

export type {
  ProfileDefinition,
  ProfileSelectors,
  InstalledProfile,
  ProfileRegistryEntry,
  PageMatchResult,
  PageMatchItem,
} from './types';

export { parseProfileYaml, parseRegistryYaml } from './parser';

export {
  fetchRegistry,
  downloadProfile,
  installProfileFromDefinition,
  checkForUpdates,
  removeProfile,
  toggleProfile,
  addCustomDomain,
  removeCustomDomain,
  findProfileForDomain,
  getInstalledProfiles,
  isDebugMode,
  setDebugMode,
  saveDebugProfileYaml,
  getDebugProfileYaml,
  saveDebugMatchDomain,
  getDebugMatchDomain,
  getDebugProfile,
  findProfileForDomainWithDebug,
} from './manager';

export { matchPage, deepQuerySelectorAll } from './matcher';
