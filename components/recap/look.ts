import { Colors } from '@/theme';

/** The colors on one card. They take turns, so each card feels like a new page. */
export interface Look {
  back: string;
  ink: string;
  soft: string;
  /** Filled tiles, and what's written on them. */
  tile: string;
  onTile: string;
  /** Tiles with nothing in them. */
  empty: string;
}

export const DARK: Look = {
  back: Colors.primary,
  ink: Colors.onPrimary,
  soft: Colors.onPrimarySoft,
  tile: Colors.tint,
  onTile: Colors.ink,
  empty: Colors.primaryLine,
};

export const TAN: Look = {
  back: Colors.tint,
  ink: Colors.ink,
  soft: Colors.ink,
  tile: Colors.primary,
  onTile: Colors.onPrimary,
  empty: Colors.tintWash,
};

/** Light, so the usual buttons and chips fit on it. */
export const PLAIN: Look = {
  back: Colors.background,
  ink: Colors.ink,
  soft: Colors.inkSoft,
  tile: Colors.primary,
  onTile: Colors.onPrimary,
  empty: Colors.line,
};
