import { useEffect, useState } from 'react';
import { supabase, useAuth } from '../../lib/supabase';
import CopyIcon from './CopyIcon';

type Contact = { name: string | null; email: string | null; phone: string | null; country: string | null; code: string | null; username: string | null };

// Who sells this token and how to reach them. Super admins only; the database refuses everyone else.
export default function SellerContact({ token }: { token: string }) {
  const { role } = useAuth();
  const [contact, setContact] = useState<Contact | null>(null);
  useEffect(() => {
    if (role !== 'super_admin' || !supabase) return;
    void supabase.rpc('seller_contact', { p_token: token }).then(({ data }) => setContact((data as Contact[] | null)?.[0] ?? null));
  }, [role, token]);

  if (role !== 'super_admin' || !contact) return null;
  return (
    <div className="notice seller-contact">
      <b>Seller contact (super admin only)</b>
      <dl>
        <dt>Name</dt><dd>{contact.name || '—'}{contact.username && ` · ${contact.username}`}{contact.code && ` · ${contact.code}`}</dd>
        <dt>Contact number</dt><dd>{contact.phone ? <><a href={`tel:${contact.phone.replace(/\s/g, '')}`}>{contact.phone}</a> <CopyIcon text={contact.phone} what="Contact number" /></> : 'Not given'}</dd>
        <dt>Email</dt><dd>{contact.email ? <><a href={`mailto:${contact.email}`}>{contact.email}</a> <CopyIcon text={contact.email} what="Email" /></> : '—'}</dd>
        <dt>Country</dt><dd>{contact.country || '—'}</dd>
      </dl>
    </div>
  );
}
