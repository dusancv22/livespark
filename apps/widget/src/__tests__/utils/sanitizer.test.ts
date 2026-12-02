import { describe, it, expect } from 'vitest';
import { escapeHtml, sanitizeHtml, renderSafeText } from '../../utils/sanitizer';

/**
 * Renders `html` the way the widget does (MessageBubble puts sanitised text into a div with
 * innerHTML) and checks that it produced no elements at all and shows `original` verbatim.
 * With no element there is no attribute, event handler or URL that could ever run, so words
 * such as "javascript:" or "onerror=" are left behind only as visible, inert text.
 */
const expectRendersAsPlainText = (html: string, original: string) => {
  const host = document.createElement('div');
  host.innerHTML = html;

  expect(host.children).toHaveLength(0);
  expect(host.textContent).toBe(original);
};

/** None of the characters that can open a tag or end a quoted attribute survive. */
const expectNoMarkupCharacters = (html: string) => {
  expect(html).not.toMatch(/[<>"']/);
};

describe('sanitizer', () => {
  describe('escapeHtml', () => {
    it('should escape basic HTML entities', () => {
      const input = '<script>alert("xss")</script>';
      const expected = '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;';
      
      expect(escapeHtml(input)).toBe(expected);
    });

    it('should escape ampersands', () => {
      const input = 'Tom & Jerry';
      const expected = 'Tom &amp; Jerry';
      
      expect(escapeHtml(input)).toBe(expected);
    });

    it('should escape quotes', () => {
      const input = `He said "Hello" and she said 'Hi'`;
      const expected = `He said &quot;Hello&quot; and she said &#39;Hi&#39;`;
      
      expect(escapeHtml(input)).toBe(expected);
    });

    it('should handle empty string', () => {
      expect(escapeHtml('')).toBe('');
    });

    it('should handle plain text without HTML', () => {
      const input = 'This is plain text';
      expect(escapeHtml(input)).toBe(input);
    });

    it('should handle multiple HTML entities', () => {
      const input = `<div class="test" onclick='alert("xss")'>Content & more</div>`;
      const expected = `&lt;div class=&quot;test&quot; onclick=&#39;alert(&quot;xss&quot;)&#39;&gt;Content &amp; more&lt;/div&gt;`;
      
      expect(escapeHtml(input)).toBe(expected);
    });

    it('should handle Unicode characters safely', () => {
      const input = 'Hello 世界 🌍';
      expect(escapeHtml(input)).toBe(input); // Unicode should be preserved
    });

    it('should handle special characters that should not be escaped', () => {
      const input = 'Price: $19.99 (20% off!)';
      expect(escapeHtml(input)).toBe(input);
    });
  });

  describe('sanitizeHtml', () => {
    it('should escape HTML content by default', () => {
      const input = '<script>alert("malicious")</script>';
      const expected = '&lt;script&gt;alert(&quot;malicious&quot;)&lt;/script&gt;';
      
      expect(sanitizeHtml(input)).toBe(expected);
    });

    it('should handle complex HTML structures', () => {
      const input = `
        <div class="malicious" onclick="stealData()">
          <script src="malicious.js"></script>
          <img src="x" onerror="alert('xss')">
          Content here
        </div>
      `;
      
      const result = sanitizeHtml(input);
      
      // Should not contain any unescaped HTML
      expect(result).not.toMatch(/<\w/);
      expect(result).toContain('&lt;');
      expect(result).toContain('&gt;');
    });

    it('should handle options parameter gracefully', () => {
      const input = '<b>Bold text</b>';
      const options = { allowedTags: ['b'] }; // Currently not implemented
      
      // Should still escape everything for security
      const result = sanitizeHtml(input, options);
      expect(result).toBe('&lt;b&gt;Bold text&lt;/b&gt;');
    });

    it('should handle empty input', () => {
      expect(sanitizeHtml('')).toBe('');
    });

    it('should preserve safe content', () => {
      const input = 'This is safe content with numbers 123 and symbols @#$%';
      expect(sanitizeHtml(input)).toBe(input);
    });

    it('should handle data: URLs in attributes', () => {
      const input = '<img src="data:image/svg+xml;base64,PHN2Zz4K" alt="test">';
      const result = sanitizeHtml(input);
      
      expect(result).not.toContain('src="data:');
      expect(result).toContain('&lt;img');
    });

    it('should neutralise javascript: URLs by escaping the whole tag', () => {
      const input = '<a href="javascript:alert(\'xss\')">Click me</a>';
      const result = sanitizeHtml(input);

      expect(result).toBe('&lt;a href=&quot;javascript:alert(&#39;xss&#39;)&quot;&gt;Click me&lt;/a&gt;');
      expectNoMarkupCharacters(result);
      // No <a> element is ever created, so the URL can't be followed
      expectRendersAsPlainText(result, input);
    });

    it('should neutralise style attributes with CSS injection attempts', () => {
      const input = '<div style="background: url(javascript:alert(1))">Content</div>';
      const result = sanitizeHtml(input);

      expect(result).toBe('&lt;div style=&quot;background: url(javascript:alert(1))&quot;&gt;Content&lt;/div&gt;');
      expectNoMarkupCharacters(result);
      // No element means no style attribute is applied
      expectRendersAsPlainText(result, input);
    });
  });

  describe('renderSafeText', () => {
    it('should convert line breaks to <br> tags', () => {
      const input = 'Line 1\nLine 2\nLine 3';
      const expected = 'Line 1<br>Line 2<br>Line 3';
      
      expect(renderSafeText(input)).toBe(expected);
    });

    it('should escape HTML and convert line breaks', () => {
      const input = '<script>alert("xss")</script>\nSecond line';
      const expected = '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;<br>Second line';
      
      expect(renderSafeText(input)).toBe(expected);
    });

    it('should handle Windows-style line breaks', () => {
      const input = 'Line 1\r\nLine 2\r\nLine 3';
      // The function currently only handles \n, but this test documents the behavior
      const result = renderSafeText(input);
      
      expect(result).toContain('<br>');
      // Note: \r characters will remain as-is, which might need addressing
    });

    it('should handle multiple consecutive line breaks', () => {
      const input = 'Line 1\n\n\nLine 2';
      const expected = 'Line 1<br><br><br>Line 2';
      
      expect(renderSafeText(input)).toBe(expected);
    });

    it('should handle empty string', () => {
      expect(renderSafeText('')).toBe('');
    });

    it('should handle text without line breaks', () => {
      const input = 'Single line text';
      expect(renderSafeText(input)).toBe(input);
    });

    it('should handle HTML entities and line breaks together', () => {
      const input = 'Message with "quotes" & symbols\nSecond line with <tags>';
      const expected = 'Message with &quot;quotes&quot; &amp; symbols<br>Second line with &lt;tags&gt;';
      
      expect(renderSafeText(input)).toBe(expected);
    });
  });

  describe('Security tests', () => {
    it('should prevent XSS through script injection', () => {
      const maliciousInputs = [
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(\'xss\')">',
        '<div onclick="stealData()">Click me</div>',
        '<iframe src="javascript:alert(1)"></iframe>',
        '<object data="javascript:alert(1)"></object>',
        '<embed src="javascript:alert(1)">',
        '<link rel="stylesheet" href="javascript:alert(1)">',
        '<style>@import "javascript:alert(1)";</style>',
      ];

      maliciousInputs.forEach(input => {
        const result = sanitizeHtml(input);

        // Exactly what escapeHtml produces: every special character encoded
        expect(result).toBe(escapeHtml(input));
        expect(result).not.toMatch(/<script/i);
        expectNoMarkupCharacters(result);
        expect(result).toContain('&lt;');

        // Rendered, it creates no element (no <script>, <img onerror>, <iframe>, <object>,
        // <embed>, <link> or <style>), so neither handlers nor javascript: URLs can run
        expectRendersAsPlainText(result, input);
      });
    });

    it('should handle attempted HTML entity bypasses', () => {
      // Each "&" is escaped, so pre-encoded entities are shown literally instead of being
      // decoded back into a <script> tag when rendered
      const cases = [
        {
          input: '&lt;script&gt;alert("xss")&lt;/script&gt;',
          expected: '&amp;lt;script&amp;gt;alert(&quot;xss&quot;)&amp;lt;/script&amp;gt;',
        },
        {
          input: '&#60;script&#62;alert("xss")&#60;/script&#62;',
          expected: '&amp;#60;script&amp;#62;alert(&quot;xss&quot;)&amp;#60;/script&amp;#62;',
        },
        {
          input: '&#x3C;script&#x3E;alert("xss")&#x3C;/script&#x3E;',
          expected: '&amp;#x3C;script&amp;#x3E;alert(&quot;xss&quot;)&amp;#x3C;/script&amp;#x3E;',
        },
      ];

      cases.forEach(({ input, expected }) => {
        const result = sanitizeHtml(input);

        expect(result).toBe(expected);
        expectNoMarkupCharacters(result);
        expectRendersAsPlainText(result, input);
      });
    });

    it('should handle Unicode homograph attacks', () => {
      // Using lookalike characters that might fool visual inspection
      const input = '<ѕcript>alert("xss")</ѕcript>'; // Cyrillic 's'
      const result = sanitizeHtml(input);
      
      expect(result).toContain('&lt;ѕcript&gt;');
      expect(result).not.toMatch(/<[^&]/); // No unescaped opening brackets
    });

    it('should maintain security with very long inputs', () => {
      const longInput = '<script>' + 'a'.repeat(10000) + 'alert("xss")' + '</script>';
      const result = sanitizeHtml(longInput);
      
      expect(result).toContain('&lt;script&gt;');
      expect(result).not.toContain('<script>');
      expect(result.length).toBeGreaterThan(longInput.length); // Due to HTML escaping
    });
  });

  describe('Performance considerations', () => {
    it('should handle reasonable text sizes efficiently', () => {
      const moderateText = 'This is a moderate length message. '.repeat(100);
      const start = performance.now();
      
      const result = sanitizeHtml(moderateText);
      
      const end = performance.now();
      const duration = end - start;
      
      expect(result).toBe(moderateText); // No HTML to escape
      expect(duration).toBeLessThan(10); // Should be very fast for simple cases
    });
  });
});