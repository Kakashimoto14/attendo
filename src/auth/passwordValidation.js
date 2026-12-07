export const passwordRules = [
  { key: 'length', label: 'At least 12 characters', check: value => value.length >= 12 },
  { key: 'lowercase', label: 'One lowercase letter', check: value => /[a-z]/.test(value) },
  { key: 'uppercase', label: 'One uppercase letter', check: value => /[A-Z]/.test(value) },
  { key: 'number', label: 'One number', check: value => /\d/.test(value) },
  { key: 'symbol', label: 'One special character', check: value => /[^A-Za-z0-9]/.test(value) }
];

const commonPasswordFragments = [
  'password', 'qwerty', 'letmein', 'welcome', 'admin', 'login', 'iloveyou',
  'monkey', 'dragon', 'sunshine', 'princess', 'football', 'baseball', 'master',
  'changeme'
];

function hasCommonPassword(value) {
  const normalized = value.toLowerCase()
    .replace(/@/g, 'a')
    .replace(/[013457$!]/g, character => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '$': 's', '!': 'i' })[character])
    .replace(/[^a-z]/g, '');
  return commonPasswordFragments.some(fragment => normalized.includes(fragment));
}

function hasObviousPattern(value) {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const patterns = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  return patterns.some(pattern => {
    const reverse = [...pattern].reverse().join('');
    return [pattern, reverse].some(sequence => {
      for (let index = 0; index <= sequence.length - 4; index += 1) {
        if (normalized.includes(sequence.slice(index, index + 4))) return true;
      }
      return false;
    });
  });
}

export const passwordQualityRules = [
  value => !hasCommonPassword(value),
  value => !/(.)\1{2,}/.test(value) && !/(.{3,})\1+/i.test(value),
  value => !hasObviousPattern(value)
];
