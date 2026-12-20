// @vitest-environment jsdom
/* eslint-disable @next/next/no-img-element */
/**
 * EscrowDetailView runs every escrow action through the real useEscrowAction
 * hook and reports progress with WalletSigningStatus. Only the network
 * (fetch), the wallet signer and the escrow data source are mocked.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ADDRESS = `G${'A'.repeat(55)}`;
const SENDER = `G${'S'.repeat(55)}`;
const RECEIVER = `G${'R'.repeat(55)}`;
const HOST_ADDRESS = `G${'B'.repeat(55)}`;
const GUEST_ADDRESS = `G${'C'.repeat(55)}`;

const mocks = vi.hoisted(() => ({
  signXDR: vi.fn<(xdr: string, passphrase?: string) => Promise<string>>(),
  refetch: vi.fn(async () => ({})),
  data: null as unknown,
  hotelData: undefined as unknown,
  address: `G${'A'.repeat(55)}`,
  disputeDetails: null as unknown,
}));

vi.mock('@/lib/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'token-abc' } },
}));
vi.mock('@/components/auth/wallet/hooks/wallet.hook', () => ({
  useWallet: () => ({ signXDR: mocks.signXDR }),
}));
vi.mock('@/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ address: mocks.address, walletType: 'freighter', isReady: true }),
}));
vi.mock('@apollo/client', () => ({
  useQuery: () => ({ data: mocks.data, loading: false, error: undefined, refetch: mocks.refetch }),
}));
vi.mock('@/graphql/queries/escrow-queries', () => ({ GET_ESCROW_BY_ANY_ID: {} }));
vi.mock('@/hooks/use-hotel-escrow-resource', () => ({
  useHotelEscrowResource: () => ({ data: mocks.hotelData, loading: false, error: undefined, refetch: mocks.refetch }),
}));
vi.mock('@/hooks/use-escrow-stream', () => ({ useEscrowStream: () => ({ streamData: null }) }));
vi.mock('@/components/ui/image', () => ({ default: () => null, Image: () => null }));
vi.mock('@/components/escrow/PdfExportButton', () => ({ PdfExportButton: () => null }));
vi.mock('@/components/escrow/views/EscrowPendingView', () => ({ EscrowPendingView: () => null }));
vi.mock('@/components/escrow/views/EscrowStatusView', () => ({ EscrowStatusView: () => null }));

import EscrowDetailView from './EscrowDetailView';

const fetchMock = vi.fn();
/** fetch calls other than the dispute-details lookup, in order. */
const actionCalls = () =>
  fetchMock.mock.calls.filter(([url]) => !String(url).includes('/api/escrow/dispute?'));

/** Waits for the balance, then enters a guest/host split. */
async function enterSplit(guest: string, host: string) {
  await waitFor(() => expect(screen.getByTestId('split-balance').textContent).toBe('100 USDC'));
  fireEvent.change(screen.getByLabelText('Guest (approver)'), { target: { value: guest } });
  fireEvent.change(screen.getByLabelText('Host (service provider)'), { target: { value: host } });
}

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function escrowData(status: string, roles: Record<string, string>) {
  return {
    escrows: [
      {
        id: 'escrow-1',
        contract_id: 'CONTRACT',
        engagement_id: 'eng-1',
        amount: 100,
        status,
        sender_address: SENDER,
        receiver_address: RECEIVER,
        apartment: { id: 'apt-1', name: 'Flat', owner: null },
      },
    ],
    trustlessWorkEscrows: [{ ...roles, milestones: [{ milestoneId: 'check_in', status: 'pending' }] }],
  };
}

