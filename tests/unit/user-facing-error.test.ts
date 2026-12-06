import { z } from 'zod';
import { formatUserFacingError } from '../../src/utils/userFacingError';

describe('formatUserFacingError', () => {
  it('extracts the first human message from a ZodError without leaking JSON', () => {
    const schema = z.object({
      email: z.string().email('Use your @lpunetwork.edu.ph email address.'),
      token: z.string().regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code.'),
    });

    const result = schema.safeParse({ email: 'bad', token: '12' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(formatUserFacingError(result.error)).toBe(
        'Use your @lpunetwork.edu.ph email address.'
      );
    }
  });

  it('extracts human message from a serialized ZodError JSON string', () => {
    const serialized = JSON.stringify([
      {
        code: 'custom',
        path: ['email'],
        message: 'Signup restricted to verified @lpunetwork.edu.ph institutional accounts.',
      },
      {
        code: 'invalid_format',
        path: ['token'],
        message: 'OTP must be a 6-digit numeric code.',
      },
    ]);

    const message = formatUserFacingError(new Error(serialized));
    expect(message).toBe(
      'Signup restricted to verified @lpunetwork.edu.ph institutional accounts.'
    );
    expect(message).not.toContain('"code"');
  });

  it('maps raw HTTP 404/500/401/403/429 status codes to human-centered guidance', () => {
    expect(
      formatUserFacingError(new Error('Failed to load certification keys (404).'))
    ).toBe(
      'This feature is temporarily unavailable. Please pull to refresh or try again later.'
    );
    expect(formatUserFacingError(new Error('HTTP 500 Internal Server Error'))).toBe(
      'We ran into a temporary server issue. Please try again in a moment.'
    );
    expect(formatUserFacingError(new Error('Request failed (401)'))).toBe(
      'Your session has expired. Please sign in again to continue.'
    );
    expect(formatUserFacingError(new Error('Status 403 Forbidden'))).toBe(
      "You don't have permission to perform this action."
    );
    expect(formatUserFacingError(new Error('HTTP 429 rate limit exceeded'))).toBe(
      'Too many attempts right now. Please wait a moment and try again.'
    );
  });

  it('hides Postgres/PostgREST codes and raw JS runtime errors', () => {
    expect(
      formatUserFacingError(
        new Error('new row violates row-level security policy for table "announcements"')
      )
    ).toBe("You don't have permission to perform this action.");
    expect(
      formatUserFacingError(new Error('PGRST116: JSON object requested, multiple rows'))
    ).toBe('Something went wrong. Please try again.');
    expect(
      formatUserFacingError(new TypeError('Network request failed'))
    ).toBe('Unable to connect right now. Check your internet connection and try again.');
  });

  it('preserves already clean human-readable messages', () => {
    expect(formatUserFacingError(new Error('Invalid OTP code'))).toBe(
      'Invalid OTP code'
    );
    expect(formatUserFacingError(new Error('Invalid login credentials'))).toBe(
      'Invalid login credentials'
    );
  });
});
