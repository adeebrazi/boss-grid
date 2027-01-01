import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

// Everyone can see who the super admins are, because they can read everything stored here.
export default function SuperAdmins() {
  const [list, setList] = useState<{ name: string; email: string }[] | null>(null);
  useEffect(() => {
    void supabase?.rpc('super_admin_list').then(({ data }) => setList((data ?? []) as { name: string; email: string }[]));
  }, []);
  return (
    <>
      <h2 id="super-admins">Who can see everything</h2>
      <p><strong>All information stored on BOSS GRID can be read by its super admins.</strong> That includes your account and contact details, your listings and their private notes, your chats, orders and the photos you upload before they are made public. Buyers and sellers only see what the site shows them, and admins see less than super admins.</p>
      <p>The super admins right now:</p>
      <div className="table-wrap">
        <table className="admin-table">
          <thead><tr><th scope="col">#</th><th scope="col">Name</th><th scope="col">Email</th></tr></thead>
          <tbody>
            {list === null && <tr><td colSpan={3}>Loading…</td></tr>}
            {list?.length === 0 && <tr><td colSpan={3}>Could not load the list. Please try again later.</td></tr>}
            {list?.map((a, i) => <tr key={a.email}><td>{i + 1}</td><td>{a.name}</td><td><a href={`mailto:${a.email}`}>{a.email}</a></td></tr>)}
          </tbody>
        </table>
      </div>
    </>
  );
}
