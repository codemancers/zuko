import { Body, Controller, Delete, Get, HttpCode, Param, Put, UseGuards } from '@nestjs/common';
import { Crm, CrmContextGuard, type RequestContext } from './context';
import { SheetLayoutsService } from './sheet-layouts.service';

/**
 * A person's own sheet layouts. No `@HarnessAccess`: this is what one person's screen looks like,
 * not CRM data, so only a signed-in session reaches it, never an MCP client or an agent.
 */
@Controller('v1/sheet-layouts')
@UseGuards(CrmContextGuard)
export class SheetLayoutsController {
  constructor(private readonly layouts: SheetLayoutsService) {}

  @Get(':sheetKey')
  get(@Crm() ctx: RequestContext, @Param('sheetKey') sheetKey: string) {
    return this.layouts.get(ctx, sheetKey);
  }

  @Put(':sheetKey')
  put(@Crm() ctx: RequestContext, @Param('sheetKey') sheetKey: string, @Body() body: unknown) {
    return this.layouts.put(ctx, sheetKey, body);
  }

  @Delete(':sheetKey')
  @HttpCode(204)
  async reset(@Crm() ctx: RequestContext, @Param('sheetKey') sheetKey: string) {
    await this.layouts.reset(ctx, sheetKey);
  }
}
