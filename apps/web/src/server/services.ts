import 'server-only';
import { type X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  builtInTrustAnchors,
  ManualIdentityProvider,
  parseCertificates,
  type ObjectStorage,
  type ServiceContext,
  systemClock,
  type VatRegistry,
  ViesVatRegistry,
} from '@domik/core';
import { createUnitOfWork } from '@domik/db';
import { DssSignatureValidator } from '@domik/dss';
import { renderDocumentPdf } from '@domik/pdf';
import { createS3Storage } from '@domik/storage';
import { serverConfig } from './config';
import { dbHandle } from './db';

const globalForStorage = globalThis as unknown as { __domikStorage?: ObjectStorage };

function storage(): ObjectStorage {
  if (!globalForStorage.__domikStorage) {
    const c = serverConfig();
    globalForStorage.__domikStorage = createS3Storage({
      endpoint: c.S3_ENDPOINT,
      region: c.S3_REGION,
      bucket: c.S3_BUCKET,
      accessKeyId: c.S3_ACCESS_KEY_ID,
      secretAccessKey: c.S3_SECRET_ACCESS_KEY,
      forcePathStyle: c.S3_FORCE_PATH_STYLE,
    });
  }
  return globalForStorage.__domikStorage;
}

const vatRegistry: VatRegistry = new ViesVatRegistry();

let timestampTrust: X509Certificate[] | undefined;
/** Roots of the TSA (TSA_CA_CERT_FILE, else built-in dev roots) for verifying bid time-stamps. */
function tsaRoots(): X509Certificate[] {
  const file = serverConfig().TSA_CA_CERT_FILE;
  timestampTrust ??= file ? parseCertificates(readFileSync(file, 'utf8')) : builtInTrustAnchors();
  return timestampTrust;
}

/** Dependencies handed to every core service call. */
export function serviceContext(): ServiceContext {
  return {
    uow: createUnitOfWork(dbHandle().db),
    clock: systemClock,
    storage: storage(),
    // MVP: identities are verified manually by the trustee. Swap here for SI-PASS etc.
    identity: new ManualIdentityProvider(),
    appUrl: serverConfig().APP_URL.replace(/\/$/, ''),
    pdf: { render: renderDocumentPdf },
    signatures: new DssSignatureValidator(serverConfig().DSS_URL),
    signaturePolicy: {
      requireQualified: serverConfig().SIGNATURE_REQUIRE_QUALIFIED,
      manual: serverConfig().SIGNATURE_VALIDATION === 'manual',
    },
    vat: vatRegistry,
    timestampTrust: tsaRoots(),
  };
}
