// Color schemes for The Loo. Bases come from the UI/UX Pro Max palette set, with
// shades adjusted until every text pairing passes 4.5:1 (see palettes.test.ts).
//
//   primary  you, your scores, main actions
//   tint     selected and social states
//   promo    paid placement and offers, and nothing else

export interface Palette {
  background: string;
  surface: string;
  sunken: string;
  line: string;

  ink: string;
  inkSoft: string;
  inkFaint: string;

  /** Filled buttons and cards. */
  primary: string;
  onPrimary: string;
  onPrimarySoft: string;
  primaryLine: string;
  /** Primary as text or an icon on a light background. */
  primaryText: string;

  /** Score steps below primary: good, middling, poor. */
  mid: string;
  onMid: string;
  tint: string;
  low: string;
  tintWash: string;

  promo: string;
  promoWash: string;
  onPromo: string;

  danger: string;
}

/** Restroom-sign blue with an orange for offers. */
const cobalt: Palette = {
  background: '#FAFBFE',
  surface: '#FFFFFF',
  sunken: '#EEF2FB',
  line: '#DBE2F1',
  ink: '#0F1B3D',
  inkSoft: '#4A5776',
  inkFaint: '#5F6B88',
  primary: '#1E40AF',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#C9D6FA',
  primaryLine: '#4766C8',
  primaryText: '#1E40AF',
  mid: '#3B6BD9',
  onMid: '#FFFFFF',
  tint: '#C4D5FB',
  low: '#E3E7EF',
  tintWash: '#EAF0FE',
  promo: '#FDBA74',
  promoWash: '#FFF5EA',
  onPromo: '#7A3206',
  danger: '#B42318',
};

/** Black, white and one gold. The most minimal of the set. */
const gallery: Palette = {
  background: '#FAFAFA',
  surface: '#FFFFFF',
  sunken: '#F1F1F2',
  line: '#E4E4E7',
  ink: '#09090B',
  inkSoft: '#52525B',
  inkFaint: '#6A6A73',
  primary: '#18181B',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#C9C9CF',
  primaryLine: '#4B4B52',
  primaryText: '#18181B',
  mid: '#5B5B64',
  onMid: '#FFFFFF',
  tint: '#CFCFD5',
  low: '#EAEAEC',
  tintWash: '#F1F1F3',
  promo: '#E6C65E',
  promoWash: '#FBF6E3',
  onPromo: '#553F00',
  danger: '#B42318',
};

/** Burnt orange on warm white, with blue for offers. */
const tangerine: Palette = {
  background: '#FFFCF9',
  surface: '#FFFFFF',
  sunken: '#FAF1EA',
  line: '#F1E2D6',
  ink: '#33170A',
  inkSoft: '#6E5547',
  inkFaint: '#7C6355',
  primary: '#C2410C',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#FFEEE4',
  primaryLine: '#DE7446',
  primaryText: '#B53C0B',
  mid: '#F39A5C',
  onMid: '#33170A',
  tint: '#FBD0AE',
  low: '#EFE7E1',
  tintWash: '#FFF1E6',
  promo: '#BFDBFE',
  promoWash: '#EFF6FF',
  onPromo: '#1E3A8A',
  danger: '#A3123A',
};

/** Airport-sign yellow with black type, and blue for offers. */
const wayfinder: Palette = {
  background: '#FDFCF9',
  surface: '#FFFFFF',
  sunken: '#F5F3EC',
  line: '#E8E4D8',
  ink: '#1C1A14',
  inkSoft: '#57523F',
  inkFaint: '#6B6551',
  primary: '#FFC629',
  onPrimary: '#1C1A14',
  onPrimarySoft: '#54430A',
  primaryLine: '#C99700',
  primaryText: '#1C1A14',
  mid: '#FFDC78',
  onMid: '#1C1A14',
  tint: '#FFEDB8',
  low: '#ECE9E0',
  tintWash: '#FFF7DF',
  promo: '#BFDBFE',
  promoWash: '#EFF6FF',
  onPromo: '#1E3A8A',
  danger: '#B42318',
};

/** Soft peach on cream, with sage for offers. */
const peach: Palette = {
  background: '#FFFAF5',
  surface: '#FFFFFF',
  sunken: '#FBF0E8',
  line: '#F2E0D4',
  ink: '#3A2019',
  inkSoft: '#6E5046',
  inkFaint: '#7C5F54',
  primary: '#FFAD8C',
  onPrimary: '#3A1A10',
  onPrimarySoft: '#5A2C1C',
  primaryLine: '#E88B66',
  primaryText: '#A8431F',
  mid: '#FFC6AD',
  onMid: '#3A1A10',
  tint: '#FFDFD0',
  low: '#F1E9E3',
  tintWash: '#FFF0E8',
  promo: '#CBE0BE',
  promoWash: '#F1F7EC',
  onPromo: '#2F4A24',
  danger: '#A3123A',
};

