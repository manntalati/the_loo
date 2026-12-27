// The one place that talks to a payment provider.
//
// This build has none: buying Plus just unlocks it on this phone and charges
// nothing. Before release, replace the bodies with RevenueCat (or StoreKit)
// calls. Apple requires in-app purchase for a subscription like this one.

export const PLUS_PRICE = '$4.99';

/** True while no real store is connected. The paywall says so on screen. */
export const IS_PREVIEW_BILLING = true;

export type PurchaseResult = 'purchased' | 'cancelled';

export async function purchasePlus(): Promise<PurchaseResult> {
  return 'purchased';
}

/** Whether this Apple or Google account already owns Plus. */
export async function restorePlus(): Promise<boolean> {
  return false;
}
