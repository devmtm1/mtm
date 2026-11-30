import { Module } from '@nestjs/common';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { AuditModule } from '../audit/audit.module';
import { TerrainsModule } from '../terrains/terrains.module';
import { VisitesTerrainController } from './visites-terrain.controller';
import { VisitesTerrainService } from './visites-terrain.service';

/** Visites de terrain : constats, photos, vidéos courtes et rapports enregistrés par l'équipe à son retour du site. */
@Module({
  imports: [AuditModule, TerrainsModule],
  controllers: [VisitesTerrainController],
  providers: [VisitesTerrainService, CloudinaryService],
})
export class VisitesTerrainModule {}
