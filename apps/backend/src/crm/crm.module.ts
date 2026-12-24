import { HarnessController } from './harness.controller';
import { HarnessGrantsService } from '../libs/eve/harness-grants.service';
import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
import { AssociationsController } from './associations.controller';
import { AssociationsService } from './associations.service';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';
import { ChatsController } from './chats.controller';
import { ReportsController } from './reports.controller';
import { ChatsService } from './chats.service';
import { ReportDataService } from './report-data.service';
import { ReportsService } from './reports.service';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { SheetLayoutsController } from './sheet-layouts.controller';
import { SheetLayoutsService } from './sheet-layouts.service';
import { CrmContextGuard, CrmContextService } from './context';
import { DirectoryController } from './directory.controller';
import { DirectoryService } from './directory.service';
import { EveController } from './eve.controller';
import { CrmExceptionFilter } from './errors';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';
import { ObjectsController } from './objects.controller';
import { RecordsController } from './records.controller';
import { RecordFilesService } from './record-files.service';
import { RecordsQueryService } from './records-query.service';
import { RecordsService } from './records.service';
import { SchemaService } from './schema.service';
import { AssignmentsService } from './assignments.service';
import { SharesService } from './shares.service';
import { SourcesController } from './sources.controller';
import { SourcesService } from './sources.service';

@Module({
  exports: [
    SchemaService,
    RecordsService,
    AssociationsService,
    RecordsQueryService,
    DirectoryService,
    CrmContextService,
    RecordFilesService,
    SourcesService,
  ],
  controllers: [
    ObjectsController,
    RecordsController,
    AssociationsController,
    CommentsController,
    ActivityController,
    SheetLayoutsController,
    AccessController,
    DirectoryController,
    EveController,
    HarnessController,
    SourcesController,
    FeedbackController,
    ChatsController,
    ReportsController,
  ],
  providers: [
    SchemaService,
    RecordsService,
    AssociationsService,
    CommentsService,
    ActivityService,
    SheetLayoutsService,
    RecordsQueryService,
    AccessService,
    SharesService,
    AssignmentsService,
    DirectoryService,
    CrmContextGuard,
    HarnessGrantsService,
    CrmContextService,
    RecordFilesService,
    SourcesService,
    FeedbackService,
    ChatsService,
    ReportsService,
    ReportDataService,
    { provide: APP_FILTER, useClass: CrmExceptionFilter },
  ],
})
export class CrmModule {}
