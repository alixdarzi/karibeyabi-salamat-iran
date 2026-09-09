import type { ApiError } from '../contracts/api-v1.js';

export type OperationalErrorCode = ApiError['error']['code'];

export class OperationalError extends Error {
  readonly code: OperationalErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(code: OperationalErrorCode, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'OperationalError';
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
