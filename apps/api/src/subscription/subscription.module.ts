import { Module } from '@nestjs/common';
import { StudioModule } from '../studio/studio.module';
import { PricingController, StudioSubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';

@Module({
  imports: [StudioModule],
  controllers: [PricingController, StudioSubscriptionController],
  providers: [SubscriptionService],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
