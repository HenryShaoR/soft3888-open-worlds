export function VersionConflictNotice({ message, latestUrl }: { message: string | null; latestUrl: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="my-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
      <p>{message} Your unsaved inputs are still here. Copy anything you want to keep before reloading this editor.</p>
      <a href={latestUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block underline">
        Open latest version in a new tab
      </a>
    </div>
  );
}
