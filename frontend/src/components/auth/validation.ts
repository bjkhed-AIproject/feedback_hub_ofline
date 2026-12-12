const MAX_NAME_LENGTH = 255;
const MAX_EMAIL_LENGTH = 255;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

/** Each check returns a message, or undefined if the value is fine. */
export const checkEmail = (email: string): string | undefined => {
  if (!email) return 'Enter your email address.';
  if (email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Enter a valid email address, such as name@example.com.';
  }
  return undefined;
};

export const checkNewPassword = (password: string): string | undefined => {
  if (!password) return 'Choose a password.';
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  // bcrypt reads only 72 bytes, and accented letters or emoji take more than one.
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return 'This password is too long. Use at most 72 characters, or fewer with accents or emoji.';
  }
  return undefined;
};

export const checkName = (name: string): string | undefined =>
  name.length > MAX_NAME_LENGTH ? `Use at most ${MAX_NAME_LENGTH} characters.` : undefined;
