const origin1 = 'http://localhost:3000';
const origin2 = 'localhost:3000';

const normalizePublicOrigin = (origin) => {
  const fromArg = origin?.trim();
  if (fromArg) {
    return /^https?:\/\//i.test(fromArg)
      ? fromArg.replace(/\/$/, '')
      : `https://${fromArg.replace(/\/$/, '')}`;
  }
  return '';
};

console.log(normalizePublicOrigin(origin1));
console.log(normalizePublicOrigin(origin2));
