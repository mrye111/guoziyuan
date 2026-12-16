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

export function App() {
  const status = useLiveStatus();
  const [videoOpen, setVideoOpen] = useState(false);
  return (
    <>
      <Nav />
      <main>
        <Hero status={status} />
        <BiliPlayer onOpenChange={setVideoOpen}>
          <Clips status={status} />
          <PhotoWall />
          <LiveHistory />
        </BiliPlayer>
        <FanWall />
        <MemePlaza />
        <StarMessages />
      </main>
      <Footer />
      <MusicPlayer videoOpen={videoOpen} />
    </>
  );
}
