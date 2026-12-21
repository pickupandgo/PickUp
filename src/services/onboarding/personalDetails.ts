import type { ProfileInput } from './DriverOnboardingService';

export type Form = Pick<
  ProfileInput,
  | 'name'
  | 'city'
  | 'email'
  | 'residentialAddress'
  | 'state'
  | 'pinCode'
  | 'gender'
  | 'dateOfBirth'
>;
export const postal: {
  states: string[];
  pins: Record<string, [number, string]>;
} = require('./postal.json');
export const fields = [
  'name',
  'dateOfBirth',
  'gender',
  'email',
  'residentialAddress',
  'pinCode',
  'city',
  'state',
] as const;
export function displayDate(iso: string) {
  return iso.split('-').reverse().join('/');
}
export function formatBirth(input: string) {
  const digits = input.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)]
    .filter(Boolean)
    .join('/');
}
export function validateForm(
  f: Form,
  minimum?: number | null,
  now = new Date(),
) {
  const e: Record<string, string> = {};
  const name = f.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120)
    e.name = 'Enter your full name as shown on your ID.';
  const iso = f.dateOfBirth.split('/').reverse().join('-');
  const dob = new Date(iso + 'T00:00:00Z');
  const age =
    now.getUTCFullYear() -
    dob.getUTCFullYear() -
    Number(now.toISOString().slice(5, 10) < iso.slice(5));
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(iso) ||
    !Number.isFinite(+dob) ||
    dob.toISOString().slice(0, 10) !== iso ||
    iso >= now.toISOString().slice(0, 10) ||
    age > 120
  )
    e.dateOfBirth = 'Enter a valid past date.';
  else if (minimum && age < minimum)
    e.dateOfBirth = 'Minimum age is ' + minimum + ' years.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()))
    e.email = 'Enter a valid email address.';
  if (f.residentialAddress.trim().length < 5)
    e.residentialAddress = 'Enter your house, street and locality.';
  if (!/^[1-9]\d{5}$/.test(f.pinCode)) e.pinCode = 'Enter a valid 6-digit PIN.';
  if (f.city.trim().length < 2) e.city = 'Enter your city.';
  if (!postal.states.includes(f.state))
    e.state = 'Select your state or union territory.';
  const input = {
    ...f,
    name,
    dateOfBirth: iso,
    email: f.email.trim(),
    city: f.city.trim(),
    residentialAddress: f.residentialAddress.trim(),
  };
  return { errors: e, input };
}
