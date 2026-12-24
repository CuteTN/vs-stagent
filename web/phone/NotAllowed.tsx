/** the PC's switch for this phone is off (D-1127): where to find it */
export function NotAllowed({ what }: { what: string }) {
  return (
    <section className="card">
      <h2>{what}</h2>
      <p>
        Your PC doesn’t let this phone do that yet. On the PC: <b>⚙ → 📱 Devices</b>, then tick <b>May use Claude and see its files</b> next to this phone.
      </p>
      <p className="muted small">This page notices it by itself.</p>
    </section>
  );
}
