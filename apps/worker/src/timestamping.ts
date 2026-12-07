import { readFileSync } from 'node:fs';
import { type X509Certificate } from 'node:crypto';
import {
  builtInTrustAnchors,
  NoopTimestampProvider,
  parseCertificates,
  Rfc3161TimestampProvider,
  type TimestampProvider,
} from '@domik/core';
import { type WorkerConfig } from '@domik/shared/config';

/** TSA roots: the configured PEM file, else the built-in development roots. */
export function loadTimestampTrust(
  config: Pick<WorkerConfig, 'TSA_CA_CERT_FILE'>,
): X509Certificate[] {
  if (!config.TSA_CA_CERT_FILE) return builtInTrustAnchors();
  const anchors = parseCertificates(readFileSync(config.TSA_CA_CERT_FILE, 'utf8'));
  if (anchors.length === 0) {
    throw new Error(`TSA_CA_CERT_FILE ${config.TSA_CA_CERT_FILE} contains no PEM certificate`);
  }
  return anchors;
}

export function createTimestampProvider(
  config: WorkerConfig,
  trustAnchors: readonly X509Certificate[],
): TimestampProvider {
  if (config.TSA_PROVIDER === 'none') return new NoopTimestampProvider();
  return new Rfc3161TimestampProvider({
    url: config.TSA_URL,
    trustAnchors,
    timeoutMs: config.TSA_TIMEOUT_MS,
  });
}
