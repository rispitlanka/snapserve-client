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

export const getSriLankaDistricts = (province: string): string[] => {
  const normalizedProvince = normalizeLocationValue(province);
  const match = SRI_LANKA_PROVINCES.find(
    (entry) => normalizeLocationValue(entry.province) === normalizedProvince,
  );
  return match ? [...match.districts] : [];
};

export const isSriLankaProvince = (province: string): boolean =>
  getSriLankaProvinceNames().some(
    (name) => normalizeLocationValue(name) === normalizeLocationValue(province),
  );

export const isSriLankaDistrict = (
  province: string,
  district: string,
): boolean =>
  getSriLankaDistricts(province).some(
    (name) => normalizeLocationValue(name) === normalizeLocationValue(district),
  );
