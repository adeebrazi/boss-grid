import { Link } from 'react-router';
import { sellerLabel, useSellers } from '../../lib/catalogue';

export default function SoldBy({ code }: { code: string }) {
  const sellers = useSellers();
  const name = sellers.data?.find((s) => s.code === code)?.name ?? null;
  return <p>Sold by <Link to={`/sellers/${code}`}>{sellerLabel({ code, name })}</Link></p>;
}
