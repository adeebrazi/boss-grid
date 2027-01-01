import { useEffect, useState } from 'react';
import { report, supabase } from '../../lib/supabase';
import { deletePublic, downloadOriginal, uploadPublic } from '../../lib/photos';
import Redact from './Redact';

// Staff check the uploaded picture (names and tags are hidden again) and publish a copy.
export default function ReviewPhoto({ photo, name, onDone }: { photo: { id: number; original_path: string; public_path: string | null }; name: string; onDone: () => void }) {
  const [source, setSource] = useState<Blob | null>(null);
  useEffect(() => {
    let live = true;
    void downloadOriginal(photo.original_path).then((result) => {
      if (report(result) && live) setSource(result.data);
    });
    return () => {
      live = false;
    };
  }, [photo.original_path]);

  async function publish(blob: Blob) {
    if (!supabase) return;
    const path = `${crypto.randomUUID()}.jpg`;
    if (!report(await uploadPublic(path, blob))) return;
    if (!report(await supabase.rpc('review_photo', { p_id: photo.id, p_approve: true, p_public_path: path }), 'Photo approved.')) return;
    // the old copy may be the one that showed a name or tag
    if (photo.public_path) report(await deletePublic(photo.public_path));
    onDone();
  }

  return source ? <Redact source={source} name={name} saveLabel="Approve this copy" onSave={publish} onCancel={onDone} /> : <p>Loading photo…</p>;
}
