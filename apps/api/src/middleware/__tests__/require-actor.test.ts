import { describe, expect, it } from 'vitest';
import { isAgentRouteAllowed } from '../require-actor.js';

const allowed: Array<[string, string]> = [
  ['POST', '/api/agent/approvals'],
  ['GET', '/api/agent/approvals/abc?poll=1'],
  ['GET', '/api/agent/limits'],
  ['POST', '/api/v1/bookings/hold'],
  ['POST', '/api/v1/bookings'],
  ['POST', '/api/v1/bookings/abc/submit'],
];
const denied: Array<[string, string]> = [
  ['GET', '/api/agent/approvals'],
  ['POST', '/api/agent/approvals/abc/approve'],
  ['PUT', '/api/agent/limits'],
  ['POST', '/api/v1/bookings/internal/holds/expire'],
  ['GET', '/api/escrow/dispute?x=/api/agent/limits'],
  ['GET', '/x/api/agent/limits'],
];

describe('agent allow list', () => {
  it.each(allowed)('allows %s %s', (method, url) => expect(isAgentRouteAllowed(method, url)).toBe(true));
  it.each(denied)('denies %s %s', (method, url) => expect(isAgentRouteAllowed(method, url)).toBe(false));
});
