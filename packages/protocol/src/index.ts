export const PROTOCOL_VERSION = 1 as const;

export const relayProtocol = `nodus.v${PROTOCOL_VERSION}`;
export const heartbeatMs = 20_000;

// Only a request ID and the presence of a selection cross the relay.
export const statusRequest = /^status:([a-f0-9-]{36})$/;
export const statusResponse = /^status:([a-f0-9-]{36}):(boxed|idle)$/;
