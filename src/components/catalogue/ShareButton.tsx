import { Share2 } from 'lucide-react';
import { toast } from 'sonner';

export default function ShareButton({ path, name }: { path: string; name: string }) {
  const url = new URL(path, window.location.origin).href;
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => toast.success('Link copied.'),
      () => toast.info(`Copy this link: ${url}`, { duration: 20000 }),
    );
  return (
    <button className="btn btn-ghost btn-sm" type="button" aria-label={`Copy a link to ${name}`} onClick={copy}>
      <Share2 size={14} aria-hidden="true" /> Share
    </button>
  );
}
