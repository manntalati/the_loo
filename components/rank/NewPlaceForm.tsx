import * as Location from 'expo-location';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import LooMap from '@/components/map/LooMap';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Txt } from '@/components/ui/Txt';
import { ACCESS, PLACE_TYPES, PLACE_TYPE_IDS } from '@/constants/places';
import type { LatLng } from '@/lib/geo';
import type { AccessType, PlaceType } from '@/lib/types';
import { Colors, Radius, Space } from '@/theme';

export interface PlaceDraft {
  venue: string;
  name: string;
  city: string;
  placeType: PlaceType;
  access: AccessType;
  accessNote: string;
  spot: LatLng;
}

/** Best-effort city name for a point. Needs a native geocoder, so may be null. */
export async function cityAt(spot: LatLng): Promise<string | null> {
  try {
    const [place] = await Location.reverseGeocodeAsync({ latitude: spot.lat, longitude: spot.lng });
    return place?.city ?? place?.district ?? place?.region ?? null;
  } catch {
    return null;
  }
}

/** Adds a bathroom anywhere: move the map or type an address to place it. */
export function NewPlaceForm({ draft, onChange }: { draft: PlaceDraft; onChange: (draft: PlaceDraft) => void }) {
  const [address, setAddress] = useState('');
  const [addressError, setAddressError] = useState<string | null>(null);
  const [jump, setJump] = useState<{ to: LatLng; key: number }>({ to: draft.spot, key: 0 });

  const find = async () => {
    setAddressError(null);
    try {
      const [hit] = await Location.geocodeAsync(address);
      if (!hit) throw new Error('no match');
      const spot = { lat: hit.latitude, lng: hit.longitude };
      setJump((j) => ({ to: spot, key: j.key + 1 }));
      onChange({ ...draft, spot, city: (await cityAt(spot)) ?? draft.city });
    } catch {
      setAddressError("Couldn't find that address. Move the map to the spot instead.");
    }
  };

  return (
    <View style={styles.form}>
      <Field
        label="Place"
        value={draft.venue}
        onChangeText={(venue) => onChange({ ...draft, venue })}
        placeholder="Grainger Library"
        autoCapitalize="words"
      />
      <Field
        label="Which bathroom"
        value={draft.name}
        onChangeText={(name) => onChange({ ...draft, name })}
        placeholder="2nd floor, by the elevators"
      />
      <View style={styles.group}>
        <Txt variant="metaStrong">Where it is</Txt>
        <View style={styles.map}>
          <LooMap
            center={jump.to}
            centerKey={String(jump.key)}
            onCenterChange={(spot) => onChange({ ...draft, spot })}
            showsUserLocation
            span={0.006}
          />
          <View style={[styles.crosshair, { pointerEvents: 'none' }]}>
            <Ionicons name="location" size={38} color={Colors.primaryText} style={styles.pin} />
          </View>
        </View>
        <Txt variant="meta" tone="faint">
          Move the map until the pin sits on the building.
        </Txt>
      </View>
      <Field
        label="Or find it by address"
        value={address}
        onChangeText={setAddress}
        error={addressError}
        placeholder="1301 W Springfield Ave, Urbana"
        returnKeyType="search"
        onSubmitEditing={() => address.trim() && find()}
      />
      {address.trim() ? <Button small kind="quiet" label="Find address" onPress={find} style={styles.start} /> : null}
      <Field
        label="City or area"
        value={draft.city}
        onChangeText={(city) => onChange({ ...draft, city })}
        autoCapitalize="words"
      />
      <View style={styles.group}>
        <Txt variant="metaStrong">Kind of place</Txt>
        <View style={styles.chips}>
          {PLACE_TYPE_IDS.map((id) => (
            <Chip
              key={id}
              label={PLACE_TYPES[id].label}
              icon={PLACE_TYPES[id].icon}
              selected={draft.placeType === id}
              onPress={() => onChange({ ...draft, placeType: id })}
            />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Txt variant="metaStrong">Who can use it</Txt>
        <View style={styles.chips}>
          {(Object.keys(ACCESS) as AccessType[]).map((id) => (
            <Chip
              key={id}
              label={ACCESS[id].label}
              icon={ACCESS[id].icon}
              selected={draft.access === id}
              onPress={() => onChange({ ...draft, access: id })}
            />
          ))}
        </View>
      </View>
      {draft.access === 'public' ? null : (
        <Field
          label="How to get in"
          value={draft.accessNote}
          onChangeText={(accessNote) => onChange({ ...draft, accessNote })}
          placeholder={draft.access === 'code' ? 'Code is on the receipt' : 'Ask the barista for the key'}
          hint={draft.access === 'code' ? "Leave the code itself out. You can add it on the bathroom's page." : undefined}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Space.lg },
  group: { gap: Space.sm },
  map: { height: 200, borderRadius: Radius.lg, overflow: 'hidden' },
  crosshair: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  pin: { marginBottom: 34 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  start: { alignSelf: 'flex-start', marginTop: -Space.sm },
});
