import type { DiaryPhoto, Gallery } from './content';

export async function loadGallery() {
  const response = await fetch('/api/gallery', { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('无法读取相册');
  const album: Gallery = await response.json();
  const photos = album.photos.filter(photo => photo.published);
  const byId = new Map(photos.map(photo => [photo.id, photo]));
  const hero = album.hero.map(id => byId.get(id)).filter(photo => photo !== undefined);
  if (!hero.length) throw new Error('缺少首页照片');

  // 辅助配图下架后，从当前已发布的照片中补位。
  const pick = (id: string, fallback: number) => byId.get(id) ?? photos[fallback % photos.length];
  const covers: Record<string, DiaryPhoto> = {};
  for (const [month, id] of Object.entries(album.covers)) {
    covers[month] = byId.get(id) ?? hero[0];
  }
  return {
    photos,
    hero,
    covers,
    wink: pick('photo-52', 0),
    film: [pick('photo-49', 0), pick('photo-52', 1), pick('photo-51', 2)],
    spotlight: pick('photo-04', 0),
    fanArt: [pick('photo-16', 0), pick('photo-15', 1)],
  };
}

export type PublicGallery = Awaited<ReturnType<typeof loadGallery>>;

// 相册服务暂时不可用时保留站内其他栏目，代用图不引用可能已下架的照片。
const sky: DiaryPhoto = {
  id: 'sky', caption: '果子园', published: true, objectPosition: '50% 50%',
  src: '/photos/sky.webp', thumbSrc: '/photos/sky.webp', gridSrc: '/photos/sky.webp',
};

export const unavailableGallery: PublicGallery = {
  photos: [], hero: [sky], covers: {}, wink: sky, film: [], spotlight: sky, fanArt: [sky, sky],
};
