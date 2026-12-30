export default function AuctionLoadError({ retry }) {
  return (
    <div role="alert" className="py-12 text-center text-ink-dim">
      <p>Couldn’t load auctions. Check your connection or try again in a moment.</p>
      <button className="mt-4 font-bold text-brand underline" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
