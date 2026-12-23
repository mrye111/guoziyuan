import { useEffect, useState } from 'react';
import { BiliPlayer } from './components/BiliPlayer';
import { MusicPlayer } from './components/MusicPlayer';
import { Nav } from './components/Nav';
import { Hero } from './components/Hero';
import { LiveHistory } from './components/LiveCalendar';
import { Clips } from './components/Clips';
import { PhotoWall } from './components/PhotoWall';
import { FanWall } from './components/FanWall';
import { MemePlaza } from './components/MemePlaza';
import { StarMessages } from './components/StarMessages';
import { Footer } from './components/Footer';
import { useLiveStatus } from './hooks/useLiveStatus';
import { loadGallery, unavailableGallery, type PublicGallery } from './data/gallery';

export function App() {
  const [videoOpen, setVideoOpen] = useState(false);
  const [gallery, setGallery] = useState<PublicGallery>();
  useEffect(() => {
    let active = true;
    loadGallery().catch(() => unavailableGallery).then(g => { if (active) setGallery(g); });
    return () => { active = false; };
  }, []);
  const loading = <div role="status" className="gallery-loading">果子园</div>;
  return <>
    {gallery ? <Home gallery={gallery} onVideo={setVideoOpen} /> : loading}
    <MusicPlayer videoOpen={videoOpen} />
  </>;
}

function Home({ gallery, onVideo }: { gallery: PublicGallery; onVideo: (open: boolean) => void }) {
  const status = useLiveStatus();
  return (
    <>
      <Nav />
      <main>
        <Hero status={status} gallery={gallery} />
        <BiliPlayer onOpenChange={onVideo}>
          <Clips status={status} poster={gallery.spotlight.src} />
          <PhotoWall photos={gallery.photos} />
          <LiveHistory covers={gallery.covers} />
        </BiliPlayer>
        <FanWall photos={gallery.fanArt} />
        <MemePlaza />
        <StarMessages />
      </main>
      <Footer />
    </>
  );
}
