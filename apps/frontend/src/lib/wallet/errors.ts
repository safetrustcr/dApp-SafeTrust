export class WalletRejectedError extends Error {
  constructor(message = 'Signature cancelled') {
    super(message);
    this.name = 'WalletRejectedError';
  }
}
