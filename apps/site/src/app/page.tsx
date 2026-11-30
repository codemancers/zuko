import { Closing } from '@/components/closing';
import { Connect } from '@/components/connect';
import { Footer } from '@/components/footer';
import { Hero } from '@/components/hero';
import { Integrations } from '@/components/integrations';
import { Nav } from '@/components/nav';
import { Product } from '@/components/product';
import { Roadmap } from '@/components/roadmap';
import { Security } from '@/components/security';
import { Strip } from '@/components/strip';

export default function Index() {
  return (
    <div className="wrap">
      <Nav />
      <Hero />
      <Strip />
      <Product />
      <Integrations />
      <Security />
      <Connect />
      <Roadmap />
      <Closing />
      <Footer />
    </div>
  );
}
