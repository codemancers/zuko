import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ChatsService } from './chats.service';
import { Crm, CrmContextGuard, type RequestContext } from './context';

@Controller('v1/chats')
@UseGuards(CrmContextGuard)
export class ChatsController {
  constructor(private readonly chats: ChatsService) {}

  @Get()
  list(@Crm() ctx: RequestContext) {
    return this.chats.list(ctx);
  }

  @Post()
  create(
    @Crm() ctx: RequestContext,
    @Body() body: unknown,
    @Req() req: { session: { session: { id: string; expiresAt: Date } } },
  ) {
    return this.chats.create(ctx, body, req.session.session);
  }
}
