import { useRouter } from 'expo-router';

import { IconButton } from '@/components/ui/Button';
import type { ReportTarget } from '@/lib/types';
import { useAppStore } from '@/store/AppStore';
import { Colors } from '@/theme';

/** The "..." on anything someone else posted. Opens the report and block sheet. */
export function ReportButton({ type, id, by }: { type: ReportTarget; id: string; by: string }) {
  const router = useRouter();
  const { meId, signedIn } = useAppStore();
  if (!signedIn || by === meId) return null;
  return (
    <IconButton
      icon="ellipsis-horizontal"
      label="Report or block"
      color={Colors.inkSoft}
      onPress={() => router.push({ pathname: '/report', params: { type, id, by } })}
    />
  );
}
