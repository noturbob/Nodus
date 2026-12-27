export const PROTOCOL_VERSION = 1 as const;

export const relayProtocol = `nodus.v${PROTOCOL_VERSION}`;
export const heartbeatMs = 20_000;
