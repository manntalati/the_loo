import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Screen } from '@/components/ui/Layout';
import { Txt } from '@/components/ui/Txt';
import { useAppStore } from '@/store/AppStore';
import { useBathrooms } from '@/store/views';
import { Font, Space } from '@/theme';

const VALID = /^[0-9A-Z*#]{2,10}$/;

export default function AddCodeScreen() {
  const router = useRouter();
  const { bathroomId } = useLocalSearchParams<{ bathroomId: string }>();
  const { bathroom, addCode } = useAppStore();
  const [code, setCode] = useState('');
  useBathrooms([bathroomId]);
  const place = bathroom(bathroomId);
  const valid = VALID.test(code);

  return (
    <Screen
      footer={
        <Button
          label="Save code"
          disabled={!valid || !place}
          onPress={() => {
            addCode(bathroomId, code);
            router.back();
          }}
        />
      }
    >
      <View style={{ gap: Space.xs }}>
        <Txt variant="title">{place?.venue}</Txt>
        <Txt tone="soft">{place?.name}</Txt>
      </View>
      <Field
        label="Code that worked for you"
        value={code}
        onChangeText={(text) => setCode(text.toUpperCase().replace(/\s/g, ''))}
        keyboardType="numbers-and-punctuation"
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        maxLength={10}
        error={code.length > 1 && !valid ? 'Use numbers, letters, * or # only' : null}
        style={{ fontFamily: Font.bold, fontSize: 26, letterSpacing: 4, minHeight: 60 }}
      />
      <Txt tone="soft">
        Only add codes the place gives to its customers. Never one for staff areas or someone's building. The owner can ask
        us to take it down.
      </Txt>
    </Screen>
  );
}
