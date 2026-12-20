import { useEffect, useRef, useState } from 'react';
import { api, post, type LockState } from './api.ts';

// 📱 🔐 The app's lock (Phase 30b, D-1132): your fingerprint / face, or the phone's PIN, when the app opens and after
// 15 min without use. The phone signs the PC's one-time number; the PC checks it (server/phoneLock.ts).

const toText = (data: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

interface Start {
  mode: 'setup' | 'unlock';
  challenge: string;
  rpId: string;
  userId: string;
  name: string;
  credentialId?: string;
}

/** asks for your finger; throws when you cancel or the phone can't */
async function askPhone(start: Start): Promise<object> {
  const challenge = toBytes(start.challenge);
  if (start.mode === 'setup') {
    const made = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { id: start.rpId, name: 'VS-Stagent' },
        user: { id: toBytes(start.userId), name: start.name, displayName: `VS-Stagent · ${start.name}` },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 120_000,
      },
    })) as PublicKeyCredential;
    const response = made.response as AuthenticatorAttestationResponse;
    return {
      credentialId: made.id,
      clientData: toText(response.clientDataJSON),
      authenticatorData: toText(response.getAuthenticatorData()),
      publicKey: toText(response.getPublicKey()!),
      algorithm: response.getPublicKeyAlgorithm(),
    };
  }
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: start.rpId,
      allowCredentials: [{ type: 'public-key', id: toBytes(start.credentialId!), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 120_000,
    },
  })) as PublicKeyCredential;
  const response = got.response as AuthenticatorAssertionResponse;
  return { credentialId: got.id, clientData: toText(response.clientDataJSON), authenticatorData: toText(response.authenticatorData), signature: toText(response.signature) };
}

export function Lock({ lock, onOpen, onGone, onReset }: { lock: LockState; onOpen: () => void; onGone: () => void; onReset: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [possible, setPossible] = useState(true);
  const asked = useRef(false);

  const unlock = async (byItself = false) => {
    setBusy(true);
    setProblem('');
    try {
      const start = await api<Start>('/phone/api/lock/start', {});
      if (start.status === 401) return onGone();
      if (start.status !== 200) throw new Error('Your PC didn’t answer. Try again.');
      if (start.body.mode !== (lock === 'setup' ? 'setup' : 'unlock')) return onReset(); // reset on the PC meanwhile: explain first, then ask
      let answer: object;
      try {
        answer = await askPhone(start.body);
      } catch (e) {
        // cancelled, or the phone wants a tap first: the button is right there
        if (!byItself) setProblem((e as Error).name === 'NotAllowedError' ? 'Not unlocked. Try again when you’re ready.' : `Your phone couldn’t do it: ${(e as Error).message}`);
        return;
      }
      const done = await post('/phone/api/lock/finish', answer);
      if (done.status === 401) return onGone();
      if (!done.body.ok) throw new Error(done.body.message ?? 'That didn’t work. Try again.');
      onOpen();
    } catch (e) {
      setProblem(e instanceof TypeError ? 'Can’t reach your PC. Is Tailscale on, here and on the PC?' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (lock === 'setup') {
      void (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.() ?? Promise.resolve(false)).then(setPossible, () => setPossible(false));
      return;
    }
    // opening the app asks at once; a page in the background waits until you look at it
    const ask = () => {
      if (asked.current || document.visibilityState !== 'visible') return;
      asked.current = true;
      void unlock(true);
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, [lock]);

  return (
    <section className="card center lock">
      <div className="big-emoji">🔐</div>
      {lock === 'setup' ? (
        <>
          <h2>Lock this app</h2>
          <p>Only you should open it: with your fingerprint, your face or the phone’s PIN. That stays on this phone; your PC only learns “yes, it’s you”.</p>
          <p className="muted small">It asks when you open the app, and again after 15 minutes without use.</p>
          {!possible && <p className="hint">This phone has no screen lock yet. Set one in the phone’s settings (fingerprint, face or PIN), then come back.</p>}
        </>
      ) : (
        <h2>Locked</h2>
      )}
      {problem && <p className="error">{problem}</p>}
      <button className="big" disabled={busy} onClick={() => unlock()}>
        {busy ? 'Waiting for you…' : lock === 'setup' ? 'Set up the lock' : 'Unlock'}
      </button>
      {lock === 'locked' && <p className="muted small">Doesn’t work any more? On your PC: ⚙ 📱 Devices → Reset lock.</p>}
    </section>
  );
}
