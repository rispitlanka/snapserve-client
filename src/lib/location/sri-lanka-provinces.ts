export const SRI_LANKA_COUNTRY = 'Sri Lanka';

export const SRI_LANKA_PROVINCES = [
  {
    province: 'Western Province',
    districts: ['Colombo', 'Gampaha', 'Kalutara'],
  },
  {
    province: 'Central Province',
    districts: ['Kandy', 'Matale', 'Nuwara Eliya'],
  },
  {
    province: 'Southern Province',
    districts: ['Galle', 'Matara', 'Hambantota'],
  },
  {
    province: 'Northern Province',
    districts: ['Jaffna', 'Kilinochchi', 'Mannar', 'Mullaitivu', 'Vavuniya'],
  },
  {
    province: 'Eastern Province',
    districts: ['Trincomalee', 'Batticaloa', 'Ampara'],
  },
  {
    province: 'North Western Province',
    districts: ['Kurunegala', 'Puttalam'],
  },
  {
    province: 'North Central Province',
    districts: ['Anuradhapura', 'Polonnaruwa'],
  },
  {
    province: 'Uva Province',
    districts: ['Badulla', 'Monaragala'],
  },
  {
    province: 'Sabaragamuwa Province',
    districts: ['Ratnapura', 'Kegalle'],
  },
] as const;

const normalizeLocationValue = (value: string): string =>
  value.trim().toLowerCase().replace(/\s+/g, ' ');

export const isSriLankaCountry = (country: string): boolean => {
  const normalized = normalizeLocationValue(country);
  return (
    normalized === 'sri lanka' ||
    normalized === 'srilanka' ||
    normalized === 'lk' ||
    normalized === 'lanka'
  );
};

export const getSriLankaProvinceNames = (): string[] =>
  SRI_LANKA_PROVINCES.map((entry) => entry.province);

/** Canonical province label for select options, or null if unknown. */
export const resolveSriLankaProvince = (province: string): string | null => {
  const normalized = normalizeLocationValue(province);
  if (!normalized) return null;

  const exact = SRI_LANKA_PROVINCES.find(
    (entry) => normalizeLocationValue(entry.province) === normalized,
  );
  if (exact) return exact.province;

  // Accept short forms like "Western" for "Western Province".
  const shortMatch = SRI_LANKA_PROVINCES.find((entry) => {
    const shortName = normalizeLocationValue(
      entry.province.replace(/\s+province$/i, ''),
    );
    return shortName === normalized;
  });

  return shortMatch?.province ?? null;
};

export const getSriLankaDistricts = (province: string): string[] => {
  const resolvedProvince = resolveSriLankaProvince(province);
  if (!resolvedProvince) return [];

  const match = SRI_LANKA_PROVINCES.find(
    (entry) => entry.province === resolvedProvince,
  );
  return match ? [...match.districts] : [];
};

/** Canonical district/city label for select options, or null if unknown. */
export const resolveSriLankaDistrict = (
  province: string,
  district: string,
): string | null => {
  const normalized = normalizeLocationValue(district);
  if (!normalized) return null;

  return (
    getSriLankaDistricts(province).find(
      (name) => normalizeLocationValue(name) === normalized,
    ) ?? null
  );
};

export const isSriLankaProvince = (province: string): boolean =>
  resolveSriLankaProvince(province) !== null;

export const isSriLankaDistrict = (
  province: string,
  district: string,
): boolean => resolveSriLankaDistrict(province, district) !== null;

/** Normalize country/province/city so Sri Lanka selects can auto-select. */
export const canonicalizeSriLankaLocation = (
  country: string,
  province: string,
  city: string,
): { country: string; province: string; city: string } => {
  const resolvedCountry = isSriLankaCountry(country)
    ? SRI_LANKA_COUNTRY
    : country;

  if (!isSriLankaCountry(resolvedCountry)) {
    return { country: resolvedCountry, province, city };
  }

  const resolvedProvince = resolveSriLankaProvince(province) ?? '';
  const resolvedCity = resolvedProvince
    ? (resolveSriLankaDistrict(resolvedProvince, city) ?? '')
    : '';

  return {
    country: resolvedCountry,
    province: resolvedProvince,
    city: resolvedCity,
  };
};
