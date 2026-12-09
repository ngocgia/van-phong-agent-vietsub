// Ai được phép kết nối qua đường hầm SSH tới văn phòng triển khai bằng deploy/aws.sh hoặc deploy/azure.sh.
import type { TeamClientMsg } from '../../../shared/protocol.js';
import type { Ctx } from '../../office/context.js';
import { str } from '../../office/input.js';
import type { HandlerMap } from './types.js';

const teamState = async (ctx: Ctx) => ({ ...(await ctx.team.state()), deploy: ctx.cfg.deployScript });
const teamChanged = async (ctx: Ctx) => ctx.broadcast({ t: 'team', state: await teamState(ctx) });

export const teamHandlers = {
  'team.get'(ctx, c) {
    void teamState(ctx).then((state) => ctx.sendTo(c, { t: 'team', state }));
  },
  'team.invite'(ctx, c, msg) {
    const who = c.peer.name;
    const user = str(msg.github, 64);
    void ctx.team.invite(user).then(async (r) => {
      ctx.sendTo(c, { t: 'team.invited', github: user, ...r });
      if ('error' in r) return;
      ctx.toastAll(`${who} đã mời ${r.name} vào văn phòng`);
      await teamChanged(ctx);
    });
  },
  'team.remove'(ctx, c, msg) {
    const who = c.peer.name;
    const name = str(msg.name, 64);
    void ctx.team.remove(name).then(async (err) => {
      if (err) return ctx.warn(c, err);
      ctx.toastAll(`${who} đã thu hồi quyền truy cập của ${name}`);
      await teamChanged(ctx);
    });
  },
} satisfies HandlerMap<TeamClientMsg>;
