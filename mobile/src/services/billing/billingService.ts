import { Platform } from 'react-native';
import * as RNIap from 'react-native-iap';
import apiClient from '@/api/client';
import type { BillingService, BillingCustomerInfo, BillingOffering } from './types';
import { PRO_ENTITLEMENT } from './constants';
import { PREMIUM_FEATURES_ENABLED } from '@/config/features';

let configured = false;
let _accessToken: string | null = null;

const IOS_PRODUCT_IDS = ['ios.pro_monthly', 'ios.pro_yearly'];
const ANDROID_PRODUCT_IDS = ['android.pro_monthly', 'android.pro_yearly'];

async function getAccessToken(): Promise<string | null> {
  if (_accessToken) return _accessToken;
  try {
    const { useAuthStore } = await import('@/store/authStore');
    return useAuthStore.getState().accessToken;
  } catch {
    return null;
  }
}

async function fetchEntitlements(): Promise<BillingCustomerInfo> {
  const token = await getAccessToken();
  if (!token) return { isPro: false, managementURL: null, source: null };

  try {
    const resp = await apiClient.get('/api/v1/me/entitlements', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const entitlements = resp.data?.entitlements ?? {};
    const pro = entitlements[PRO_ENTITLEMENT];
    return {
      isPro: pro?.status === 'active',
      managementURL: null,
      source: pro?.source ?? null,
    };
  } catch {
    return { isPro: false, managementURL: null, source: null };
  }
}

export const billingService: BillingService = {
  async configure(appUserId?: string) {
    if (configured) return;
    try {
      await RNIap.initConnection();
      configured = true;
    } catch (err) {
      if (__DEV__) console.warn('IAP connection failed:', err);
    }
  },

  isConfigured() {
    return configured;
  },

  async logIn(appUserId: string): Promise<BillingCustomerInfo> {
    // Store the token for API calls
    try {
      const { useAuthStore } = await import('@/store/authStore');
      _accessToken = useAuthStore.getState().accessToken;
    } catch {}
    return fetchEntitlements();
  },

  async logOut(): Promise<void> {
    _accessToken = null;
  },

  async getCustomerInfo(): Promise<BillingCustomerInfo> {
    return fetchEntitlements();
  },

  async getOfferings(): Promise<BillingOffering | null> {
    if (!PREMIUM_FEATURES_ENABLED) return null;

    if (!configured) return null;

    try {
      const productIds = Platform.OS === 'ios' ? IOS_PRODUCT_IDS : ANDROID_PRODUCT_IDS;

      const subscriptions = await RNIap.fetchProducts({ skus: productIds, type: 'subs' });

      const packages = (subscriptions ?? []).map((sub) => ({
        identifier: sub.id,
        productId: sub.id,
        priceString: sub.displayPrice,
        packageType: sub.id.includes('yearly') ? 'annual' : 'monthly',
      }));

      return { identifier: 'default', packages };
    } catch (err) {
      if (__DEV__) console.warn('Failed to fetch IAP products:', err);
      return null;
    }
  },

  async restorePurchases(): Promise<BillingCustomerInfo> {
    if (!configured) return { isPro: false, managementURL: null, source: null };

    try {
      const purchases = await RNIap.getAvailablePurchases();
      const token = await getAccessToken();
      if (token && purchases.length > 0) {
        // Sync each restored purchase to the backend
        for (const purchase of purchases) {
          try {
            await syncPurchaseToBackend(purchase, token);
          } catch {
            // Continue restoring other purchases
          }
        }
      }
    } catch (err) {
      if (__DEV__) console.warn('Restore purchases failed:', err);
    }

    return fetchEntitlements();
  },

  async getManagementURL() {
    const info = await fetchEntitlements();
    if (info.source === 'app_store') return 'https://apps.apple.com/account/subscriptions';
    if (info.source === 'play_store') return 'https://play.google.com/store/account/subscriptions';
    if (info.source !== 'stripe') return null;

    const token = await getAccessToken();
    if (!token) return null;
    const response = await apiClient.post(
      '/api/v1/billing/web/create-portal-session',
      {},
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return response.data?.url ?? null;
  },
};

/**
 * Purchase a product by its product ID. Native only.
 * Returns the purchase object from react-native-iap after syncing to the backend.
 */
export async function purchaseProduct(productId: string): Promise<BillingCustomerInfo> {
  if (!PREMIUM_FEATURES_ENABLED) throw new Error('Premium features are not available yet.');

  const token = await getAccessToken();
  if (!token) throw new Error('Authentication required');
  const { useAuthStore } = await import('@/store/authStore');
  const appAccountToken = useAuthStore.getState().user?.id;

  const purchase = await new Promise<RNIap.Purchase>((resolve, reject) => {
    const updatedSubscription = RNIap.purchaseUpdatedListener((updatedPurchase) => {
      if (updatedPurchase.productId !== productId) return;
      updatedSubscription.remove();
      errorSubscription.remove();
      resolve(updatedPurchase);
    });
    const errorSubscription = RNIap.purchaseErrorListener((error) => {
      if (error.productId && error.productId !== productId) return;
      updatedSubscription.remove();
      errorSubscription.remove();
      reject(error);
    });

    const request = Platform.OS === 'ios'
      ? { apple: { sku: productId, appAccountToken } }
      : { google: { skus: [productId] } };

    RNIap.requestPurchase({ type: 'subs', request }).catch((error: unknown) => {
      updatedSubscription.remove();
      errorSubscription.remove();
      reject(error);
    });
  });

  await syncPurchaseToBackend(purchase, token);
  await RNIap.finishTransaction({ purchase, isConsumable: false });

  return fetchEntitlements();
}

async function syncPurchaseToBackend(
  purchase: RNIap.Purchase,
  token: string,
): Promise<void> {
  await apiClient.post(
    `/api/v1/billing/${Platform.OS === 'ios' ? 'ios' : 'android'}/sync`,
    {
      transactionId: purchase.id,
      productId: purchase.productId,
      transactionDate: purchase.transactionDate?.toString(),
      ...(Platform.OS === 'ios' && {
        originalTransactionIdentifierIOS: (purchase as RNIap.PurchaseIOS).originalTransactionIdentifierIOS,
        purchaseToken: purchase.purchaseToken,
      }),
      ...(Platform.OS === 'android' && {
        purchaseToken: (purchase as RNIap.PurchaseAndroid).purchaseToken,
      }),
    },
    { headers: { Authorization: `Bearer ${token}` } },
  );
}

/** Stub — web-only function. */
export async function purchaseWebPackage(
  _packageId: string,
  _options?: { customerEmail?: string },
): Promise<BillingCustomerInfo> {
  throw new Error('purchaseWebPackage is only available on web');
}

/** Stub — web-only function. */
export async function presentWebPaywall(
  _options: { htmlTarget?: HTMLElement; onBack?: (close: () => void) => void },
): Promise<void> {
  throw new Error('presentWebPaywall is only available on web');
}

