/**
 * Game-agnostic session layer: lobby/join, and a host-authoritative replicated
 * event log delivered reliably and in order to every device over a lossy,
 * half-duplex, multi-channel Link.
 *
 * Topology: star. Each client sends proposals to the host. The link can provide one shared
 * channel or multiple carriers. Receipts on a shared channel use seat-based slots.
 *
 * Reliability:
 *  - Client -> host: PROPOSE is retried until the host's LOG broadcast echoes it
 *    (the broadcast is the implicit ACK) or a REJECT arrives.
 *  - Host -> clients: LOG broadcasts are retried until every client that did not
 *    propose the entry ACKs it. Clients report their contiguous index so the
 *    host resends exactly what is missing.
 *  - Every LOG carries the state hash after its last entry; a client that
 *    disagrees resets and replays the log from the start (desync recovery).
 */
export type { Player, SessionGame } from '../games/contract';
export { HostSession } from './host-session';
export { ClientSession, type SubmitResult } from './client-session';
export { channelForSlot, type SessionOptions } from './session-base';
