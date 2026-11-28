import { Module } from '@nestjs/common';
import { AcademyController } from './academy.controller';
import { AcademyService } from './academy.service';
import { GeocodingService } from './geocoding.service';

@Module({
  controllers: [AcademyController],
  providers: [AcademyService, GeocodingService],
  exports: [AcademyService],
})
export class AcademyModule {}
