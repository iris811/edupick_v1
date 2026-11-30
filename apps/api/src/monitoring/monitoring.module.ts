import { Global, Module } from '@nestjs/common';
import { ClientErrorsController } from './client-errors.controller';
import { ErrorStoreService } from './error-store.service';

@Global()
@Module({ controllers: [ClientErrorsController], providers: [ErrorStoreService], exports: [ErrorStoreService] })
export class MonitoringModule {}
