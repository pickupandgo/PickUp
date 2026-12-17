import { otpMatches } from './otp';

describe('pickup and delivery OTP comparison', () => {
  it('only accepts an equal four-digit ASCII string', () => {
    expect(otpMatches('1234', '1234')).toBe(true);
    for (const value of [
      '1235',
      '123',
      '12345',
      '１２３４',
      'é234',
      '1 34',
      null,
      1234,
    ]) {
      expect(otpMatches('1234', value)).toBe(false);
    }
    expect(otpMatches('123', '123')).toBe(false);
  });
});
