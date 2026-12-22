/** The languages of the Settings window and their flags (3:2 SVG shapes, from the mockups). */
export const LANGUAGES = [
  { id: "en", name: "English", flag: "gb" },
  { id: "fr", name: "Français", flag: "fr" },
  { id: "es", name: "Español", flag: "es" },
  { id: "de", name: "Deutsch", flag: "de" },
  { id: "pt-BR", name: "Português (Brasil)", flag: "br" },
  { id: "it", name: "Italiano", flag: "it" },
  { id: "nl", name: "Nederlands", flag: "nl" },
  { id: "pl", name: "Polski", flag: "pl" },
  { id: "tr", name: "Türkçe", flag: "tr" },
  { id: "ru", name: "Русский", flag: "ru" },
  { id: "ja", name: "日本語", flag: "jp" },
  { id: "ko", name: "한국어", flag: "kr" },
  { id: "zh-CN", name: "简体中文", flag: "cn" },
] as const;

export type Language = (typeof LANGUAGES)[number]["id"];

export const LANGUAGE_IDS: readonly Language[] = LANGUAGES.map((language) => language.id);

export const FLAGS: Record<(typeof LANGUAGES)[number]["flag"], string> = {
  gb: '<rect x="0" y="0" width="3" height="2" fill="#012169"/><path d="M0 0L3 2M3 0L0 2" stroke="#fff" stroke-width=".4"/><path d="M0 0L3 2M3 0L0 2" stroke="#C8102E" stroke-width=".16"/><path d="M1.5 0V2M0 1H3" stroke="#fff" stroke-width=".66"/><path d="M1.5 0V2M0 1H3" stroke="#C8102E" stroke-width=".4"/>',
  fr: '<rect x="0" y="0" width="1" height="2" fill="#0055A4"/><rect x="1" y="0" width="1" height="2" fill="#fff"/><rect x="2" y="0" width="1" height="2" fill="#EF4135"/>',
  es: '<rect x="0" y="0" width="3" height="2" fill="#AA151B"/><rect x="0" y="0.5" width="3" height="1" fill="#F1BF00"/>',
  de: '<rect x="0" y="0" width="3" height="0.667" fill="#111"/><rect x="0" y="0.667" width="3" height="0.667" fill="#D00"/><rect x="0" y="1.333" width="3" height="0.667" fill="#FFCE00"/>',
  br: '<rect x="0" y="0" width="3" height="2" fill="#009B3A"/><polygon points="1.5,.2 2.75,1 1.5,1.8 .25,1" fill="#FEDF00"/><circle cx="1.5" cy="1" r="0.45" fill="#002776"/>',
  it: '<rect x="0" y="0" width="1" height="2" fill="#008C45"/><rect x="1" y="0" width="1" height="2" fill="#F4F5F0"/><rect x="2" y="0" width="1" height="2" fill="#CD212A"/>',
  nl: '<rect x="0" y="0" width="3" height="0.667" fill="#AE1C28"/><rect x="0" y="0.667" width="3" height="0.667" fill="#fff"/><rect x="0" y="1.333" width="3" height="0.667" fill="#21468B"/>',
  pl: '<rect x="0" y="0" width="3" height="1" fill="#fff"/><rect x="0" y="1" width="3" height="1" fill="#DC143C"/>',
  tr: '<rect x="0" y="0" width="3" height="2" fill="#E30A17"/><circle cx="1.05" cy="1" r="0.5" fill="#fff"/><circle cx="1.18" cy="1" r="0.4" fill="#E30A17"/><polygon points="1.720,0.740 1.781,0.916 1.967,0.920 1.819,1.032 1.873,1.210 1.720,1.104 1.567,1.210 1.621,1.032 1.473,0.920 1.659,0.916" fill="#fff"/>',
  ru: '<rect x="0" y="0" width="3" height="0.667" fill="#fff"/><rect x="0" y="0.667" width="3" height="0.667" fill="#0039A6"/><rect x="0" y="1.333" width="3" height="0.667" fill="#D52B1E"/>',
  jp: '<rect x="0" y="0" width="3" height="2" fill="#fff"/><circle cx="1.5" cy="1" r="0.6" fill="#BC002D"/>',
  kr: '<rect x="0" y="0" width="3" height="2" fill="#fff"/><g transform="rotate(34 1.5 1)"><path d="M1 1a.5.5 0 0 1 1 0z" fill="#CD2E3A"/><path d="M1 1a.5.5 0 0 0 1 0z" fill="#0047A0"/><circle cx="1.25" cy="1" r="0.25" fill="#CD2E3A"/><circle cx="1.75" cy="1" r="0.25" fill="#0047A0"/></g><g transform="rotate(-56 1.5 1)"><rect x="1.28" y="0.16" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.25" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.34" width="0.44" height="0.055" fill="#111"/></g><g transform="rotate(56 1.5 1)"><rect x="1.28" y="0.16" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.25" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.34" width="0.44" height="0.055" fill="#111"/></g><g transform="rotate(124 1.5 1)"><rect x="1.28" y="0.16" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.25" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.34" width="0.44" height="0.055" fill="#111"/></g><g transform="rotate(236 1.5 1)"><rect x="1.28" y="0.16" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.25" width="0.44" height="0.055" fill="#111"/><rect x="1.28" y="0.34" width="0.44" height="0.055" fill="#111"/></g>',
  cn: '<rect x="0" y="0" width="3" height="2" fill="#EE1C25"/><polygon points="0.500,0.200 0.571,0.403 0.785,0.407 0.614,0.537 0.676,0.743 0.500,0.620 0.324,0.743 0.386,0.537 0.215,0.407 0.429,0.403" fill="#FF0"/><polygon points="1.000,0.100 1.024,0.168 1.095,0.169 1.038,0.212 1.059,0.281 1.000,0.240 0.941,0.281 0.962,0.212 0.905,0.169 0.976,0.168" fill="#FF0"/><polygon points="1.200,0.300 1.224,0.368 1.295,0.369 1.238,0.412 1.259,0.481 1.200,0.440 1.141,0.481 1.162,0.412 1.105,0.369 1.176,0.368" fill="#FF0"/><polygon points="1.200,0.600 1.224,0.668 1.295,0.669 1.238,0.712 1.259,0.781 1.200,0.740 1.141,0.781 1.162,0.712 1.105,0.669 1.176,0.668" fill="#FF0"/><polygon points="1.000,0.800 1.024,0.868 1.095,0.869 1.038,0.912 1.059,0.981 1.000,0.940 0.941,0.981 0.962,0.912 0.905,0.869 0.976,0.868" fill="#FF0"/>',
};
