import { describe, expect, it, vi } from 'vitest';
import { CrmExceptionFilter } from './errors';

const run = (exception: unknown) => {
  const json = vi.fn<(body: unknown) => void>();
  const status = vi.fn<(code: number) => { json: typeof json }>(() => ({ json }));
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }), getRequest: () => ({ originalUrl: '/api/v1/objects/prospect/records/batch' }) }),
  };
  new CrmExceptionFilter().catch(exception, host as never);
  return { status: status.mock.calls[0]?.[0], body: json.mock.calls[0]?.[0] };
};

describe('CrmExceptionFilter', () => {
  it('answers 413 for a body over the parser limit, not a generic 500', () => {
    // What body-parser throws for an oversized JSON body.
    const tooLarge = Object.assign(new Error('request entity too large'), { type: 'entity.too.large', status: 413 });
    const { status, body } = run(tooLarge);
    expect(status).toBe(413);
    expect(body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE', message: expect.stringContaining('fewer items') });
  });

  it('still hides the detail of an error it does not know', () => {
    const { status, body } = run(new Error('boom'));
    expect(status).toBe(500);
    expect(body).toMatchObject({ code: 'INTERNAL_ERROR', message: 'Something went wrong' });
  });
});
