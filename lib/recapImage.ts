// Drawing a picture on a phone needs a package the app doesn't have, so there it's words only.

export const CAN_DRAW = false;

export async function shareImage(_title: string, _lines: string[]): Promise<'shared' | 'saved' | 'stopped'> {
  return 'stopped';
}
