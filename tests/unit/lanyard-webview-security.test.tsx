import {
  LANYARD_ORIGIN_WHITELIST,
  buildLanyardHtml,
  escapeInlineJson,
  shouldAllowLanyardRequest,
} from '../../src/components/Lanyard';

const CSP_CONTENT =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none';";

describe('Lanyard WebView hardening', () => {
  it('injects a restrictive Content-Security-Policy meta tag', () => {
    const html = buildLanyardHtml(escapeInlineJson({ fullName: 'Ada Lovelace' }));

    expect(html).toContain('<meta http-equiv="Content-Security-Policy"');
    expect(html).toContain(CSP_CONTENT);
  });

  it('escapes a hostile fullName so it cannot break out of the inline script', () => {
    const hostile = '</script><script>alert(1)</script>';
    const html = buildLanyardHtml(escapeInlineJson({ fullName: hostile }));

    expect(html).not.toContain(hostile);
    expect(html).toContain('\\u003c/script>\\u003cscript>alert(1)\\u003c/script>');
  });

  it('uses a local-only origin whitelist', () => {
    expect(LANYARD_ORIGIN_WHITELIST).toEqual(['about:blank', 'data:']);
  });

  it('rejects every external or arbitrary navigation URL', () => {
    expect(shouldAllowLanyardRequest({ url: 'about:blank' })).toBe(true);
    expect(
      shouldAllowLanyardRequest({ url: 'data:text/html;base64,PHN2Zz48L3N2Zz4=' })
    ).toBe(true);

    for (const url of [
      'https://evil.example',
      'http://evil.example',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'tel:+123',
      'https://myccs.supabase.co',
    ]) {
      expect(shouldAllowLanyardRequest({ url })).toBe(false);
    }
  });
});
