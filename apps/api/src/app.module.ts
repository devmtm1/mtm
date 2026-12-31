import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import appConfig from './config/app.config';
import authConfig from './config/auth.config';
import { envValidationSchema } from './config/env.validation';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { HealthModule } from './modules/health/health.module';
import { MailModule } from './common/mail/mail.module';
import { PrismaModule } from './database/prisma.module';
import { StorageModule } from './common/storage/storage.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/auth/auth.module';
import { RbacModule } from './modules/rbac/rbac.module';
import { AuditModule } from './modules/audit/audit.module';
import { SettingsModule } from './modules/settings/settings.module';
import { TerrainsModule } from './modules/terrains/terrains.module';
import { ProprietairesModule } from './modules/proprietaires/proprietaires.module';
import { ContactModule } from './modules/contact/contact.module';
import { VisitesModule } from './modules/visites/visites.module';
import { ContentBlockModule } from './modules/content/content-block.module';
import { MandatsModule } from './modules/mandats/mandats.module';
import { CrmModule } from './modules/crm/crm.module';
import { PersonnesModule } from './modules/personnes/personnes.module';
import { DemarchesModule } from './modules/demarches/demarches.module';
import { VentesModule } from './modules/ventes/ventes.module';
import { MaterielModule } from './modules/materiel/materiel.module';
import { ComptabiliteModule } from './modules/comptabilite/comptabilite.module';
import { VisitesTerrainModule } from './modules/visites-terrain/visites-terrain.module';
import { ProtocolesModule } from './modules/protocoles/protocoles.module';
import { LocatifModule } from './modules/locatif/locatif.module';
import { ConstructionModule } from './modules/construction/construction.module';
import { CronModule } from './modules/cron/cron.module';
import { GedModule } from './modules/ged/ged.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { CompanyModule } from './modules/company/company.module';
import { TachesModule } from './modules/taches/taches.module';
import { AgendaModule } from './modules/agenda/agenda.module';
import { MessagesModule } from './modules/messages/messages.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { FinancesModule } from './modules/finances/finances.module';
import { ExportsModule } from './modules/exports/exports.module';
import { PilotageModule } from './modules/pilotage/pilotage.module';
import { NavigationModule } from './modules/navigation/navigation.module';
import { CooperativeModule } from './modules/cooperative/cooperative.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      load: [appConfig, authConfig],
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
      },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: Number.parseInt(process.env.GLOBAL_RATE_LIMIT_MAX ?? '100', 10),
      },
    ]),
    PrismaModule,
    StorageModule,
    MailModule,
    UsersModule,
    AuthModule,
    RbacModule,
    AuditModule,
    SettingsModule,
    TerrainsModule,
    ProprietairesModule,
    ContactModule,
    VisitesModule,
    ContentBlockModule,
    MandatsModule,
    CrmModule,
    PersonnesModule,
    DemarchesModule,
    VentesModule,
    ProtocolesModule,
    MaterielModule,
    ComptabiliteModule,
    VisitesTerrainModule,
    LocatifModule,
    ConstructionModule,
    NotificationsModule,
    CompanyModule,
    TachesModule,
    AgendaModule,
    MessagesModule,
    WorkflowsModule,
    FinancesModule,
    PilotageModule,
    ExportsModule,
    NavigationModule,
    CooperativeModule,
    GedModule,
    CronModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
