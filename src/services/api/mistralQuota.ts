import type { MistralQuotaData, MistralQuotaWindow } from '@/types';
import { isRecord } from '@/utils/helpers';

const parseJsonPayload = (payload: unknown): Record<string, unknown> | null => {
  if (typeof payload === 'string') {
    if (!payload.trim()) return null;
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  return isRecord(payload) ? payload : null;
};

const parseFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const clampPercent = (value: unknown): number | null => {
  const n = parseFiniteNumber(value);
  return n === null ? null : Math.min(100, Math.max(0, n));
};

const parseResetAtMs = (value: unknown): number | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Date.parse(value.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const parseBudgetWindow = (
  id: MistralQuotaWindow['id'],
  rawBlock: unknown
): MistralQuotaWindow | null => {
  if (!isRecord(rawBlock)) return null;
  const firstWindow =
    Array.isArray(rawBlock.windows) && rawBlock.windows.length > 0 && isRecord(rawBlock.windows[0])
      ? rawBlock.windows[0]
      : null;

  const usedPercent = clampPercent(rawBlock.usage_percentage ?? firstWindow?.usage_percentage);
  const initialBudget = parseFiniteNumber(rawBlock.initial_budget ?? firstWindow?.amount);
  const explicitUsed = parseFiniteNumber(firstWindow?.used);
  const usedAmount =
    explicitUsed !== null
      ? explicitUsed
      : initialBudget !== null && usedPercent !== null
        ? (initialBudget * usedPercent) / 100
        : null;
  const rawCurrency = typeof rawBlock.currency === 'string' ? rawBlock.currency.trim() : '';
  const currency = rawCurrency ? rawCurrency.toUpperCase() : 'EUR';
  const resetAtMs = parseResetAtMs(rawBlock.reset_at ?? firstWindow?.resets_at);
  const paygEnabled = typeof rawBlock.payg_enabled === 'boolean' ? rawBlock.payg_enabled : undefined;

  if (usedPercent === null && initialBudget === null && resetAtMs === null) {
    return null;
  }

  return {
    id,
    usedPercent,
    initialBudget,
    usedAmount,
    currency,
    resetAtMs,
    ...(paygEnabled === undefined ? {} : { paygEnabled }),
  };
};

export function parseMistralBillingPayloads(
  subscriptionPayload: unknown,
  budgetPayload: unknown
): MistralQuotaData | null {
  const sub = parseJsonPayload(subscriptionPayload);
  const budget = parseJsonPayload(budgetPayload);
  if (!sub && !budget) return null;

  const planName =
    sub && typeof sub.plan_name === 'string' && sub.plan_name.trim()
      ? sub.plan_name.trim()
      : undefined;
  const paygEnabled = sub && typeof sub.payg_enabled === 'boolean' ? sub.payg_enabled : undefined;
  const vibePaygEnabled =
    sub && typeof sub.vibe_payg_enabled === 'boolean' ? sub.vibe_payg_enabled : undefined;
  const enterprise = sub && typeof sub.enterprise === 'boolean' ? sub.enterprise : undefined;

  const windows: MistralQuotaWindow[] = [];
  if (budget) {
    const vibeWindow = parseBudgetWindow('vibe', budget.vibe_budget);
    if (vibeWindow) windows.push(vibeWindow);

    const apiWindow = parseBudgetWindow('api', budget.api_budget);
    if (apiWindow) {
      windows.push(apiWindow);
    } else if (!vibeWindow) {
      const topLevel = parseBudgetWindow('api', budget);
      if (topLevel) windows.push(topLevel);
    }
  }

  if (!planName && windows.length === 0 && paygEnabled === undefined && vibePaygEnabled === undefined) {
    return null;
  }

  return {
    ...(planName ? { planName } : {}),
    ...(paygEnabled === undefined ? {} : { paygEnabled }),
    ...(vibePaygEnabled === undefined ? {} : { vibePaygEnabled }),
    ...(enterprise === undefined ? {} : { enterprise }),
    windows,
  };
}
