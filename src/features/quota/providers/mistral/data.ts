import type { TFunction } from 'i18next';
import type { MistralQuotaData, MistralQuotaState } from '@/types';
import { apiCallApi } from '@/services/api/apiCall';
import { captureQuotaCacheGeneration, commitIfQuotaCacheCurrent } from '@/stores/useQuotaStore';
import { isDisabledAuthFile, resolveAuthProvider } from '@/utils/quota';
import type { QuotaProviderData } from '../types';
import { createMistralQuotaFetcher, MistralQuotaError } from './requests';

const fetchMistralQuota = createMistralQuotaFetcher({
  request: (payload) => apiCallApi.request(payload),
  captureCurrent: (name) => {
    const generation = captureQuotaCacheGeneration(name);
    return () => commitIfQuotaCacheCurrent(generation, () => {});
  },
});

export const MISTRAL_CONFIG: QuotaProviderData<MistralQuotaState, MistralQuotaData> = {
  type: 'mistral',
  i18nPrefix: 'mistral_quota',
  filterFn: (file) => resolveAuthProvider(file) === 'mistral' && !isDisabledAuthFile(file),
  fetchQuota: async (file, t: TFunction) => {
    try {
      return await fetchMistralQuota(file);
    } catch (error: unknown) {
      if (error instanceof MistralQuotaError) {
        error.message = t(`mistral_quota.${error.code}`, { status: error.status ?? '' });
      }
      throw error;
    }
  },
  storeSelector: (state) => state.mistralQuota,
  storeSetter: 'setMistralQuota',
  buildLoadingState: () => ({ status: 'loading' }),
  buildSuccessState: (data) => ({ status: 'success', data }),
  buildErrorState: (error, errorStatus) => ({
    status: 'error',
    error,
    errorStatus,
  }),
};
