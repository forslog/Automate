import forge from 'node-forge';

export interface KeystoreParams {
  alias: string;
  password: string;
  commonName: string;
  organization: string;
  countryCode: string;
  validityDays: number;
}

export interface GeneratedKeystoreResult {
  filename: string;
  alias: string;
  password: string;
  commonName: string;
  organization: string;
  countryCode: string;
  validityDays: number;
  sha256Fingerprint: string;
  sha1Fingerprint: string;
  keystoreBytes: Uint8Array;
  keystoreBase64: string;
  generatedAtIso: string;
}

export const DEFAULT_KEYSTORE_PARAMS: Omit<KeystoreParams, 'password'> = {
  alias: 'droidflow-release',
  commonName: 'DroidFlow Automation',
  organization: 'DroidFlow',
  countryCode: 'FR',
  validityDays: 10000,
};

const PASSWORD_CHARSET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#_-';

export function generateStrongKeystorePassword(length = 22): string {
  const safeLength = Math.max(12, Math.min(64, length));
  const randomBytes = new Uint8Array(safeLength * 2);
  globalThis.crypto.getRandomValues(randomBytes);

  const chars: string[] = [];
  for (let i = 0; i < randomBytes.length && chars.length < safeLength; i++) {
    const byte = randomBytes[i];
    const maxUnbiased = 256 - (256 % PASSWORD_CHARSET.length);
    if (byte < maxUnbiased) {
      chars.push(PASSWORD_CHARSET[byte % PASSWORD_CHARSET.length]);
    }
  }
  while (chars.length < safeLength) {
    const fallback = new Uint8Array(1);
    globalThis.crypto.getRandomValues(fallback);
    chars.push(PASSWORD_CHARSET[fallback[0] % PASSWORD_CHARSET.length]);
  }
  return chars.join('');
}

export function validateKeystoreParams(params: KeystoreParams): string | null {
  const alias = params.alias.trim();
  if (!alias || !/^[a-zA-Z0-9._-]{2,64}$/.test(alias)) {
    return "L’alias doit contenir entre 2 et 64 caractères (lettres, chiffres, '.', '_' ou '-').";
  }
  if (!params.password || params.password.length < 6) {
    return 'Le mot de passe du Keystore doit contenir au moins 6 caractères.';
  }
  if (!params.commonName.trim()) {
    return 'Le nom complet (CN) du certificat est requis.';
  }
  if (!/^[A-Z]{2}$/.test(params.countryCode.trim().toUpperCase())) {
    return 'Le code pays doit comporter exactement 2 lettres (ex : FR).';
  }
  if (
    !Number.isFinite(params.validityDays) ||
    params.validityDays < 1 ||
    params.validityDays > 36500
  ) {
    return 'La validité doit être comprise entre 1 et 36 500 jours.';
  }
  return null;
}

function formatFingerprint(hexDigest: string): string {
  return (hexDigest.toUpperCase().match(/.{1,2}/g) ?? []).join(':');
}

function generatePositiveSerialHex(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  // Force positive ASN.1 INTEGER (MSB = 0) and non-zero leading byte
  bytes[0] = (bytes[0] & 0x7f) | 0x01;
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function binaryStringToUint8Array(binary: string): Uint8Array {
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i) & 0xff;
  }
  return out;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return globalThis.btoa(binary);
}

export function generateAndroidKeystore(
  params: KeystoreParams
): GeneratedKeystoreResult {
  const validationError = validateKeystoreParams(params);
  if (validationError) {
    throw new Error(validationError);
  }

  const alias = params.alias.trim();
  const commonName = params.commonName.trim();
  const organization = params.organization.trim() || 'DroidFlow';
  const countryCode = params.countryCode.trim().toUpperCase();
  const validityDays = Math.round(params.validityDays);

  const keypair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = keypair.publicKey;
  cert.serialNumber = generatePositiveSerialHex();

  const now = new Date();
  cert.validity.notBefore = new Date(now.getTime() - 60_000);
  cert.validity.notAfter = new Date(
    now.getTime() + validityDays * 24 * 60 * 60 * 1000
  );

  const attrs: forge.pki.CertificateField[] = [
    { name: 'commonName', value: commonName },
    { name: 'organizationalUnitName', value: 'Mobile' },
    { name: 'organizationName', value: organization },
    { name: 'countryName', value: countryCode },
  ];

  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    {
      name: 'basicConstraints',
      cA: false,
    },
    {
      name: 'keyUsage',
      digitalSignature: true,
      keyEncipherment: true,
    },
    {
      name: 'subjectKeyIdentifier',
    },
  ]);

  cert.sign(keypair.privateKey, forge.md.sha256.create());

  const certDerBytes = forge.asn1
    .toDer(forge.pki.certificateToAsn1(cert))
    .getBytes();
  const sha256Md = forge.md.sha256.create();
  sha256Md.update(certDerBytes);
  const sha1Md = forge.md.sha1.create();
  sha1Md.update(certDerBytes);

  // Use 3DES PKCS#12 encryption so both Java 17 keytool/Gradle/apksigner and OpenSSL 3 read it cleanly
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    keypair.privateKey,
    [cert],
    params.password,
    {
      algorithm: '3des',
      friendlyName: alias,
      generateLocalKeyId: true,
    }
  );
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const keystoreBytes = binaryStringToUint8Array(p12Der);
  const keystoreBase64 = uint8ArrayToBase64(keystoreBytes);

  return {
    filename: 'release-keystore.jks',
    alias,
    password: params.password,
    commonName,
    organization,
    countryCode,
    validityDays,
    sha256Fingerprint: formatFingerprint(sha256Md.digest().toHex()),
    sha1Fingerprint: formatFingerprint(sha1Md.digest().toHex()),
    keystoreBytes,
    keystoreBase64,
    generatedAtIso: now.toISOString(),
  };
}

export function buildKeytoolCliCommand(params: KeystoreParams): string {
  const alias = params.alias.trim() || DEFAULT_KEYSTORE_PARAMS.alias;
  const cn = (params.commonName.trim() || DEFAULT_KEYSTORE_PARAMS.commonName).replaceAll('"', '\\"');
  const org = (params.organization.trim() || DEFAULT_KEYSTORE_PARAMS.organization).replaceAll('"', '\\"');
  const country = (params.countryCode.trim().toUpperCase() || 'FR').slice(0, 2);
  const days = Math.max(1, Math.round(params.validityDays || 10000));

  return `keytool -genkeypair -v -storetype PKCS12 \\
  -keystore release-keystore.jks \\
  -alias "${alias}" \\
  -keyalg RSA -keysize 2048 -validity ${days} \\
  -dname "CN=${cn}, OU=Mobile, O=${org}, C=${country}" && \\
base64 -w 0 release-keystore.jks > keystore.base64.txt`;
}
