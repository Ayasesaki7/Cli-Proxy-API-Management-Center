import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { MistralQuotaState } from '@/types';
import { useNow } from '@/hooks/useNow';
import { buildResetDisplay } from '@/utils/quota';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import { collectQuotaRowInstants, pickUrgentRowId } from '../../resetSchedule';
import type { QuotaBodyProps } from '../../types';

const currencyPrefix = (currency: string): string => {
  const code = currency.trim().toUpperCase();
  if (code === 'EUR') return '€';
  if (code === 'USD') return '$';
  return code ? `${code} ` : '';
};

const formatUsedValue = (value: number): string => {
  if (value > 0 && value < 0.01) {
    const fixed4 = value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    if (fixed4 !== '0') return fixed4;
    const fixed6 = value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    return fixed6 !== '0' ? fixed6 : '0.0001';
  }
  return value.toFixed(2);
};

const formatMistralPlanLabel = (planName: string, hasVibeBudget: boolean): string => {
  const code = planName.trim().toUpperCase();
  switch (code) {
    case 'INDIVIDUAL':
    case 'PRO':
      return 'Vibe Pro';
    case 'TEAM':
      return hasVibeBudget ? 'Vibe Team' : 'Team';
    case 'EDU':
      return hasVibeBudget ? 'Vibe Student' : 'Student';
    case 'FREE':
      return 'Free';
    case 'ENTERPRISE':
      return 'Enterprise';
    default:
      return planName.trim();
  }
};

const formatBudgetPair = (
  used: number | null,
  total: number | null,
  currency: string
): string | null => {
  if (total === null || !Number.isFinite(total)) return null;
  const prefix = currencyPrefix(currency);
  const totalText = `${prefix}${total.toFixed(2)}`;
  if (used === null || !Number.isFinite(used)) return totalText;
  return `${prefix}${formatUsedValue(Math.max(0, used))} / ${totalText}`;
};

const resolvePlanValueClass = (
  planName: string | undefined,
  enterprise: boolean | undefined,
  payg: boolean | undefined,
  classes: QuotaBodyProps<MistralQuotaState>['classes']
): string => {
  if (enterprise) return classes.elitePlanValue;
  const normalized = (planName ?? '').trim().toUpperCase();
  if (
    payg ||
    normalized === 'INDIVIDUAL' ||
    normalized === 'PRO' ||
    normalized === 'VIBE PRO' ||
    normalized === 'TEAM' ||
    normalized === 'VIBE TEAM' ||
    normalized === 'SCALE'
  ) {
    return classes.premiumPlanValue;
  }
  return classes.codexPlanValue;
};

export function MistralQuotaBody({ quota, classes }: QuotaBodyProps<MistralQuotaState>) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const soonestRowId = useMemo(
    () => pickUrgentRowId(collectQuotaRowInstants('mistral', quota), now),
    [quota, now]
  );
  const data = quota.data;
  if (!data) return <div className={classes.quotaMessage}>{t('mistral_quota.empty_data')}</div>;

  const paygActive = Boolean(data.vibePaygEnabled || data.paygEnabled);
  const hasVibeBudget = data.windows.some((window) => window.id === 'vibe');
  const displayPlanName = data.planName
    ? formatMistralPlanLabel(data.planName, hasVibeBudget)
    : undefined;

  return (
    <>
      {(displayPlanName || paygActive) && (
        <div className={classes.codexPlan}>
          {displayPlanName && (
            <span className={classes.codexPlanItem}>
              <span className={classes.codexPlanLabel}>{t('mistral_quota.plan')}</span>
              <span
                className={resolvePlanValueClass(
                  data.planName,
                  data.enterprise,
                  paygActive,
                  classes
                )}
              >
                {displayPlanName}
              </span>
            </span>
          )}
          {paygActive && (
            <span className={classes.codexPlanItem}>
              <span className={classes.codexPlanLabel}>{t('mistral_quota.payg')}</span>
              <span className={classes.codexPlanValue}>{t('mistral_quota.payg_on')}</span>
            </span>
          )}
        </div>
      )}
      {data.windows.length === 0 && (
        <div className={classes.quotaMessage}>{t('mistral_quota.empty_data')}</div>
      )}
      {data.windows.map((window, index) => {
        const remaining =
          window.usedPercent === null ? null : Math.max(0, Math.min(100, 100 - window.usedPercent));
        const resetDisplay = buildResetDisplay(
          null,
          window.resetAtMs,
          now,
          i18n.resolvedLanguage
        );
        const soon = window.id === soonestRowId;
        const label = t(`mistral_quota.${window.id}`);
        const amountText = formatBudgetPair(window.usedAmount, window.initialBudget, window.currency);
        const percentPrecision = remaining !== null && remaining > 99.9 && remaining < 100 ? 2 : 1;

        return (
          <div key={window.id} className={classes.quotaRow}>
            <div className={classes.quotaRowHeader}>
              <span className={classes.quotaModel}>{label}</span>
              <div className={classes.quotaMeta}>
                {amountText && <span className={classes.quotaAmount}>{amountText}</span>}
                <span className={classes.quotaPercent}>
                  {remaining === null
                    ? t('mistral_quota.unknown')
                    : t('mistral_quota.remaining', {
                        percent: Number(remaining.toFixed(percentPrecision)),
                      })}
                </span>
                {resetDisplay && (
                  <QuotaResetLabel display={resetDisplay} classes={classes} soon={soon} />
                )}
              </div>
            </div>
            <div
              role={remaining === null ? undefined : 'meter'}
              aria-label={remaining === null ? undefined : label}
              aria-valuemin={remaining === null ? undefined : 0}
              aria-valuemax={remaining === null ? undefined : 100}
              aria-valuenow={remaining ?? undefined}
            >
              <QuotaMeter percent={remaining} classes={classes} index={index} />
            </div>
          </div>
        );
      })}
    </>
  );
}
