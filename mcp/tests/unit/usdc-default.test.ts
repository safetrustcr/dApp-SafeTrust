import { afterEach, expect, it } from 'vitest';
import { usdcAddress } from '../../src/config.js';
import { restoreEnv, setEnv } from '../helpers/env.js';

afterEach(restoreEnv);

it('defaults to a well-formed Stellar issuer address', () => {
  setEnv({ USDC_TRUSTLINE_ADDRESS: undefined, NEXT_PUBLIC_USDC_ADDRESS: undefined });
  expect(usdcAddress()).toMatch(/^G[A-Z2-7]{55}$/);
});