const params = { id: 'apt-1', escrowId: 'eng-1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.address = ADDRESS;
  mocks.data = null;
  mocks.hotelData = undefined;
  mocks.signXDR.mockResolvedValue('SIGNED_XDR');
  mocks.disputeDetails = {
    engagementId: 'eng-1',
    status: 'disputed',
    amount: 100,
    onChainBalance: 100,
    dispute: { reason: 'Property not as described: no hot water', evidence: [], openedBy: SENDER, openedAt: null, recordHash: 'h' },
  };
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (String(url).includes('/api/escrow/dispute?')) return jsonResponse(mocks.disputeDetails);
    return String(url).includes('/send-transaction')
      ? jsonResponse({ txHash: 'hash-1', status: 'submitted' })
      : jsonResponse({ unsignedXdr: 'XDR-1', networkPassphrase: 'Test SDF Network ; September 2015' });
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('EscrowDetailView signing status', () => {
  it('resolves a dispute through useEscrowAction and shows WalletSigningStatus', async () => {
    mocks.data = escrowData('disputed', { resolver: ADDRESS });
    let releaseSignature!: (signed: string) => void;
    mocks.signXDR.mockImplementationOnce(
      () => new Promise<string>((resolve) => { releaseSignature = resolve; }),
    );

    render(<EscrowDetailView params={params} />);
    await enterSplit('60', '40');
    fireEvent.click(screen.getByRole('button', { name: 'Resolve Dispute' }));

    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toContain('Resolving dispute: Confirm in your wallet'));
    expect(status.getAttribute('aria-live')).toBe('polite');

    // Build request: same route and body as before, now with an Idempotency-Key.
    // Build request: roles, not addresses — the API maps them to the escrow's own wallets.
    const [buildUrl, buildInit] = actionCalls()[0] as [string, { headers: Record<string, string>; body: string }];
    expect(buildUrl).toContain('/api/escrow/resolve-dispute');
    expect(buildInit.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(buildInit.body)).toEqual({
      engagementId: 'eng-1',
      distributions: [
        { role: 'approver', amount: 60 },
        { role: 'serviceProvider', amount: 40 },
      ],
    });
    expect(mocks.signXDR).toHaveBeenCalledWith('XDR-1', 'Test SDF Network ; September 2015');

    await act(async () => releaseSignature('SIGNED_XDR'));

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Resolving dispute: Done'));
    const [submitUrl, submitInit] = actionCalls()[1] as [string, { body: string }];
    expect(submitUrl).toContain('/api/escrow/send-transaction');
    expect(JSON.parse(submitInit.body)).toMatchObject({ signedXdr: 'SIGNED_XDR', action: 'resolve_dispute' });
    await waitFor(() => expect(mocks.refetch).toHaveBeenCalled());
  });

  it('shows the cancelled-signature message, focuses retry, and retries without a second build', async () => {
    mocks.data = escrowData('created', { approver: ADDRESS });
    const { WalletRejectedError } = await import('@/lib/wallet/errors');
    mocks.signXDR.mockRejectedValueOnce(new WalletRejectedError());

    render(<EscrowDetailView params={params} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fund Escrow' }));

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('You cancelled the signature.'));
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(retry);

    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Funding escrow: Done'));

    const buildCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/escrow/fund'));
    expect(buildCalls).toHaveLength(1);
    expect(mocks.refetch).toHaveBeenCalled();
  });

  it('retries a dispute resolution with the current split, not the cancelled one', async () => {
    mocks.data = escrowData('disputed', { resolver: ADDRESS });
    const { WalletRejectedError } = await import('@/lib/wallet/errors');
    mocks.signXDR.mockRejectedValueOnce(new WalletRejectedError());

    render(<EscrowDetailView params={params} />);
    await enterSplit('60', '40');
    fireEvent.click(screen.getByRole('button', { name: 'Resolve Dispute' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('You cancelled the signature.'));

    // Change the split, then retry: the new 20/80 split is built and signed.
    fireEvent.change(screen.getByLabelText('Guest (approver)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Host (service provider)'), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Resolving dispute: Done'));

    const builds = fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/escrow/resolve-dispute')) as [
      string,
      { headers: Record<string, string>; body: string },
    ][];
    expect(builds).toHaveLength(2);
    expect(JSON.parse(builds[1][1].body).distributions).toEqual([
      { role: 'approver', amount: 20 },
      { role: 'serviceProvider', amount: 80 },
    ]);
    expect(builds[1][1].headers['Idempotency-Key']).not.toBe(builds[0][1].headers['Idempotency-Key']);
    // A failed attempt does not refresh; the successful retry does, once.
    await waitFor(() => expect(mocks.refetch).toHaveBeenCalledTimes(1));
  });

  it('retries an unchanged dispute resolution without a second build', async () => {
    mocks.data = escrowData('disputed', { resolver: ADDRESS });
    const { WalletRejectedError } = await import('@/lib/wallet/errors');
    mocks.signXDR.mockRejectedValueOnce(new WalletRejectedError());

    render(<EscrowDetailView params={params} />);
    await enterSplit('60', '40');
    fireEvent.click(screen.getByRole('button', { name: 'Resolve Dispute' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('You cancelled the signature.'));

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Resolving dispute: Done'));

    const builds = fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/escrow/resolve-dispute'));
    expect(builds).toHaveLength(1);
    expect(mocks.signXDR).toHaveBeenCalledTimes(2);
  });

  it('shows the conflict message on a 409 and refetches the escrow', async () => {
    mocks.data = escrowData('created', { approver: ADDRESS });
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('/send-transaction')
        ? jsonResponse({ error: 'Escrow changed. Refresh and retry' }, 409)
        : jsonResponse({ unsignedXdr: 'XDR-1' }),
    );

    render(<EscrowDetailView params={params} />);
    expect(mocks.refetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fund Escrow' }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('The escrow changed. Showing the latest status.'),
    );
    expect(screen.getByRole('status').textContent).not.toContain('Refresh and retry');
    await waitFor(() => expect(mocks.refetch).toHaveBeenCalled());
  });
});

describe('EscrowDetailView disputes (#598)', () => {
  it('lets the guest open a dispute with a reason after a confirmation step', async () => {
    mocks.data = escrowData('funded', { approver: ADDRESS, resolver: 'PLATFORM' });
    render(<EscrowDetailView params={params} />);

    const open = screen.getByRole('button', { name: 'Open Dispute' }) as HTMLButtonElement;
    expect(open.disabled).toBe(true); // a reason is required
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Other' } });
    fireEvent.change(screen.getByLabelText('Your reason'), { target: { value: 'Noise all night' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Construction next door' } });
    expect(screen.getByText('22 of 500 characters')).toBeTruthy();
    fireEvent.click(open);

    expect(screen.getByText(/stays locked in the escrow until the platform resolves/)).toBeTruthy();
    expect(actionCalls()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and open dispute' }));

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Opening dispute: Done'));
    const [buildUrl, buildInit] = actionCalls()[0] as [string, { body: string }];
    expect(buildUrl).toContain('/api/escrow/dispute');
    expect(JSON.parse(buildInit.body)).toEqual({ engagementId: 'eng-1', reason: 'Noise all night: Construction next door' });
  });

  it('lets the host open a dispute too', () => {
    mocks.data = escrowData('milestone_approved', { marker: ADDRESS, resolver: 'PLATFORM' });
    render(<EscrowDetailView params={params} />);
    expect(screen.getByRole('form', { name: 'Open a dispute' })).toBeTruthy();
  });

  it('never offers "Open a dispute" to the platform wallet', () => {
    mocks.data = escrowData('funded', { approver: ADDRESS, resolver: ADDRESS });
    render(<EscrowDetailView params={params} />);
    expect(screen.queryByRole('form', { name: 'Open a dispute' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Dispute' })).toBeNull();
  });

  it('shows the resolver the reason and blocks submit until the split equals the on-chain balance', async () => {
    mocks.data = escrowData('disputed', { resolver: ADDRESS });
    mocks.disputeDetails = {
      engagementId: 'eng-1', status: 'disputed', amount: 100, onChainBalance: 99.9999999,
      dispute: { reason: 'Property not as described: no hot water', evidence: [], openedBy: SENDER, openedAt: null, recordHash: 'h' },
    };
    render(<EscrowDetailView params={params} />);

    expect(await screen.findByText('Property not as described: no hot water')).toBeTruthy();
    expect(screen.getByText(/opened by the guest/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('split-balance').textContent).toBe('99.9999999 USDC'));

    const resolve = screen.getByRole('button', { name: 'Resolve Dispute' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Guest (approver)'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Host (service provider)'), { target: { value: '50' } });
    expect(resolve.disabled).toBe(true);
    expect(screen.getByText('The split is 0.0000001 USDC over the balance.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Host (service provider)'), { target: { value: '49.9999999' } });
    expect(screen.getByTestId('split-remaining').textContent).toBe('0 USDC');
    expect(resolve.disabled).toBe(false);
    fireEvent.click(resolve);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Resolving dispute: Done'));
    const [, buildInit] = actionCalls()[0] as [string, { body: string }];
    expect(JSON.parse(buildInit.body).distributions).toEqual([
      { role: 'approver', amount: 50 },
      { role: 'serviceProvider', amount: 49.9999999 },
    ]);
  });
});

describe('EscrowDetailView milestone completion flow', () => {
  beforeEach(() => {
    mocks.address = HOST_ADDRESS;
  });

  it('note textarea renders near the milestone button', () => {
    mocks.data = {
      escrows: [
        {
          id: 'escrow-1',
          contract_id: 'CONTRACT1',
          engagement_id: 'eng-1',
          amount: 500,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'apt-1', name: 'Apartment 1', price: 500 },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [{ milestoneId: 'check_in', status: 'pending' }],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'apt-1', escrowId: 'eng-1' }}
        bookingKind="apartment"
      />,
    );

    expect(screen.getByRole('button', { name: /mark stay completed/i })).toBeDefined();

    const textarea = screen.getByLabelText('Completion note');
    expect(textarea).toBeDefined();
    expect(textarea.getAttribute('maxLength')).toBe('500');
    expect(
      screen.getByText('This does not release funds. The guest still needs to approve.'),
    ).toBeDefined();
    expect(screen.getByText('0/500')).toBeDefined();
  });

  it('character counter updates as user types', () => {
    mocks.data = {
      escrows: [
        {
          id: 'escrow-1',
          contract_id: 'CONTRACT1',
          engagement_id: 'eng-1',
          amount: 500,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'apt-1', name: 'Apartment 1', price: 500 },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [{ milestoneId: 'check_in', status: 'pending' }],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'apt-1', escrowId: 'eng-1' }}
        bookingKind="apartment"
      />,
    );

    const textarea = screen.getByLabelText('Completion note') as HTMLTextAreaElement;
    expect(screen.getByText('0/500')).toBeDefined();

    const note = 'Guest checked out on time and left keys on table.';
    fireEvent.change(textarea, { target: { value: note } });
    expect(textarea.value).toBe(note);
    expect(screen.getByText(`${note.length}/500`)).toBeDefined();
  });

  it('hotel button hidden before check-out', () => {
    const futureCheckOut = new Date(Date.now() + 86400000).toISOString();
    mocks.hotelData = {
      escrows: [
        {
          id: 'res-1',
          contract_id: 'CONTRACT_HOTEL',
          engagement_id: 'hotel:res-1',
          amount: 240,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'res-1', name: 'Hotel Room 101', check_out: futureCheckOut },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [{ milestoneId: 'check_in', status: 'pending' }],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'res-1', escrowId: 'hotel:res-1' }}
        bookingKind="hotel-room"
      />,
    );

    expect(screen.queryByRole('button', { name: /mark stay completed/i })).toBeNull();
    expect(screen.queryByLabelText('Completion note')).toBeNull();
  });

  it('hotel button visible after check-out', () => {
    const pastCheckOut = new Date(Date.now() - 86400000).toISOString();
    mocks.hotelData = {
      escrows: [
        {
          id: 'res-1',
          contract_id: 'CONTRACT_HOTEL',
          engagement_id: 'hotel:res-1',
          amount: 240,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'res-1', name: 'Hotel Room 101', check_out: pastCheckOut },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [{ milestoneId: 'check_in', status: 'pending' }],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'res-1', escrowId: 'hotel:res-1' }}
        bookingKind="hotel-room"
      />,
    );

    expect(screen.getByRole('button', { name: /mark stay completed/i })).toBeDefined();
    expect(screen.getByLabelText('Completion note')).toBeDefined();
  });

  it('apartment button visible when funded regardless of date', () => {
    const futureCheckOut = new Date(Date.now() + 86400000).toISOString();
    mocks.data = {
      escrows: [
        {
          id: 'escrow-1',
          contract_id: 'CONTRACT1',
          engagement_id: 'eng-1',
          amount: 500,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'apt-1', name: 'Apartment 1', price: 500, available_until: futureCheckOut },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [{ milestoneId: 'check_in', status: 'pending' }],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'apt-1', escrowId: 'eng-1' }}
        bookingKind="apartment"
      />,
    );

    expect(screen.getByRole('button', { name: /mark stay completed/i })).toBeDefined();
    expect(screen.getByLabelText('Completion note')).toBeDefined();
  });

  it('surfaces host note evidence to the guest when approving milestone', () => {
    mocks.address = GUEST_ADDRESS;
    mocks.data = {
      escrows: [
        {
          id: 'escrow-1',
          contract_id: 'CONTRACT1',
          engagement_id: 'eng-1',
          amount: 500,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'apt-1', name: 'Apartment 1', price: 500 },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [
            { milestoneId: 'check_in', status: 'completed', evidence: 'Guest was excellent and left keys on desk.' },
          ],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'apt-1', escrowId: 'eng-1' }}
        bookingKind="apartment"
      />,
    );

    expect(screen.getByRole('button', { name: /approve milestone/i })).toBeDefined();
    expect(screen.getByText('Host note / evidence:')).toBeDefined();
    expect(screen.getByText('Guest was excellent and left keys on desk.')).toBeDefined();
  });

  it('sends newEvidence when completing milestone with note', async () => {
    mocks.data = {
      escrows: [
        {
          id: 'escrow-1',
          contract_id: 'CONTRACT1',
          engagement_id: 'eng-1',
          amount: 500,
          status: 'funded',
          sender_address: GUEST_ADDRESS,
          receiver_address: HOST_ADDRESS,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          apartment: { id: 'apt-1', name: 'Apartment 1', price: 500 },
        },
      ],
      trustlessWorkEscrows: [
        {
          approver: GUEST_ADDRESS,
          marker: HOST_ADDRESS,
          releaser: 'PLATFORM',
          resolver: 'PLATFORM',
          milestones: [{ milestoneId: 'check_in', status: 'pending' }],
        },
      ],
    };

    render(
      <EscrowDetailView
        params={{ id: 'apt-1', escrowId: 'eng-1' }}
        bookingKind="apartment"
      />,
    );

    fireEvent.change(screen.getByLabelText('Completion note'), {
      target: { value: 'Inspection passed cleanly.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /mark stay completed/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [buildUrl, buildInit] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(buildUrl).toContain('/api/escrow/milestone-status');
    expect(JSON.parse(buildInit.body)).toMatchObject({
      contractId: 'CONTRACT1',
      engagementId: 'eng-1',
      milestoneIndex: 0,
      newStatus: 'completed',
      newEvidence: 'Inspection passed cleanly.',
    });
  });
});
