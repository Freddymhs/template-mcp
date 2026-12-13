export interface RunningTransport {
  close(): Promise<void>;
}

export interface HttpTransportOptions {
  host: string;
  port: number;
  allowedHosts: readonly string[];
}

export interface RunningHttpTransport extends RunningTransport {
  // Puerto real de escucha (útil con port 0 en tests).
  port: number;
  activeSessions(): number;
}
