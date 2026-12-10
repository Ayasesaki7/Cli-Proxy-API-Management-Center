import type { AuthFileItem, MistralQuotaData } from '@/types';
import type { ApiCallRequest, ApiCallResult } from '@/services/api/apiCall';
import { parseMistralBillingPayloads } from '@/services/api/mistralQuota';
import { normalizeAuthIndex } from '@/utils/authIndex';

export const MISTRAL_BILLING_SUBSCRIPTION_URL = 'https://api.mistral.ai/v1/billing/subscription';
export const MISTRAL_BILLING_BUDGET_URL = 'https://api.mistral.ai/v1/billing/budget';

export type MistralQuotaErrorCode =
  | 'missing_auth_index'
  | 'stale_request'
  | 'invalid_response'
  | 'request_failed';

export class MistralQuotaError extends Error {
  readonly status?: number;

  constructor(
    public readonly code: MistralQuotaErrorCode,
    status?: number
  ) {
    super(code);
    this.name = 'MistralQuotaError';
    this.status = status;
  }
}

interface MistralQuotaDependencies {
  request: (payload: ApiCallRequest) => Promise<ApiCallResult>;
  captureCurrent: (name: string) => () => boolean;
}

const isSuccess = (res: ApiCallResult | null): boolean =>
  res !== null && res.statusCode >= 200 && res.statusCode < 300;

export function createMistralQuotaFetcher(deps: MistralQuotaDependencies) {
  return async (file: AuthFileItem): Promise<MistralQuotaData> => {
    const authIndex = normalizeAuthIndex(file.authIndex ?? file.auth_index);
    if (!authIndex) throw new MistralQuotaError('missing_auth_index');

    const fileName = file.name?.trim() || authIndex;
    const isCurrent = deps.captureCurrent(fileName);
    const assertCurrent = () => {
      if (!isCurrent()) throw new MistralQuotaError('stale_request');
    };
    assertCurrent();

    const makeReq = (url: string): Promise<ApiCallResult> =>
      deps.request({
        authIndex,
        method: 'GET',
        url,
        header: {
          Accept: 'application/json',
          Authorization: 'Bearer $TOKEN$',
        },
      });

    let subSettled: PromiseSettledResult<ApiCallResult>;
    let budgetSettled: PromiseSettledResult<ApiCallResult>;
    try {
      [subSettled, budgetSettled] = await Promise.allSettled([
        makeReq(MISTRAL_BILLING_SUBSCRIPTION_URL),
        makeReq(MISTRAL_BILLING_BUDGET_URL),
      ]);
    } catch {
      assertCurrent();
      throw new MistralQuotaError('request_failed');
    }
    assertCurrent();

    const subResp = subSettled.status === 'fulfilled' ? subSettled.value : null;
    const budgetResp = budgetSettled.status === 'fulfilled' ? budgetSettled.value : null;
    const subOk = subResp !== null && isSuccess(subResp);
    const budgetOk = budgetResp !== null && isSuccess(budgetResp);

    if (!subOk && !budgetOk) {
      const status = budgetResp?.statusCode || subResp?.statusCode;
      throw new MistralQuotaError('request_failed', status);
    }

    const parsed = parseMistralBillingPayloads(
      subOk && subResp ? (subResp.body ?? subResp.bodyText) : null,
      budgetOk && budgetResp ? (budgetResp.body ?? budgetResp.bodyText) : null
    );
    if (!parsed) throw new MistralQuotaError('invalid_response');
    return parsed;
  };
}
