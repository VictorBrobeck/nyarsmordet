import { describe, expect, it } from 'vitest';
import { chooseTransport } from '../src/net/select';

describe('chooseTransport', () => {
  it('Supabase när URL och nyckel finns, annars lokal; ?transport=local tvingar lokal', () => {
    expect(chooseTransport({ url: 'https://x.supabase.co', key: 'k' })).toBe('supabase');
    expect(chooseTransport({ url: 'https://x.supabase.co' })).toBe('local');
    expect(chooseTransport({})).toBe('local');
    expect(chooseTransport({ url: 'https://x.supabase.co', key: 'k', search: 'transport=local' })).toBe('local');
  });
});
