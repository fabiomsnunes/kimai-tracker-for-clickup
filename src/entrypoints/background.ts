/**
 * Background service worker — single source of truth for API calls and timer state.
 *
 * All Kimai API interactions are routed through this service worker.
 * Content scripts and popup communicate via typed messages.
 */

import * as api from '~/lib/api/client';
import { activeTimesheet } from '~/lib/storage';

import type { BackgroundMessage, MessageResponseMap } from '~/lib/messages';

const LOG_PREFIX = '[kimai-bp:background]';

export default defineBackground(() => {
  console.log(`${LOG_PREFIX} Service worker started`);

  // -------------------------------------------------------------------------
  // Message handler
  // -------------------------------------------------------------------------

  browser.runtime.onMessage.addListener((message, _sender) => {
    const msg = message as BackgroundMessage;
    console.log(`${LOG_PREFIX} Received message:`, msg.type);
    return handleMessage(msg);
  });

  async function handleMessage(
    message: BackgroundMessage,
  ): Promise<MessageResponseMap[typeof message.type]> {
    switch (message.type) {
      case 'Ping':
        return api.ping();

      case 'TestConnection':
        return api.ping();

      case 'GetActiveTimesheets': {
        const result = await api.getActiveTimesheets();
        // Update cached active timesheet
        if (result.data && result.data.length > 0) {
          await activeTimesheet.setValue(result.data[0] ?? null);
        } else if (result.data) {
          await activeTimesheet.setValue(null);
        }
        return result;
      }

      case 'GetRecentTimesheets':
        return api.getRecentTimesheets(message.page, message.size);

      case 'StartTimer': {
        const result = await api.startTimesheet(message.data);
        if (result.data) {
          await activeTimesheet.setValue(result.data);
        }
        return result;
      }

      case 'StopTimer': {
        const result = await api.stopTimesheet(message.id);
        if (result.data) {
          await activeTimesheet.setValue(null);
        }
        return result;
      }

      case 'RestartTimer': {
        const result = await api.restartTimesheet(message.id);
        if (result.data) {
          await activeTimesheet.setValue(result.data);
        }
        return result;
      }

      case 'FetchCustomers':
        return api.getCustomers(message.term ? { term: message.term } : undefined);

      case 'FetchProjects':
        return api.getProjects(message.customer ? { customer: message.customer } : undefined);

      case 'FetchActivities':
        return api.getActivities(message.project ? { project: message.project } : undefined);

      case 'FindTags':
        return api.findTags(message.name ? { name: message.name } : undefined);

      default: {
        const _exhaustive: never = message;
        console.error(`${LOG_PREFIX} Unknown message type:`, _exhaustive);
        return Promise.resolve({ error: 'Unknown message type' });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Periodic active timer check (every 60 seconds)
  // -------------------------------------------------------------------------

  browser.alarms.create('checkActiveTimer', { periodInMinutes: 1 });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === 'checkActiveTimer') {
      const result = await api.getActiveTimesheets();
      if (result.data) {
        const active = result.data.length > 0 ? (result.data[0] ?? null) : null;
        await activeTimesheet.setValue(active);
      }
    }
  });
});
