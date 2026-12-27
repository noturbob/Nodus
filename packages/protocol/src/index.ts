export const PROTOCOL_VERSION = 1 as const;

export const relayProtocol = `nodus.v${PROTOCOL_VERSION}`;
export const heartbeatMs = 20_000;

// Only a request ID and the presence of a selection cross the relay.
export const statusRequest = /^status:([a-f0-9-]{36})$/;
export const statusResponse = /^status:([a-f0-9-]{36}):(boxed|idle)$/;

export const snapshotLimit = 8000;
export const snapshotTimeout = 45000;
export const snapshotRequest = /^snapshot:([a-f0-9-]{36})$/;
export const snapshotReply = /^snapshot:([a-f0-9-]{36}):([\s\S]{0,8000})$/;
