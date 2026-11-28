import { Module } from '@nestjs/common';
import { PublicPayController } from './public-pay.controller';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';

@Module({
  controllers: [StudioController, PublicPayController],
  providers: [StudioService],
})
export class StudioModule {}
