import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Crm, CrmContextGuard, HarnessAccess, type RequestContext } from './context';
import { FeedbackService } from './feedback.service';

@Controller('v1/feedback')
@UseGuards(CrmContextGuard)
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post()
  @HarnessAccess('feedback:write')
  create(@Crm() ctx: RequestContext, @Body() body: unknown) {
    return this.feedback.create(ctx, body);
  }
}
