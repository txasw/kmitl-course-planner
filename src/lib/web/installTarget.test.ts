import { describe, expect, it } from 'vitest';
import { installTarget, type InstallTarget } from './installTarget';

interface Case {
  name: string;
  userAgent: string;
  userAgentData?: unknown;
  maxTouchPoints?: number;
  target: InstallTarget | null;
}

const DESKTOP_LINUX_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CASES: readonly Case[] = [
  {
    name: 'iPhone Safari',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    target: null,
  },
  {
    name: 'iPhone Chrome',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    target: null,
  },
  {
    name: 'iPhone Firefox',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
    target: null,
  },
  {
    name: 'iPad in desktop mode',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    target: null,
  },
  {
    name: 'macOS Safari',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    target: null,
  },
  {
    name: 'Chrome on Android',
    userAgent:
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    userAgentData: { mobile: true },
    target: null,
  },
  {
    // The desktop site sends the desktop Linux string with hints that say Linux and
    // not mobile, so only the touch screen tells it from a computer.
    name: 'Chrome on Android asking for the desktop site',
    userAgent: DESKTOP_LINUX_CHROME,
    userAgentData: { mobile: false, platform: 'Linux' },
    maxTouchPoints: 5,
    target: null,
  },
  {
    name: 'desktop Chrome on Linux',
    userAgent: DESKTOP_LINUX_CHROME,
    userAgentData: { mobile: false, platform: 'Linux' },
    target: 'chromium',
  },
  {
    name: 'Chrome on a touch screen ChromeOS laptop',
    userAgent:
      'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    userAgentData: { mobile: false, platform: 'Chrome OS' },
    maxTouchPoints: 10,
    target: 'chromium',
  },
  {
    name: 'Chrome on a touch screen Windows laptop',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    userAgentData: { mobile: false, platform: 'Windows' },
    maxTouchPoints: 10,
    target: 'chromium',
  },
  {
    name: 'Firefox on Android',
    userAgent:
      'Mozilla/5.0 (Android 14; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0',
    target: 'firefox',
  },
  {
    name: 'desktop Chrome',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    userAgentData: { mobile: false, brands: [] },
    target: 'chromium',
  },
  {
    name: 'Edge',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    userAgentData: { mobile: false },
    target: 'chromium',
  },
  {
    name: 'Opera',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0',
    target: 'chromium',
  },
  {
    name: 'desktop Firefox',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0',
    target: 'firefox',
  },
];

describe('installTarget', () => {
  it.each(CASES)(
    'reads $name',
    ({ userAgent, userAgentData, maxTouchPoints = 0, target }) => {
      expect(installTarget({ userAgent, userAgentData, maxTouchPoints })).toBe(
        target,
      );
    },
  );

  it('counts malformed client hints as absent', () => {
    const userAgent =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    for (const userAgentData of [null, 'mobile', { mobile: 'yes' }, 1]) {
      expect(
        installTarget({ userAgent, userAgentData, maxTouchPoints: 0 }),
      ).toBe('chromium');
    }
  });

  it('gives no target for an empty or unknown user agent', () => {
    expect(
      installTarget({
        userAgent: '',
        userAgentData: undefined,
        maxTouchPoints: 0,
      }),
    ).toBe(null);
    expect(
      installTarget({
        userAgent: 'curl/8.10.1',
        userAgentData: undefined,
        maxTouchPoints: 0,
      }),
    ).toBe(null);
  });
});
