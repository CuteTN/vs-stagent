import crypto from 'node:crypto';

// A phone's passkey in software: answers the PC's question the way a real one does (ES256), or wrongly on purpose.

interface Question {
  mode: string;
  challenge: string;
}
const sha256 = (data: string | Buffer) => crypto.createHash('sha256').update(data).digest();

export class SoftPasskey {
  private readonly keys = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  constructor(
    readonly host: string,
    readonly credentialId = crypto.randomBytes(32).toString('base64url'),
  ) {}

  answer(question: Question, wrong: { origin?: string; rpId?: string; verified?: boolean } = {}): Record<string, unknown> {
    const setup = question.mode === 'setup';
    const clientData = Buffer.from(JSON.stringify({ type: setup ? 'webauthn.create' : 'webauthn.get', challenge: question.challenge, origin: wrong.origin ?? `https://${this.host}`, crossOrigin: false }));
    const authenticatorData = Buffer.concat([sha256(wrong.rpId ?? this.host), Buffer.from([wrong.verified === false ? 1 : 5]), Buffer.alloc(4)]);
    const signature = crypto.sign('sha256', Buffer.concat([authenticatorData, sha256(clientData)]), this.keys.privateKey);
    return {
      credentialId: this.credentialId,
      clientData: clientData.toString('base64url'),
      authenticatorData: authenticatorData.toString('base64url'),
      ...(setup ? { publicKey: this.keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), algorithm: -7 } : { signature: signature.toString('base64url') }),
    };
  }
}
