import AlertBox from '../components/alerts/AlertBox';
import Catalogue from '../components/catalogue/Catalogue';
import ClanList from '../components/catalogue/ClanList';
import ComingSoon from '../components/sections/ComingSoon';
import Hero from '../components/sections/Hero';
import { Faq, Steps } from '../components/sections/Info';

export default function HomePage() {
  return (
    <>
      <Hero />
      <div className="container"><AlertBox /></div>
      <Steps />
      <Catalogue />
      <ClanList />
      <ComingSoon />
      <Faq />
    </>
  );
}
