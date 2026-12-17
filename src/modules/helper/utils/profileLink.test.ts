import { describe, expect, it } from 'vitest';
import { profileLink } from './profileLink.ts';

describe('profileLink', () => {
  it('links to the profile and escapes the name', () => {
    const html = profileLink({ _id: 'u1', name: '<b>Ann</b>' });
    expect(html).toBe('<a class="profile-link" href="#user:u1">&lt;b&gt;Ann&lt;/b&gt;</a>');
  });

  it('leaves a removed user as plain text', () => {
    expect(profileLink({ _id: 'remote', name: 'Remote User' })).toBe('Remote User');
  });
});
