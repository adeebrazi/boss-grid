import Settings from '../components/account/Settings';
import RequireUser from '../components/auth/RequireUser';

export default function SettingsPage() {
  return <RequireUser>{({ user, role }) => <Settings user={user} role={role} />}</RequireUser>;
}
