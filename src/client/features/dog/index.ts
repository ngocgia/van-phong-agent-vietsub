import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { noOutline } from '../../core/outline';
import { store } from '../../state';
import { Dog } from './world';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    dog: true;
  }
}

/** Chó của tầng, thuộc văn phòng: đi loanh quanh, sủa gọi giúp những nhân viên đang chờ ai đó, nhấn E để vuốt ve. */
export function installDog(ctx: Ctx): Dog {
  // Chó của tầng. Nó im lặng khi có người mở terminal của nhân viên mà nó đang sủa gọi giúp.
  const dog = new Dog(ctx.sound, (id) => (store.workers.get(id)?.viewers.length ?? 0) > 0);
  ctx.scene.add(dog.root);
  noOutline(dog.root);
  // Chó tự đi lại, không gắn với tòa nhà: có thể nhắm riêng vào nó.
  ctx.usables.add({ usable: () => dog.interactables, pickable: () => dog.root });
  store.on('dog', () => {
    dog.sync(store.dog, store.dogStart);
    // Chó sống trong văn phòng: khi ở bản đồ riêng, nó ở nhà.
    if (!ctx.inOffice()) dog.root.visible = false;
  });
  ctx.ticks.add('others', ({ dt }) => {
    // Chó thuộc văn phòng: khi ở bản đồ riêng, nó ở nhà và im lặng.
    if (ctx.inOffice()) dog.update(dt);
  });
  ctx.interactions.define('dog', {
    reach: 3.2,
    hint: () => {
      const doing = dog.doing(
        (id) => store.workers.get(id)?.name,
        (id) => (id === store.you ? 'bạn' : store.peers.get(id)?.name),
      );
      return { k: `${dog.name}|${doing}`, parts: [hintTitle(`🐶 ${dog.name}`), doing ? aside(doing) : '', key('E', 'Vuốt ve')] };
    },
    use: onE(() => ctx.net.send({ t: 'dog.pet' })),
  });
  return dog;
}
