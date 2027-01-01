import { useParams } from 'react-router';
import Hall from '../components/catalogue/Hall';
import Profile from '../components/catalogue/Profile';
import { hallOf } from '../lib/halls';

export default function ProfilePage() {
  const th = hallOf(useParams().token);
  return th ? <Hall key={th} th={th} /> : <Profile />;
}
