import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { BillingController, ExpensesController, InvoicesController, PaymentsController } from "./billing.controller";
import { BillingService } from "./billing.service";

@Module({
  imports: [CatalogModule],
  controllers: [BillingController, InvoicesController, PaymentsController, ExpensesController],
  providers: [BillingService],
})
export class BillingModule {}
