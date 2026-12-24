/**
 * The account this tab may announce to other tabs: only one the server has just confirmed
 * for this tab's cookie. Cached data restored from the device, or kept after a failed
 * request, is not proof of who is signed in now.
 */
export function confirmedAccount(state: {
  shellUserId: string;
  fetchedUserId: string | undefined;
  isSuccess: boolean;
  /** The server gave this tab the answer; it wasn't restored from the device. */
  isAnsweredHere: boolean;
  isPlaceholderData: boolean;
}): string | null {
  const { shellUserId, fetchedUserId, isSuccess, isAnsweredHere, isPlaceholderData } = state;
  if (!fetchedUserId || fetchedUserId !== shellUserId) return null;
  if (!isSuccess || !isAnsweredHere || isPlaceholderData) return null;
  return fetchedUserId;
}
