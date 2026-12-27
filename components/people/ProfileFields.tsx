import { View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { FEATURED_CITIES, searchCities } from '@/lib/cities';
import type { User } from '@/lib/types';
import type { ProfileFields as Fields } from '@/store/AppStore';
import { Space } from '@/theme';

export const cleanHandle = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20);

/** Why this profile cannot be saved yet, or null when it can. */
export function profileProblem(fields: Fields, users: User[], myId: string): string | null {
  if (!fields.name.trim()) return 'Add your name';
  if (fields.handle.length < 3) return 'Usernames need at least 3 characters';
  if (users.some((u) => u.id !== myId && u.handle === fields.handle)) return 'That username is taken';
  if (!fields.city.trim()) return 'Add your city';
  return null;
}

export function ProfileFieldsForm({ value, onChange }: { value: Fields; onChange: (fields: Fields) => void }) {
  return (
    <View style={{ gap: Space.lg }}>
      <Field label="Name" value={value.name} onChangeText={(name) => onChange({ ...value, name })} autoComplete="name" textContentType="name" />
      <Field
        label="Username"
        value={value.handle}
        onChangeText={(handle) => onChange({ ...value, handle: cleanHandle(handle) })}
        autoCapitalize="none"
        autoCorrect={false}
        hint="How friends find you"
      />
      <View style={{ gap: Space.sm }}>
        <Field label="Home city" value={value.city} onChangeText={(city) => onChange({ ...value, city })} autoCapitalize="words" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
          {(value.city ? searchCities(value.city).map((c) => c.name) : FEATURED_CITIES.slice(0, 4)).map((city) => (
            <Chip key={city} label={city} selected={value.city === city} onPress={() => onChange({ ...value, city })} />
          ))}
        </View>
      </View>
    </View>
  );
}
