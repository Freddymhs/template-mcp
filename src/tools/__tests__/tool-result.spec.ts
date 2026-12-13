import { describe, expect, it } from 'vitest';
import { toolError, toolSuccess } from '@common/errors.js';

describe('tool result helpers', () => {
  it('toolSuccess wraps text content', () => {
    expect(toolSuccess('ok')).toEqual({
      content: [{ type: 'text', text: 'ok' }],
    });
  });

  it('toolError flags the result as error', () => {
    const result = toolError('falló');
    expect(result.isError).toBe(true);
    expect(result.content[0]).toEqual({ type: 'text', text: 'Error: falló' });
  });
});
