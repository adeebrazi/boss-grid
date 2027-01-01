import { SellerList, SellerPage } from '../components/sellers/Sellers';

export default function SellersPage({ one = false }: { one?: boolean }) {
  return one ? <SellerPage /> : <SellerList />;
}
