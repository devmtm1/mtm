import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ComptabiliteController } from './comptabilite.controller';
import { ComptesService } from './comptes.service';
import { ExercicesService } from './exercices.service';

/** Comptabilité générale SYSCOHADA révisé. Exercices et périodes, plan comptable. */
@Module({
  imports: [AuditModule],
  controllers: [ComptabiliteController],
  providers: [ExercicesService, ComptesService],
  exports: [ExercicesService, ComptesService],
})
export class ComptabiliteModule {}
