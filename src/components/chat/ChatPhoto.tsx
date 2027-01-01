import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { chatPhoto } from '../../lib/photos';

// A picture sent in a chat. Only the people who can read that chat may see it, so it is fetched with the reader's own sign-in.
export default function ChatPhoto({ name }: { name: string }) {
  const [src, setSrc] = useState<string | null>(null); // null while it loads, empty when it did not
  const [tries, setTries] = useState(0);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let url = '', gone = false;
    void chatPhoto(name).then(({ data }) => {
      if (gone) return;
      url = data ? URL.createObjectURL(data) : '';
      setSrc(url);
    });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [name, tries]);

  if (src === null) return <span className="sk chat-photo" role="status" aria-label="Loading the picture" />;
  if (!src) return <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setSrc(null); setTries(tries + 1); }}>The picture did not load. Try again</button>;
  return (
    <>
      <button className="chat-photo" type="button" aria-label="Open the picture" onClick={() => setBig(true)}><img src={src} alt="Picture in this chat" /></button>
      {big && (
        <dialog className="gallery lightbox" aria-label="Picture" ref={(d) => { if (d && !d.open) d.showModal?.(); }} onClose={() => setBig(false)}>
          <div className="gallery-stage">
            <img src={src} alt="Picture in this chat, enlarged" />
            <button className="gallery-full" type="button" onClick={() => setBig(false)}><X aria-hidden="true" /> Close</button>
          </div>
        </dialog>
      )}
    </>
  );
}
