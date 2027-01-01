import { Camera, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { toast } from 'sonner';
import { avatarUrl, deleteAvatar, uploadAvatar } from '../../lib/photos';
import { report, supabase } from '../../lib/supabase';
import AvatarCrop from './AvatarCrop';

// The file picked may be up to 5 MB; what is saved is a 512 px square JPEG, far smaller.
export const AVATAR_MAX = 5 * 1024 * 1024;

// Your profile picture: picked, moved and zoomed in a round frame, shown to buyers on your seller card.
export default function ProfilePicture({ userId }: { userId: string }) {
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ file: File; image: ImageBitmap } | null>(null);
  useEffect(() => {
    void supabase?.from('profiles').select('avatar').eq('id', userId).maybeSingle().then(({ data }) => setAvatar((data?.avatar as string | null) ?? null));
  }, [userId]);

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !supabase) return;
    if (!file.type.startsWith('image/')) return void toast.error('Choose a picture file.');
    if (file.size > AVATAR_MAX) return void toast.error('The picture must be 5 MB or smaller.');
    try {
      setEditing({ file, image: await createImageBitmap(file) });
    } catch {
      toast.error('Could not read that picture. Try a JPEG or PNG.');
    }
  }

  async function save(jpeg: Blob) {
    setEditing(null);
    if (!supabase) return;
    setBusy(true);
    try {
      const name = crypto.randomUUID();
      if (!report(await uploadAvatar(name, jpeg))) return;
      if (!report(await supabase.rpc('set_avatar', { p_name: name }), 'Profile picture saved.')) return;
      if (avatar) void deleteAvatar(avatar);
      setAvatar(name);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!supabase || !avatar) return;
    if (!report(await supabase.rpc('set_avatar', { p_name: null }), 'Profile picture removed.')) return;
    void deleteAvatar(avatar);
    setAvatar(null);
  }

  return (
    <div className="me-photo">
      <span className="avatar-big">{avatar ? <img src={avatarUrl(avatar)} alt="Your profile picture" /> : <UserRound aria-hidden="true" />}</span>
      <div className="me-photo-actions">
        <label className={`btn btn-ghost btn-sm${busy ? ' disabled' : ''}`}>
            <Camera size={14} aria-hidden="true" /> {avatar ? 'Change picture' : 'Upload picture'}
            <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pick} />
          </label>
          {avatar && <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={remove}>Remove</button>}
        <small className="muted">Up to 5 MB. Move and zoom it before saving. Buyers see it on your seller card.</small>
      </div>
      {editing && <AvatarCrop file={editing.file} image={editing.image} onCancel={() => setEditing(null)} onSave={save} />}
    </div>
  );
}
