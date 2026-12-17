import { useState } from 'react';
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
import type { PublicGallery } from './data/gallery';

export function App({ gallery }: { gallery: PublicGallery }) {
  const status = useLiveStatus();
  const [videoOpen, setVideoOpen] = useState(false);
  return (
    <>
      <Nav />
      <main>
        <Hero status={status} gallery={gallery} />
        <BiliPlayer onOpenChange={setVideoOpen}>
          <Clips status={status} poster={gallery.spotlight.src} />
          <PhotoWall photos={gallery.photos} />
          <LiveHistory covers={gallery.covers} />
        </BiliPlayer>
        <FanWall photos={gallery.fanArt} />
        <MemePlaza />
        <StarMessages />
      </main>
      <Footer />
      <MusicPlayer videoOpen={videoOpen} />
    </>
  );
}
