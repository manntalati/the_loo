import type { Router } from 'expo-router';

/** Back to the tabs with nothing behind them, after signing in or out. */
export function goHome(router: Router) {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}
