import { afterEach, expect, it } from 'vitest';
import { usdcAddress } from '../../src/config.js';
import { restoreEnv, setEnv } from '../helpers/env.js';

afterEach(restoreEnv);

it('defaults to a well-formed Stellar issuer address', () => {
  // Blank, not undefined: config treats both as unset, but mcp/.env would fill in undefined.
  setEnv({ USDC_TRUSTLINE_ADDRESS: ' ', NEXT_PUBLIC_USDC_ADDRESS: ' ' });
  expect(usdcAddress()).toMatch(/^G[A-Z2-7]{55}$/);
});
