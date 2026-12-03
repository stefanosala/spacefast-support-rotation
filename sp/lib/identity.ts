import { get_userdata } from "spacepress/server/wp";
import { memberByEmail, memberBySpacefastName } from "./rotation";

/**
 * The roster key of a signed-in WordPress user, or "" when they are signed out
 * or not on the rotation. Native Sign in with Spacefast stores no email and only
 * a per-Space subject, so the Spacefast profile name it copies onto the user is
 * what identifies the person. The email is checked first in case it is present.
 */
export function memberKeyForUser(userId: number): string {
  if (userId <= 0) return "";
  const user = get_userdata(userId);
  if (!user) return "";
  const byEmail = memberByEmail(user.user_email);
  if (byEmail) return byEmail.key;
  const byName = memberBySpacefastName(user.display_name);
  return byName ? byName.key : "";
}

/** The signed-in user's display name, for the "not on the rotation" note. */
export function displayNameForUser(userId: number): string {
  if (userId <= 0) return "";
  const user = get_userdata(userId);
  return user ? user.display_name : "";
}
