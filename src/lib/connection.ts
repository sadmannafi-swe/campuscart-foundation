/**
 * Whether API requests are getting through. `api()` reports every request: `false` when
 * it got no answer at all (offline, a network that drops the connection, a timeout),
 * `true` as soon as any answer arrives. ConnectionNotice listens.
 */
type Listener = (reachable: boolean) => void;

const listeners = new Set<Listener>();

export function reportConnection(reachable: boolean) {
  for (const listener of listeners) listener(reachable);
}

export function onConnectionChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
