import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { LinkRow } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import type { IoniconName } from '@/constants/tags';
import { Space } from '@/theme';

interface ConfirmProps {
  text: string;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}

/** Asks before something that can't be undone. */
export function Confirm({ text, yes, no, busy, onYes, onNo }: ConfirmProps) {
  return (
    <View style={{ gap: Space.md }}>
      <Txt accessibilityLiveRegion="polite">{text}</Txt>
      <Button kind="danger" label={yes} busy={busy} onPress={onYes} />
      <Button kind="outline" label={no} disabled={busy} onPress={onNo} />
    </View>
  );
}

/** A row for something destructive. Tapping it asks first. */
export function ConfirmRow({ icon = 'trash-outline', title, detail, ...confirm }: Omit<ConfirmProps, 'onNo'> & {
  icon?: IoniconName;
  title: string;
  detail?: string;
}) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <View style={{ paddingVertical: Space.md }}>
      <Confirm {...confirm} onNo={() => setAsking(false)} />
    </View>
  ) : (
    <LinkRow icon={icon} title={title} detail={detail} danger onPress={() => setAsking(true)} />
  );
}
