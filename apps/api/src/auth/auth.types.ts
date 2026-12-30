import type { CurrentUser, DigitStyle, Locale, Theme } from "@arya-hms/shared";

/** The signed-in user attached to each request by JwtAuthGuard. Permissions are loaded fresh per request. */
export interface AuthUser {
  id: string;
  clinicId: string;
  email: string;
  fullName: string;
  locale: Locale;
  digitStyle: DigitStyle;
  theme: Theme;
  /** Refresh-token family of this login session. */
  sessionId: string;
  roles: { id: string; key: string; name: string }[];
  permissions: Set<string>;
}

export interface AccessTokenPayload {
  sub: string;
  cid: string;
  sid: string;
}

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export function toCurrentUser(user: AuthUser): CurrentUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    clinicId: user.clinicId,
    locale: user.locale,
    digitStyle: user.digitStyle,
    theme: user.theme,
    roles: user.roles,
    permissions: [...user.permissions].sort(),
  };
}
