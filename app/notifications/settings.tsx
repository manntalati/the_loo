import { Fragment } from 'react';
import { ActivityIndicator, StyleSheet, Switch, View } from 'react-native';

import { Divider, EmptyState, Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { NOTIFICATION_KINDS } from '@/lib/notifications';
import { useMuted } from '@/store/notifications';
import { Colors, Space } from '@/theme';

/** Browsers color the knob of a switch that's on separately, and default to teal. */
const webKnob = { activeThumbColor: Colors.surface };

/** Turning a kind off stops new ones. Ones already there stay. */
export default function NotificationSettingsScreen() {
  const { muted, failed, retry, setMuted } = useMuted();

  if (!muted) {
    return (
      <Screen>
        {failed ? (
          <EmptyState title="Couldn't load this" body="Check your connection." action={{ label: 'Try again', onPress: retry }} />
        ) : (
          <ActivityIndicator color={Colors.primary} accessibilityLabel="Loading" />
        )}
      </Screen>
    );
  }
  return (
    <Screen>
      <Txt tone="soft">Choose what shows up behind the bell. The Loo doesn't send anything to your lock screen.</Txt>
      {failed === 'save' ? (
        <Txt tone="danger" accessibilityRole="alert">
          That didn't save. Check your connection and try again.
        </Txt>
      ) : null}
      <View>
        {NOTIFICATION_KINDS.map(({ id, label, detail }, i) => (
          <Fragment key={id}>
            {i ? <Divider /> : null}
            <View style={styles.row}>
              <View style={styles.flex}>
                <Txt variant="strong">{label}</Txt>
                <Txt variant="meta" tone="soft">
                  {detail}
                </Txt>
              </View>
              <Switch
                accessibilityLabel={label}
                value={!muted.includes(id)}
                onValueChange={(on) => setMuted(id, !on)}
                trackColor={{ true: Colors.primary, false: Colors.line }}
                thumbColor={Colors.surface}
                {...webKnob}
                ios_backgroundColor={Colors.line}
              />
            </View>
          </Fragment>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 60, paddingVertical: Space.sm },
});
