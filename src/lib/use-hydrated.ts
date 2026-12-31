import * as React from "react";

const never = () => () => {};

/**
 * False on the server and in the browser's first render of server HTML, then true.
 *
 * A page can be hydrated after its layout, when data saved on the device is already back. Its first
 * render must still match the HTML, which has none of that data, or React throws the HTML away.
 */
export function useHydrated(): boolean {
  return React.useSyncExternalStore(never, () => true, () => false);
}
