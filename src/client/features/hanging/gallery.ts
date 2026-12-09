import type { Ctx } from '../../core/context';
import { store } from '../../state';
import { Gallery } from './world';

/** Các bức tranh mọi người đã treo trên tường theo dữ liệu của văn phòng. */
export function installGallery(ctx: Ctx): Gallery {
  // Các bức tranh mọi người đã treo trên tường
  const gallery = new Gallery();
  ctx.office.group.add(gallery.group);
  store.on('decor', () => gallery.sync(store.decor));
  // Tranh trên tường có thể tương tác (và ngắm vào vì nằm trên tòa nhà).
  ctx.usables.add({ usable: () => gallery.interactables });
  return gallery;
}
