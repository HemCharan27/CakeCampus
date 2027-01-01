import jwt from 'jsonwebtoken';

// Verifies Firebase ID tokens as described at
// https://firebase.google.com/docs/auth/admin/verify-id-tokens (third-party JWT library section)
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certs: Record<string, string> = {};
let certsExpireAt = 0;

const getGoogleCerts = async (): Promise<Record<string, string>> => {
  if (Date.now() >= certsExpireAt) {
    const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Failed to fetch Google certificates (${res.status}).`);
    certs = await res.json() as Record<string, string>;
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 0);
    certsExpireAt = Date.now() + maxAge * 1000;
  }
  return certs;
};

export const verifyFirebaseIdToken = async (
  idToken: string,
  projectId: string,
  loadCerts = getGoogleCerts
): Promise<{ sub: string; email: string; name?: string; picture?: string }> => {
  const kid = jwt.decode(idToken, { complete: true })?.header.kid;
  const cert = kid ? (await loadCerts())[kid] : undefined;
  if (!cert) throw new Error('Unknown token signing key.');

  const claims: any = jwt.verify(idToken, cert, {
    algorithms: ['RS256'],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`
  });
  if (!claims.sub || !claims.email || !claims.email_verified) throw new Error('Token has no verified email.');
  return claims;
};
