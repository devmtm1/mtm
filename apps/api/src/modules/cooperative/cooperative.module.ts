import { Module } from '@nestjs/common';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { AuditModule } from '../audit/audit.module';
import { CooperativeController } from './cooperative.controller';
import { CooperativeDemandesService } from './cooperative-demandes.service';
import { CooperativeService } from './cooperative.service';

/** Page « Coopérative d'habitat » du site et sa gestion dans le back-office (voir docs/COOPERATIVE.md). */
@Module({
  imports: [AuditModule],
  controllers: [CooperativeController],
  providers: [
    CooperativeService,
    CooperativeDemandesService,
    CloudinaryService,
  ],
})
export class CooperativeModule {}
