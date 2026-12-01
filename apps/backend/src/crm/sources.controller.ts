import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Crm, CrmContextGuard, HarnessAccess, type RequestContext } from './context';
import { SourcesService } from './sources.service';

/** What data providers said about records. Reads only; sources are written with the record. */
@Controller('v1/sources')
@UseGuards(CrmContextGuard)
export class SourcesController {
  constructor(private readonly sources: SourcesService) {}

  /** A lookup, not a creation: 200 rather than POST's default 201. */
  @Post('query')
  @HttpCode(200)
  @HarnessAccess('records:read')
  query(@Crm() ctx: RequestContext, @Body() body: unknown) {
    return this.sources.query(ctx, body);
  }
}
