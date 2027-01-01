import { Copy } from 'lucide-react';
import { toast } from 'sonner';

// A small copy button for one value (an email, a phone number) shown beside it.
export default function CopyIcon({ text, what }: { text: string; what: string }) {
  const copy = () => navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied.`), () => toast.error(`Could not copy the ${what.toLowerCase()}.`));
  return (
    <button className="copy-icon" type="button" aria-label={`Copy ${what.toLowerCase()}`} title={`Copy ${what.toLowerCase()}`} onClick={(e) => { e.stopPropagation(); void copy(); }}>
      <Copy size={14} aria-hidden="true" />
    </button>
  );
}
