import { describe, expect, it } from 'vitest';
import { seedLanguage } from './languageSeed';

describe('seedLanguage', () => {
  it('starts the English page in English', () => {
    expect(seedLanguage('en')).toBe('en');
    expect(seedLanguage('en-US')).toBe('en');
    expect(seedLanguage('EN')).toBe('en');
  });

  it('starts every other page in Thai', () => {
    for (const lang of ['th', 'th-TH', '', 'eng', 'fr']) {
      expect(seedLanguage(lang)).toBe('th');
    }
  });
});
