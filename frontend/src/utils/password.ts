// Mirrors password_error() in backend/endpoint/auth.py. The server is the
// authority; this exists so the form can answer before a round trip.
export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_HINT =
  "At least 8 characters, with an uppercase, a lowercase and a digit.";

export function getPasswordRequirements(password: string) {
  return [
    {
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: password.length >= PASSWORD_MIN_LENGTH,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    },
    {
      label: "Uppercase letter",
      met: /[A-Z]/.test(password),
      error: "Password must include an uppercase letter.",
    },
    {
      label: "Lowercase letter",
      met: /[a-z]/.test(password),
      error: "Password must include a lowercase letter.",
    },
    {
      label: "Digit",
      met: /[0-9]/.test(password),
      error: "Password must include a digit.",
    },
  ];
}

export function validatePassword(password: string): string {
  return getPasswordRequirements(password).find(({ met }) => !met)?.error ?? "";
}
