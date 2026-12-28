import { useEffect, useState } from 'react';
import { readMainWindowPreferences } from '../services/mainWindowPreferences';
import { fetchDistributionVersion, scheduleUpdateChecks } from '../utils/distribution';

// Share one verified result across About, Classic and Modern navigation.
export function useDistributionRelease(enabled: boolean): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) {
      setVersion(null);
      return;
    }
    let disposed = false;
    let networkEnabled: boolean | undefined;
    let revision = 0;
    let active: AbortController | undefined;
    const check = async () => {
      if (!networkEnabled || disposed) return;
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const next = await fetchDistributionVersion(controller.signal);
        if (!disposed && active === controller) setVersion(next);
      } finally {
        clearTimeout(timeout);
      }
    };
    let stop: (() => void) | undefined;
    const sync = async (event?: Event) => {
      const request = ++revision;
      const preferences = await readMainWindowPreferences(event).catch(() => null);
      const allowed = preferences?.external_network_enabled === true;
      if (disposed || request !== revision || allowed === networkEnabled) return;
      networkEnabled = allowed;
      stop?.();
      active?.abort();
      active = undefined;
      setVersion(null);
      stop = scheduleUpdateChecks(allowed, check);
    };
    void sync();
    window.addEventListener('config-updated', sync);
    return () => {
      disposed = true;
      stop?.();
      active?.abort();
      window.removeEventListener('config-updated', sync);
    };
  }, [enabled]);
  return enabled ? version : null;
}