/** Dusty pink on warm white, with butter for offers. */
const rose: Palette = {
  background: '#FFFAF9',
  surface: '#FFFFFF',
  sunken: '#FAF0EF',
  line: '#F2E0E0',
  ink: '#3B1C26',
  inkSoft: '#6F4D58',
  inkFaint: '#7D5C66',
  primary: '#F4A9B8',
  onPrimary: '#3B1420',
  onPrimarySoft: '#5C2434',
  primaryLine: '#DD8598',
  primaryText: '#A5324F',
  mid: '#F8C4CE',
  onMid: '#3B1420',
  tint: '#FBDEE4',
  low: '#F0E8E8',
  tintWash: '#FEF0F2',
  promo: '#FBE09B',
  promoWash: '#FFF9E8',
  onPromo: '#5C4300',
  danger: '#A61B1B',
};

/** Butter yellow on cream, with lilac for offers. */
const butter: Palette = {
  background: '#FFFCF4',
  surface: '#FFFFFF',
  sunken: '#FAF4E4',
  line: '#F0E6CC',
  ink: '#33270F',
  inkSoft: '#645533',
  inkFaint: '#736340',
  primary: '#FFD97D',
  onPrimary: '#33270F',
  onPrimarySoft: '#57441A',
  primaryLine: '#E3B54A',
  primaryText: '#7A5400',
  mid: '#FFE5A6',
  onMid: '#33270F',
  tint: '#FFF0CB',
  low: '#EFEAE0',
  tintWash: '#FFF8E6',
  promo: '#DACCF7',
  promoWash: '#F6F1FE',
  onPromo: '#432C7A',
  danger: '#B42318',
};

/** Lilac on warm white, with peach for offers. */
const lilac: Palette = {
  background: '#FDFAF8',
  surface: '#FFFFFF',
  sunken: '#F5F0F6',
  line: '#E8DFEC',
  ink: '#2B1F42',
  inkSoft: '#5B4D73',
  inkFaint: '#695B80',
  primary: '#C3AEF2',
  onPrimary: '#241540',
  onPrimarySoft: '#41306B',
  primaryLine: '#A189DC',
  primaryText: '#5F42AD',
  mid: '#D6C7F7',
  onMid: '#241540',
  tint: '#E9E0FB',
  low: '#ECE8EE',
  tintWash: '#F5F0FE',
  promo: '#FFCDB2',
  promoWash: '#FFF4ED',
  onPromo: '#7A3110',
  danger: '#B42318',
};

/** Milk-coffee brown on light tan, with sage for offers. */
const latte: Palette = {
  background: '#F8F0E4',
  surface: '#FFFBF5',
  sunken: '#EFE3D2',
  line: '#E2D2BC',
  ink: '#33231A',
  inkSoft: '#5F4A3C',
  inkFaint: '#6B5545',
  primary: '#8A5A3B',
  onPrimary: '#FFF8EF',
  onPrimarySoft: '#FBEBDA',
  primaryLine: '#A9785A',
  primaryText: '#7A4A2C',
  mid: '#C99B76',
  onMid: '#2B1A10',
  tint: '#E8CFB6',
  low: '#E4DACC',
  tintWash: '#F5E7D6',
  promo: '#C9D8B6',
  promoWash: '#EFF3E4',
  onPromo: '#35491F',
  danger: '#A3221C',
};

/** Dark chocolate on tan, with dusty pink for offers. */
const mocha: Palette = {
  background: '#F1E6D6',
  surface: '#FBF5EB',
  sunken: '#E7D8C3',
  line: '#D8C5AB',
  ink: '#2A1A13',
  inkSoft: '#543F33',
  inkFaint: '#604A3D',
  primary: '#573628',
  onPrimary: '#FBF1E3',
  onPrimarySoft: '#E9D5C0',
  primaryLine: '#7D5747',
  primaryText: '#5E3827',
  mid: '#A67B5F',
  onMid: '#1D0F09',
  tint: '#DCC1A4',
  low: '#DACDBB',
  tintWash: '#EDDCC6',
  promo: '#EDC3BC',
  promoWash: '#F9E9E4',
  onPromo: '#6E2A22',
  danger: '#981B1B',
};

/** Pastel caramel on the lightest tan, with sage for offers. */
const caramel: Palette = {
  background: '#FBF5EB',
  surface: '#FFFDF9',
  sunken: '#F3E9DA',
  line: '#E8DAC5',
  ink: '#38261A',
  inkSoft: '#665040',
  inkFaint: '#735C4A',
  primary: '#DDAF82',
  onPrimary: '#35200F',
  onPrimarySoft: '#4C301B',
  primaryLine: '#C08E5E',
  primaryText: '#83501F',
  mid: '#E8C7A3',
  onMid: '#35200F',
  tint: '#F2DDC4',
  low: '#EAE2D6',
  tintWash: '#F9EDDD',
  promo: '#CBDDBC',
  promoWash: '#F1F6EA',
  onPromo: '#33491F',
  danger: '#A8231D',
};

export const palettes = { cobalt, gallery, tangerine, wayfinder, peach, rose, butter, lilac, latte, mocha, caramel };
